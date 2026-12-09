// Demo dashboard client. Cards, chart series and controls are drawn from the selected device's
// own device type (ADR-0012), so the simulator and the ESP32 board each show their channels.
// [impl REQ-DASH-009]
'use strict';
const $ = (id) => document.getElementById(id);
const UNIT_TEXT = { Cel: '°C' };
const unitText = (u) => UNIT_TEXT[u] ?? u ?? '';
const STATE_TEXT = {
  QUEUED: 'sent, waiting', IN_PROGRESS: 'in progress', SUCCEEDED: 'done', FAILED: 'failed',
  TIMED_OUT: 'no answer (expired)', REJECTED: 'rejected by device',
};

let devices = [];
let device = null; // selected row from /api/devices: { deviceId, name, deviceType, deviceTypeTitle, channels }
let chart;
let source;
let data = {};
let ui = {}; // per output channel: elements and slider state
let declared = [];

const byKind = (kind) => (device?.channels ?? []).filter((c) => c.kind === kind);

/** Small DOM builder: el('div', { class: 'card' }, child, 'text'). */
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}

function cell(text, cls) {
  const td = el('td', cls ? { class: cls } : {});
  td.textContent = text;
  return td;
}

function setStatus(text, live) {
  $('status').textContent = text;
  $('status').classList.toggle('live', Boolean(live));
}

const digits = (channel) => (channel?.step && channel.step < 1 ? String(channel.step).split('.')[1].length : 0);
function formatValue(channel, v) {
  if (typeof v === 'boolean') return channel?.labels ? (v ? channel.labels.true : channel.labels.false) : v ? 'on' : 'off';
  if (typeof v !== 'number') return '–';
  const u = unitText(channel?.unit);
  return `${v.toFixed(digits(channel))}${u ? ` ${u}` : ''}`;
}

// --- Cards -------------------------------------------------------------------------------
function buildCards() {
  const cards = $('cards');
  cards.replaceChildren();
  ui = {};
  for (const c of byKind('analog_in')) {
    cards.append(el('div', { class: 'card' }, el('div', { class: 'label' }, c.title), el('div', { class: 'value', id: `v-${c.name}` }, '–'), el('div', { class: 'unit' }, unitText(c.unit))));
  }
  cards.append(
    el('div', { class: 'card' },
      el('div', { class: 'label' }, 'Last reading', el('span', { id: 'online', class: 'pill' }, '–')),
      el('div', { class: 'value small', id: 'last' }, '–'),
      el('div', { class: 'unit' }, device.deviceTypeTitle ?? '')),
  );
  for (const c of byKind('digital_in')) {
    cards.append(
      el('div', { class: 'card' },
        el('div', { class: 'label' }, `${c.title} `, el('span', { class: 'muted' }, '(digital input)')),
        el('div', { class: 'value', id: `in-${c.name}` }, '–'),
        el('div', { class: 'unit', id: `in-${c.name}-since` })),
    );
  }
  for (const c of byKind('digital_out')) {
    const on = el('button', { type: 'button' }, `Turn ${(c.labels?.true ?? 'on').toLowerCase()}`);
    const off = el('button', { type: 'button' }, `Turn ${(c.labels?.false ?? 'off').toLowerCase()}`);
    const desired = el('b', {}, '–');
    const reported = el('b', {}, '–');
    const sync = el('div', { class: 'unit' });
    on.addEventListener('click', () => sendOutput(c, true));
    off.addEventListener('click', () => sendOutput(c, false));
    ui[c.name] = { on, off, desired, reported, sync, buttons: [on, off] };
    cards.append(
      el('div', { class: 'card relay' },
        el('div', { class: 'label' }, `${c.title} `, el('span', { class: 'muted' }, '(digital output)')),
        el('div', { class: 'relay-row' }, on, off),
        el('div', { class: 'relay-state' }, 'Wanted: ', desired, ' · Device reports: ', reported),
        sync),
    );
  }
  for (const c of byKind('analog_out')) {
    const slider = el('input', { type: 'range', min: String(c.min), max: String(c.max), step: String(c.step ?? 'any'), value: String(c.min), 'aria-label': c.title });
    const pick = el('b', { class: 'pick' }, formatValue(c, c.min));
    const set = el('button', { type: 'button' }, 'Set');
    const desired = el('b', {}, '–');
    const reported = el('b', {}, '–');
    const sync = el('div', { class: 'unit' });
    const state = { slider, pick, set, desired, reported, sync, buttons: [set], touched: false };
    slider.addEventListener('input', () => {
      state.touched = true;
      pick.textContent = formatValue(c, Number(slider.value));
    });
    set.addEventListener('click', async () => {
      await sendOutput(c, Number(slider.value));
      state.touched = false;
    });
    ui[c.name] = state;
    cards.append(
      el('div', { class: 'card output' },
        el('div', { class: 'label' }, `${c.title} `, el('span', { class: 'muted' }, '(analogue output)')),
        el('div', { class: 'relay-row' }, slider, pick, set),
        el('div', { class: 'relay-state' }, 'Wanted: ', desired, ' · Device reports: ', reported),
        sync),
    );
  }
}

