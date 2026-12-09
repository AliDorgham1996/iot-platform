// Demo dashboard client: loads history, then appends live points from Server-Sent Events.
'use strict';
const $ = (id) => document.getElementById(id);
const SERIES = { temperature: { name: 'Temperature (°C)', axis: 0 }, humidity: { name: 'Humidity (%RH)', axis: 1 } };
let chart;
let source;
let data = { temperature: [], humidity: [] };

function setStatus(text, live) {
  $('status').textContent = text;
  $('status').classList.toggle('live', Boolean(live));
}

function render() {
  chart.setOption({
    series: Object.keys(SERIES).map((m) => ({ id: m, data: data[m] })),
  });
}

function showLatest(points) {
  for (const p of points) {
    if (p.metric in SERIES) $(p.metric).textContent = p.v.toFixed(1);
  }
  const last = points.at(-1);
  if (last) $('last').textContent = new Date(last.t).toLocaleTimeString();
}

async function load() {
  const device = $('device').value;
  const minutes = Number($('minutes').value);
  if (source) source.close();
  const res = await fetch(`/api/history?device=${encodeURIComponent(device)}&minutes=${minutes}`);
  if (!res.ok) return setStatus('history failed');
  const body = await res.json();
  data = { temperature: [], humidity: [] };
  for (const p of body.points) if (p.metric in data) data[p.metric].push([p.t, p.v]);
  render();
  showLatest(body.points);

  source = new EventSource(`/api/live?device=${encodeURIComponent(device)}`);
  source.onopen = () => setStatus('live', true);
  source.onerror = () => setStatus('reconnecting…');
  source.onmessage = (e) => {
    const points = JSON.parse(e.data);
    const cutoff = Date.now() - minutes * 60_000;
    for (const p of points) if (p.metric in data) data[p.metric].push([p.t, p.v]);
    for (const m of Object.keys(data)) data[m] = data[m].filter(([t]) => new Date(t).getTime() >= cutoff);
    render();
    showLatest(points);
  };
}

// --- Relay control (stage 4) ------------------------------------------------------------
const onOff = (v) => (v === true ? 'on' : v === false ? 'off' : '–');
const STATE_TEXT = {
  QUEUED: 'sent, waiting', IN_PROGRESS: 'in progress', SUCCEEDED: 'done', FAILED: 'failed',
  TIMED_OUT: 'no answer (expired)', REJECTED: 'rejected by device',
};

function cell(text, cls) {
  const td = document.createElement('td');
  td.textContent = text;
  if (cls) td.className = cls;
  return td;
}

// Output declarations from the device type (ADR-0012), filled from /api/state.
let declared = [];
const byCommand = (name) => declared.find((d) => d.command === name);
function formatValue(channel, v) {
  if (typeof v === 'boolean') return onOff(v);
  if (typeof v !== 'number') return '–';
  const digits = channel?.step && channel.step < 1 ? String(channel.step).split('.')[1].length : 0;
  return `${v.toFixed(digits)}${channel?.unit ? ` ${channel.unit}` : ''}`;
}
function formatParams(name, params) {
  const ch = byCommand(name);
  const v = ch ? params[ch.param] : Object.values(params)[0];
  return v === undefined ? '–' : formatValue(ch, v);
}

let sliderTouched = false;
function renderOutputs(s) {
  declared = s.declared ?? [];
  const sp = declared.find((d) => d.kind === 'analog_out');
  if (!sp) return;
  const slider = $('setpoint-slider');
  slider.min = String(sp.min);
  slider.max = String(sp.max);
  slider.step = String(sp.step ?? 'any');
  $('setpoint-title').firstChild.textContent = `${sp.title} `;
  const o = s.outputs.find((x) => x.channel === sp.name) ?? { desired: null, reported: null };
  if (!sliderTouched && typeof (o.desired ?? o.reported) === 'number') slider.value = String(o.desired ?? o.reported);
  $('setpoint-pick').textContent = formatValue(sp, Number(slider.value));
  $('setpoint-desired').textContent = formatValue(sp, o.desired);
  $('setpoint-reported').textContent = formatValue(sp, o.reported);
  const sync = $('setpoint-sync');
  const same = typeof o.desired === 'number' && typeof o.reported === 'number' && Math.abs(o.desired - o.reported) < 1e-9;
  if (o.desired === null) sync.textContent = `Range ${formatValue(sp, sp.min)} to ${formatValue(sp, sp.max)}. Nothing set yet.`;
  else if (same) sync.textContent = 'Device matches what you asked for.';
  else if (s.online === false) sync.textContent = 'Device is offline: it will take the value when it comes back.';
  else sync.textContent = 'Waiting for the device to confirm…';
  sync.className = o.desired !== null && !same ? 'unit warn' : 'unit';
}

