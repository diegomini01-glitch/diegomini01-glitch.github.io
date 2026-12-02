// DOM helpers. All user/content text goes through textContent — never innerHTML with data.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
    // horizontally scrollable tables must be reachable by keyboard (WCAG 2.1.1; axe scrollable-region-focusable)
    if (/(^|\s)scroll-x(\s|$)/.test(el.className) && !el.hasAttribute('tabindex')) {
      el.tabIndex = 0; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Tabla (desplazable horizontalmente)');
    }
  }
  append(el, ...children);
  return el;
}

export function append(el, ...children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const SVGNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c !== null && c !== undefined) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// Icon set (stroke icons, 24x24)
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v16M8 7h7',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  file: 'M6 2h8l6 6v14H6zM14 2v6h6M9 13h6M9 17h6',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  check: 'M5 12l5 5 9-10',
  checkCircle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  x: 'M6 6l12 12M18 6L6 18',
  xCircle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6',
  play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8l6 4-6 4z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  alert: 'M12 3l10 18H2zM12 10v5M12 18v.01',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  arrowR: 'M5 12h14M13 6l6 6-6 6',
  arrowL: 'M19 12H5M11 6l-6 6 6 6',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  pause: 'M8 5v14M16 5v14',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-2-4-2 1-2-1-1-2h-4l-1 2-2 1-2-1-2 4 2 1v0l-2 1 2 4 2-1 2 1 1 2h4l1-2 2-1 2 1 2-4z',
  printer: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
};
export function icon(name, cls) {
  return s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round',
                    'stroke-linejoin': 'round', 'aria-hidden': 'true', class: cls }, s('path', { d: P[name] || P.file }));
}

// ---------------------------------------------------------------- formatting (es-ES)
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
export function pct(v, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(Number(v)) + '%';
}
export const num = (v) => (v === null || v === undefined ? '—' : nf1.format(Number(v)));
export function dur(ms) {
  if (ms === null || ms === undefined) return '—';
  const t = Math.max(0, Math.round(ms / 1000)); const m = Math.floor(t / 60); const s2 = t % 60;
  return m ? `${m} min ${String(s2).padStart(2, '0')} s` : `${s2} s`;
}
export function clock(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export function date(d, withTime = true) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('es-ES', withTime ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
                                                    : { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d));
}

export const CHAPTER_LABEL = { CH1: 'Capítulo I', CH2: 'Capítulo II', CH3: 'Capítulo III', CH4: 'Capítulo IV', CH5: 'Capítulo V',
  CH6: 'Capítulo VI', CH7: 'Capítulo VII', CH8: 'Capítulo VIII', COMP: 'Disposiciones complementarias', FINAL: 'Simulacro final' };
export const TYPE_LABEL = { single: 'Respuesta única', multi: 'Respuesta múltiple', truefalse: 'Verdadero o falso',
  matching: 'Relacionar', ordering: 'Ordenar' };
export const KIND_LABEL = { theory: 'Teórica', practice: 'Caso práctico' };
export const DIFF_LABEL = { 1: 'Básica', 2: 'Básica', 3: 'Intermedia', 4: 'Avanzada', 5: 'Avanzada' };
export const MODE_LABEL = { exam: 'Examen', review: 'Repaso inteligente', mistakes: 'Repasar mis errores', practice: 'Práctica libre' };
export function artLabel(a) {
  if (!a) return '';
  if (a === 'PREAMBULO') return 'Preámbulo';
  const m = /^(DA|DT|DF)(\d+)$/.exec(a);
  if (m) return { DA: 'Disposición adicional ', DT: 'Disposición transitoria ', DF: 'Disposición final ' }[m[1]] + m[2];
  if (a === 'DDER') return 'Disposición derogatoria';
  return 'Artículo ' + a;
}
// configured overall pass threshold of a module (aml.chapters.pass_total_pct, sent by aml_dashboard); the defaults mirror
// 002_reference_data.sql and are only used when the configuration is not at hand
export const DEFAULT_PASS_PCT = { FINAL: 85 };
export function passTotalPct(chapters, id) {
  const c = (chapters || []).find((x) => x.id === id);
  const v = Number(c?.pass_total_pct);
  return Number.isFinite(v) && v > 0 ? v : (DEFAULT_PASS_PCT[id] ?? 80);
}

