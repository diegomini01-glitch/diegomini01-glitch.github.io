import { h, s, bar, pct, scoreTone, date, passTotalPct } from './ui.js';

// Line chart of percentages over time with a threshold line. points: [{label, value, ok}]
export function lineChart(points, { threshold = 80, height = 180, label = 'Evolución' } = {}) {
  if (!points.length) return h('p', { class: 'empty' }, 'Todavía no hay datos.');
  const W = 640, H = height, L = 34, R = 10, T = 10, B = 24;
  const x = (i) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v) => T + (1 - v / 100) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
  [0, 25, 50, 75, 100].forEach((g) => { svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(g), y2: y(g) }), s('text', { x: 4, y: y(g) + 4 }, g + '%')); });
  // per-point thresholds (exam history mixing chapter exams and the FINAL, OPQA F-4): a stepped dashed line
  const thrs = threshold && points.some((p) => p.threshold) ? points.map((p) => Number(p.threshold) || threshold) : null;
  const mixed = thrs && new Set(thrs).size > 1;
  if (thrs && !mixed) threshold = thrs[0];
  if (mixed) {
    const edge = (i) => (i <= 0 ? L : i >= points.length ? W - R : (x(i - 1) + x(i)) / 2);
    svg.append(s('path', { class: 'thr', fill: 'none',
      d: thrs.map((t, i) => `${i ? 'L' : 'M'}${edge(i)},${y(t)} L${edge(i + 1)},${y(t)}`).join(' ') }));
  } else if (threshold) svg.append(s('line', { class: 'thr', x1: L, x2: W - R, y1: y(threshold), y2: y(threshold) }));
  svg.append(s('polyline', { class: 'line', points: points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ') }));
  points.forEach((p, i) => {
    const c = s('circle', { class: `dot ${p.ok === undefined ? '' : p.ok ? 'ok' : 'bad'}`, cx: x(i), cy: y(p.value), r: 4.5 });
    c.append(s('title', null, `${p.label}: ${pct(p.value)}`));
    svg.append(c);
  });
  const step = Math.ceil(points.length / 6);
  points.forEach((p, i) => { if (i % step === 0 || i === points.length - 1) svg.append(s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, p.short || '')); });
  // accessible data table equivalent
  const table = h('table', null, h('caption', null, label),
    h('tr', null, h('th', null, 'Fecha'), h('th', null, 'Resultado')),
    points.map((p) => h('tr', null, h('td', null, p.label), h('td', null, pct(p.value)))));
  if (thrs) table.querySelector('tr').append(h('th', null, 'Umbral de aprobado'));
  if (thrs) table.querySelectorAll('tr + tr').forEach((tr, i) => tr.append(h('td', null, pct(thrs[i]))));
  // the visually hidden wrapper clips the table (a nowrap table with a 1px width would still widen the page on phones)
  return h('div', { class: 'chart' }, svg, h('div', { class: 'sr-only' }, table),
    threshold ? h('div', { class: 'legend' }, h('span', null, mixed ? `Línea discontinua: umbral de aprobado de cada examen (${thresholdText(points)})`
        : `Línea discontinua: umbral de aprobado (${threshold}%)`),
      h('span', null, 'Punto verde: aprobado · rojo: no aprobado')) : null);
}

// «80% en los capítulos; 85% en el simulacro final»
function thresholdText(points) {
  const by = new Map();
  points.forEach((p) => { if (p.threshold) by.set(Number(p.threshold), [...(by.get(Number(p.threshold)) || []), p.final ? 'final' : 'chapter']); });
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([t, kinds]) => {
    const f = kinds.includes('final'), c = kinds.includes('chapter');
    return `${t}% ${f && c ? 'en algunos exámenes' : f ? 'en el simulacro final' : 'en los capítulos'}`;
  }).join('; ');
}

// Labelled horizontal meters: rows [{label, value(0-100)|null, detail, threshold?}]; digits = decimals of the shown value
export function meters(rows, { threshold = 80, emptyText = 'Sin datos todavía', digits = 0 } = {}) {
  if (!rows.length) return h('p', { class: 'empty' }, emptyText);
  return h('div', null, rows.map((r) => h('div', { class: 'meter' },
    h('span', { class: 'small' }, r.label, r.detail ? h('span', { class: 'muted xs' }, ` · ${r.detail}`) : null),
    h('b', null, r.value === null || r.value === undefined ? 'Sin evaluar' : pct(r.value, digits)),
    bar(r.value ?? 0, r.value === null || r.value === undefined ? '' : scoreTone(r.value, r.threshold ?? threshold), false, r.label))));
}

// exam scores for lineChart; with the dashboard chapters each point carries the pass threshold of its module (85% FINAL)
export function examPoints(scores, chapters) {
  return scores.map((s2) => ({ label: `${date(s2.date)} · ${s2.chapter_id}`, short: s2.chapter_id?.replace('CH', 'C') || '', value: Number(s2.pct), ok: s2.passed,
    threshold: chapters ? passTotalPct(chapters, s2.chapter_id) : undefined, final: s2.chapter_id === 'FINAL' }));
}