async function sendSetpoint() {
  const sp = declared.find((d) => d.kind === 'analog_out');
  if (!sp) return;
  const device = $('device').value;
  $('setpoint-set').disabled = true;
  try {
    const res = await fetch(`/api/output?device=${encodeURIComponent(device)}&channel=${encodeURIComponent(sp.name)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: Number($('setpoint-slider').value) }),
    });
    if (!res.ok) $('setpoint-sync').textContent = `Refused (${res.status}): ${(await res.json()).error ?? ''}`;
    sliderTouched = false;
    await refreshState();
  } finally {
    $('setpoint-set').disabled = false;
  }
}

function renderState(s) {
  renderOutputs(s);
  $('desired').textContent = onOff(s.desiredOn);
  $('reported').textContent = onOff(s.reportedOn);
  $('online').textContent = s.online === true ? 'online' : s.online === false ? 'offline' : 'unknown';
  $('online').className = `pill ${s.online === true ? 'online' : s.online === false ? 'offline' : ''}`;
  $('relay-on').classList.toggle('active', s.reportedOn === true);
  $('relay-off').classList.toggle('active', s.reportedOn === false);
  const sync = $('sync');
  if (s.desiredOn === null) sync.textContent = 'No command sent yet.';
  else if (s.desiredOn === s.reportedOn) sync.textContent = 'Device matches what you asked for.';
  else if (s.online === false) sync.textContent = 'Device is offline: it will switch when it comes back.';
  else sync.textContent = 'Waiting for the device to confirm…';
  sync.className = s.desiredOn !== null && s.desiredOn !== s.reportedOn ? 'unit warn' : 'unit';

  const body = $('commands');
  body.replaceChildren();
  if (!s.commands.length) {
    const tr = document.createElement('tr');
    const td = cell('No commands yet.', 'muted');
    td.colSpan = 5;
    tr.append(td);
    body.append(tr);
  }
  for (const c of s.commands) {
    const tr = document.createElement('tr');
    tr.append(
      cell(new Date(c.createdAt).toLocaleTimeString()),
      cell(`${c.name} ${formatParams(c.name, c.params)}`),
      cell(c.source === 'user' ? 'you' : 'catch-up'),
      cell(STATE_TEXT[c.state] ?? c.state, `st ${c.state}`),
      cell(c.reason ?? ''),
    );
    body.append(tr);
  }
}

async function refreshState() {
  const device = $('device').value;
  if (!device) return;
  const res = await fetch(`/api/state?device=${encodeURIComponent(device)}`);
  if (res.ok) renderState(await res.json());
  else $('sync').textContent = `State unavailable (${res.status}).`;
}

async function sendRelay(on) {
  const device = $('device').value;
  for (const b of ['relay-on', 'relay-off']) $(b).disabled = true;
  try {
    const res = await fetch(`/api/relay?device=${encodeURIComponent(device)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ on }),
    });
    if (!res.ok) $('sync').textContent = `Command refused (${res.status}): ${(await res.json()).error ?? ''}`;
    await refreshState();
  } finally {
    for (const b of ['relay-on', 'relay-off']) $(b).disabled = false;
  }
}

// --- Digital inputs ---------------------------------------------------------------------
const INPUTS = { door_open: { name: 'Door', on: 'Open', off: 'Closed' } };
const inputText = (metric, v) => (INPUTS[metric] ? (v ? INPUTS[metric].on : INPUTS[metric].off) : String(v));

async function refreshInputs() {
  const device = $('device').value;
  if (!device) return;
  const res = await fetch(`/api/inputs?device=${encodeURIComponent(device)}`);
  if (!res.ok) return;
  const body = await res.json();
  const door = body.current.find((c) => c.metric === 'door_open');
  $('door').textContent = door ? inputText('door_open', door.value) : '–';
  $('door').className = `value ${door ? (door.value ? 'open' : 'closed') : ''}`;
  $('door-since').textContent = door?.since ? `since ${new Date(door.since).toLocaleTimeString()}` : '';
  const rows = $('input-changes');
  rows.replaceChildren();
  if (!body.changes.length) {
    const tr = document.createElement('tr');
    const td = cell('No changes yet.', 'muted');
    td.colSpan = 3;
    tr.append(td);
    rows.append(tr);
  }
  for (const c of body.changes) {
    const tr = document.createElement('tr');
    tr.append(cell(new Date(c.t).toLocaleTimeString()), cell(INPUTS[c.metric]?.name ?? c.metric), cell(inputText(c.metric, c.value)));
    rows.append(tr);
  }
}

async function init() {
  chart = echarts.init($('chart'), window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : null);
  chart.setOption({
    backgroundColor: 'transparent',
    animation: false, // live data: redraw instantly instead of animating every update
    tooltip: { trigger: 'axis' },
    legend: { top: 8 },
    grid: { left: 56, right: 56, top: 48, bottom: 40 },
    xAxis: { type: 'time' },
    yAxis: [
      { type: 'value', name: '°C', scale: true },
      { type: 'value', name: '%RH', scale: true, splitLine: { show: false } },
    ],
    series: Object.entries(SERIES).map(([id, s]) => ({ id, name: s.name, type: 'line', yAxisIndex: s.axis, showSymbol: false, data: [] })),
  });
  window.addEventListener('resize', () => chart.resize());

  const devices = await (await fetch('/api/devices')).json();
  for (const d of devices) $('device').add(new Option(d.name ? `${d.deviceId} · ${d.name}` : d.deviceId, d.deviceId));
  if (!devices.length) return setStatus('no devices registered');
  $('device').addEventListener('change', load);
  $('minutes').addEventListener('change', load);
  $('relay-on').addEventListener('click', () => sendRelay(true));
  $('relay-off').addEventListener('click', () => sendRelay(false));
  $('setpoint-slider').addEventListener('input', () => {
    sliderTouched = true;
    const sp = declared.find((d) => d.kind === 'analog_out');
    $('setpoint-pick').textContent = formatValue(sp, Number($('setpoint-slider').value));
  });
  $('setpoint-set').addEventListener('click', () => sendSetpoint());
  $('device').addEventListener('change', refreshState);
  $('device').addEventListener('change', refreshInputs);
  await load();
  await refreshState();
  await refreshInputs();
  setInterval(() => refreshState().catch(() => undefined), 1000);
  setInterval(() => refreshInputs().catch(() => undefined), 1000);
}

init().catch((err) => setStatus(`error: ${err.message}`));