// «Ver en el PDF: pág. 8 · 30 · 39» — one link per cited page, so the page of the cited article is always one click away (OPQA F-1)
export function pdfPageLinks(pages) {
  const list = [...new Set((pages || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!list.length) return null;
  const out = ['Ver en el PDF: pág. '];
  list.forEach((p, i) => {
    if (i) out.push(' · ');
    out.push(h('a', { href: `#/pdf/${p}`, class: 'pdf-page-link', 'aria-label': `Abrir el PDF en la página ${p}` }, String(p)));
  });
  return h('span', { class: 'pdf-links' }, out);
}
export function scoreTone(p, threshold = 80) {
  if (p === null || p === undefined) return '';
  return Number(p) >= threshold ? 'ok' : Number(p) >= 60 ? 'warn' : 'bad';
}

// mastery status label for section aggregates (thresholds of the "mastery" configuration: 80 mastered, < 60 needs review)
export function sectionStatus(m) {
  if (m === null || m === undefined) return { tone: '', ico: 'minus', text: 'Sin evaluar' };
  if (Number(m) >= 80) return { tone: 'ok', ico: 'check', text: 'Dominada' };
  if (Number(m) < 60) return { tone: 'warn', ico: 'alert', text: 'Por reforzar' };
  return { tone: 'info', ico: 'trend', text: 'En progreso' };
}

export function bar(valuePct, tone = '', thick = false, label) {
  const v = Math.max(0, Math.min(100, Number(valuePct) || 0));
  const span = h('span'); span.style.width = v + '%';
  return h('div', { class: `bar ${tone} ${thick ? 'thick' : ''}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100,
                    'aria-valuenow': Math.round(v), 'aria-label': label || null }, span);
}

let toastTimer;
export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3800);
}

export function confirmDialog({ title, body, ok = 'Confirmar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const d = h('dialog', { 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t' }, title), h('p', { class: 'muted', style: { marginTop: '8px' } }, body),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px' } },
        h('button', { class: 'btn', value: 'no', onclick: () => d.close('no') }, cancel),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => d.close('yes') }, ok)));
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    document.body.append(d); d.showModal();
  });
}

export function promptDialog({ title, body, placeholder, ok = 'Enviar' }) {
  return new Promise((resolve) => {
    const ta = h('textarea', { placeholder, maxlength: 2000, 'aria-label': title });
    const d = h('dialog', { 'aria-labelledby': 'dlg-p' },
      h('h2', { id: 'dlg-p' }, title), body ? h('p', { class: 'muted small', style: { marginTop: '8px' } }, body) : null, ta,
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } },
        h('button', { class: 'btn', onclick: () => d.close('') }, 'Cancelar'),
        h('button', { class: 'btn primary', onclick: () => d.close('ok') }, ok)));
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok' ? ta.value.trim() : null); d.remove(); });
    document.body.append(d); d.showModal(); ta.focus();
  });
}

export function loading(text = 'Cargando…') {
  return h('div', { class: 'boot' }, h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', null, text));
}
export function errorBox(err, retry) {
  return h('div', { class: 'callout bad', role: 'alert' }, h('p', null, err?.message || String(err)),
    retry ? h('button', { class: 'btn sm', onclick: retry }, icon('refresh'), 'Reintentar') : null);
}
export function uuid() {
  return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
}

// Greeting by the student's local time: 05:00–11:59 días, 12:00–19:59 tardes, 20:00–04:59 noches.
export function greeting(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m >= 5 * 60 && m < 12 * 60) return 'Buenos días';
  if (m >= 12 * 60 && m < 20 * 60) return 'Buenas tardes';
  return 'Buenas noches';
}
