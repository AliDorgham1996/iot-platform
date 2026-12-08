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
  await load();
}

init().catch((err) => setStatus(`error: ${err.message}`));
