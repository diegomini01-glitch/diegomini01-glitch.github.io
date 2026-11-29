import { h, s, bar, pct, scoreTone, date } from './ui.js';

// Line chart of percentages over time with a threshold line. points: [{label, value, ok}]
export function lineChart(points, { threshold = 80, height = 180, label = 'Evolución' } = {}) {
  if (!points.length) return h('p', { class: 'empty' }, 'Todavía no hay datos.');
  const W = 640, H = height, L = 34, R = 10, T = 10, B = 24;
  const x = (i) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v) => T + (1 - v / 100) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
  [0, 25, 50, 75, 100].forEach((g) => { svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(g), y2: y(g) }), s('text', { x: 4, y: y(g) + 4 }, g + '%')); });
  if (threshold) svg.append(s('line', { class: 'thr', x1: L, x2: W - R, y1: y(threshold), y2: y(threshold) }));
  svg.append(s('polyline', { class: 'line', points: points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ') }));
  points.forEach((p, i) => {
    const c = s('circle', { class: `dot ${p.ok === undefined ? '' : p.ok ? 'ok' : 'bad'}`, cx: x(i), cy: y(p.value), r: 4.5 });
    c.append(s('title', null, `${p.label}: ${pct(p.value)}`));
    svg.append(c);
  });
  const step = Math.ceil(points.length / 6);
  points.forEach((p, i) => { if (i % step === 0 || i === points.length - 1) svg.append(s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, p.short || '')); });
  // accessible data table equivalent
  const table = h('table', { class: 'sr-only' }, h('caption', null, label),
    h('tr', null, h('th', null, 'Fecha'), h('th', null, 'Resultado')),
    points.map((p) => h('tr', null, h('td', null, p.label), h('td', null, pct(p.value)))));
  return h('div', { class: 'chart' }, svg, table,
    threshold ? h('div', { class: 'legend' }, h('span', null, `Línea discontinua: umbral de aprobado (${threshold}%)`),
      h('span', null, 'Punto verde: aprobado · rojo: no aprobado')) : null);
}

// Labelled horizontal meters: rows [{label, value(0-100)|null, detail}]
export function meters(rows, { threshold = 80, emptyText = 'Sin datos todavía' } = {}) {
  if (!rows.length) return h('p', { class: 'empty' }, emptyText);
  return h('div', null, rows.map((r) => h('div', { class: 'meter' },
    h('span', { class: 'small' }, r.label, r.detail ? h('span', { class: 'muted xs' }, ` · ${r.detail}`) : null),
    h('b', null, r.value === null || r.value === undefined ? 'Sin evaluar' : pct(r.value, 0)),
    bar(r.value ?? 0, r.value === null || r.value === undefined ? '' : scoreTone(r.value, threshold), false, r.label))));
}

export function examPoints(scores) {
  return scores.map((s2) => ({ label: `${date(s2.date)} · ${s2.chapter_id}`, short: s2.chapter_id?.replace('CH', 'C') || '', value: Number(s2.pct), ok: s2.passed }));
}