// --- Chart and live values ---------------------------------------------------------------
function buildChart() {
  const ins = byKind('analog_in');
  const units = [...new Set(ins.map((c) => c.unit ?? ''))].slice(0, 2);
  data = Object.fromEntries(ins.map((c) => [c.name, []]));
  chart.clear();
  chart.setOption({
    backgroundColor: 'transparent',
    animation: false, // live data: redraw instantly instead of animating every update
    tooltip: { trigger: 'axis' },
    legend: { top: 8 },
    grid: { left: 56, right: 56, top: 48, bottom: 40 },
    xAxis: { type: 'time' },
    yAxis: units.map((u, i) => ({ type: 'value', name: unitText(u), scale: true, ...(i > 0 ? { splitLine: { show: false } } : {}) })),
    series: ins.map((c) => ({
      id: c.name, name: `${c.title} (${unitText(c.unit)})`, type: 'line', showSymbol: false, data: [],
      yAxisIndex: Math.max(0, units.indexOf(c.unit ?? '')),
    })),
  });
}

function render() {
  chart.setOption({ series: Object.keys(data).map((m) => ({ id: m, data: data[m] })) });
}

function showLatest(points) {
  for (const p of points) {
    const c = byKind('analog_in').find((x) => x.name === p.metric);
    const e = $(`v-${p.metric}`);
    if (c && e) e.textContent = p.v.toFixed(Math.max(1, digits(c)));
  }
  const last = points.at(-1);
  if (last && $('last')) $('last').textContent = new Date(last.t).toLocaleTimeString();
}

async function load() {
  const id = $('device').value;
  device = devices.find((d) => d.deviceId === id) ?? null;
  if (source) source.close();
  if (!device) return;
  buildCards();
  buildChart();
  const minutes = Number($('minutes').value);
  const res = await fetch(`/api/history?device=${encodeURIComponent(id)}&minutes=${minutes}`);
  if (!res.ok) return setStatus('history failed');
  const body = await res.json();
  for (const p of body.points) if (p.metric in data) data[p.metric].push([p.t, p.v]);
  render();
  showLatest(body.points);

  source = new EventSource(`/api/live?device=${encodeURIComponent(id)}`);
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
  await Promise.all([refreshState(), refreshInputs()]);
}

// --- Outputs and commands ----------------------------------------------------------------
function formatParams(name, params) {
  const ch = declared.find((d) => d.command === name);
  const v = ch ? params[ch.param] : Object.values(params)[0];
  return v === undefined ? '–' : formatValue(ch, v);
}

function renderOutput(c, o, online) {
  const u = ui[c.name];
  if (!u) return;
  u.desired.textContent = formatValue(c, o.desired);
  u.reported.textContent = formatValue(c, o.reported);
  if (c.kind === 'digital_out') {
    u.on.classList.toggle('active', o.reported === true);
    u.off.classList.toggle('active', o.reported === false);
  } else if (!u.touched && typeof (o.desired ?? o.reported) === 'number') {
    u.slider.value = String(o.desired ?? o.reported);
    u.pick.textContent = formatValue(c, Number(u.slider.value));
  }
  const same = c.kind === 'digital_out'
    ? o.desired === o.reported
    : typeof o.desired === 'number' && typeof o.reported === 'number' && Math.abs(o.desired - o.reported) < 1e-9;
  if (o.desired === null) {
    u.sync.textContent = c.kind === 'analog_out' ? `Range ${formatValue(c, c.min)} to ${formatValue(c, c.max)}. Nothing set yet.` : 'No command sent yet.';
  } else if (same) u.sync.textContent = 'Device matches what you asked for.';
  else if (online === false) u.sync.textContent = 'Device is offline: it will take the value when it comes back.';
  else u.sync.textContent = 'Waiting for the device to confirm…';
  u.sync.className = o.desired !== null && !same ? 'unit warn' : 'unit';
}

function renderState(s) {
  declared = s.declared ?? [];
  for (const c of declared) renderOutput(c, s.outputs.find((x) => x.channel === c.name) ?? { desired: null, reported: null }, s.online);
  const pill = $('online');
  if (pill) {
    pill.textContent = s.online === true ? 'online' : s.online === false ? 'offline' : 'unknown';
    pill.className = `pill ${s.online === true ? 'online' : s.online === false ? 'offline' : ''}`;
  }
  const body = $('commands');
  body.replaceChildren();
  if (!s.commands.length) {
    const td = cell('No commands yet.', 'muted');
    td.colSpan = 5;
    body.append(el('tr', {}, td));
  }
  for (const c of s.commands) {
    body.append(el('tr', {},
      cell(new Date(c.createdAt).toLocaleTimeString()),
      cell(`${c.name} ${formatParams(c.name, c.params)}`),
      cell(c.source === 'user' ? 'you' : 'catch-up'),
      cell(STATE_TEXT[c.state] ?? c.state, `st ${c.state}`),
      cell(c.reason ?? '')));
  }
}

async function refreshState() {
  const id = device?.deviceId;
  if (!id) return;
  const res = await fetch(`/api/state?device=${encodeURIComponent(id)}`);
  if (id !== device?.deviceId) return; // the user picked another device meanwhile
  if (res.ok) renderState(await res.json());
  else for (const u of Object.values(ui)) u.sync.textContent = `State unavailable (${res.status}).`;
}

async function sendOutput(c, value) {
  const u = ui[c.name];
  for (const b of u.buttons) b.disabled = true;
  try {
    const res = await fetch(`/api/output?device=${encodeURIComponent(device.deviceId)}&channel=${encodeURIComponent(c.name)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (!res.ok) u.sync.textContent = `Refused (${res.status}): ${(await res.json()).error ?? ''}`;
    await refreshState();
  } finally {
    for (const b of u.buttons) b.disabled = false;
  }
}

// --- Digital inputs ----------------------------------------------------------------------
async function refreshInputs() {
  const id = device?.deviceId;
  if (!id) return;
  const res = await fetch(`/api/inputs?device=${encodeURIComponent(id)}`);
  if (!res.ok || id !== device?.deviceId) return;
  const body = await res.json();
  for (const c of byKind('digital_in')) {
    const cur = body.current.find((x) => x.metric === c.name);
    const v = $(`in-${c.name}`);
    v.textContent = cur ? formatValue(c, cur.value) : '–';
    v.className = `value ${cur ? (cur.value ? 'open' : 'closed') : ''}`;
    $(`in-${c.name}-since`).textContent = cur?.since ? `since ${new Date(cur.since).toLocaleTimeString()}` : '';
  }
  const rows = $('input-changes');
  rows.replaceChildren();
  if (!body.changes.length) {
    const td = cell('No changes yet.', 'muted');
    td.colSpan = 3;
    rows.append(el('tr', {}, td));
  }
  for (const x of body.changes) {
    const c = byKind('digital_in').find((d) => d.name === x.metric);
    rows.append(el('tr', {}, cell(new Date(x.t).toLocaleTimeString()), cell(c?.title ?? x.metric), cell(formatValue(c, x.value))));
  }
}

async function init() {
  chart = echarts.init($('chart'), window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : null);
  window.addEventListener('resize', () => chart.resize());
  devices = await (await fetch('/api/devices')).json();
  for (const d of devices) $('device').add(new Option(d.name ? `${d.deviceId} · ${d.name}` : d.deviceId, d.deviceId));
  if (!devices.length) return setStatus('no devices registered');
  $('device').addEventListener('change', () => load().catch((err) => setStatus(`error: ${err.message}`)));
  $('minutes').addEventListener('change', () => load().catch((err) => setStatus(`error: ${err.message}`)));
  await load();
  setInterval(() => refreshState().catch(() => undefined), 1000);
  setInterval(() => refreshInputs().catch(() => undefined), 1000);
}

init().catch((err) => setStatus(`error: ${err.message}`));
