import { h, append, clear, icon, toast, CHAPTER_LABEL, TYPE_LABEL, artLabel } from '../ui.js';
import { api } from '../api.js';
import { navigate } from '../app.js';

export async function render(el, { query }) {
  const cat = await api.catalog();
  const unlocked = cat.chapters.filter((c) => c.unlocked);
  const pre = query?.get('c');
  const chosen = new Set(pre && unlocked.some((c) => c.id === pre) ? [pre] : unlocked.map((c) => c.id));
  const articles = h('div', { class: 'chips' }), topics = h('div', { class: 'chips' });
  const selArts = new Set(), selTopics = new Set(), selDiff = new Set(), selTypes = new Set();

  const chip = (label, set, val, onchange) => {
    const inp = h('input', { type: 'checkbox', checked: set.has(val) || null, onchange: () => { inp.checked ? set.add(val) : set.delete(val); onchange?.(); } });
    return h('label', { class: 'chip' }, inp, label);
  };
  const redraw = () => {
    clear(articles); clear(topics); selArts.clear(); selTopics.clear();
    unlocked.filter((c) => chosen.has(c.id)).forEach((c) => {
      (c.articles || []).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b)).forEach((a) => articles.append(chip(artLabel(a), selArts, a)));
      (c.topics || []).forEach((t) => topics.append(chip(`${t.label} (${t.questions})`, selTopics, t.id)));
    });
    if (!articles.childNodes.length) articles.append(h('span', { class: 'empty' }, 'Selecciona algún capítulo.'));
  };

  const n = h('input', { type: 'number', min: 1, max: 40, value: 12, id: 'pn', style: { width: '110px' } });
  const timed = h('input', { type: 'checkbox', id: 'pt' });
  const fb = h('input', { type: 'checkbox', id: 'pf', checked: true });
  const start = h('button', { class: 'btn primary', onclick: async () => {
      const f = { chapters: [...chosen] };
      if (!f.chapters.length) return toast('Selecciona al menos un capítulo.');
      if (selArts.size) f.articles = [...selArts];
      if (selTopics.size) f.topics = [...selTopics];
      if (selDiff.size) f.difficulties = [...selDiff].map(Number);
      if (selTypes.size) f.types = [...selTypes];
      start.disabled = true;
      try {
        const r = await api.startPractice('practice', f, Number(n.value) || 12, timed.checked, fb.checked);
        // fewer matching questions than requested: the server builds a shorter session with all of them (019)
        if (r.short) toast(`Con esos filtros solo hay ${r.total} ${r.total === 1 ? 'pregunta disponible' : 'preguntas disponibles'}: la sesión tendrá ${r.total} en lugar de ${r.requested}.`);
        navigate(`#/sesion/${r.id}`);
      } catch (e) { toast(e.code === 'no_valid_exam' ? 'No hay suficientes preguntas con esos filtros. Prueba a ampliarlos.' : e.message); start.disabled = false; }
    } }, icon('play'), 'Empezar práctica');

  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Práctica libre'),
      h('p', null, 'Configura tu propia sesión con el material desbloqueado. La práctica no cuenta para desbloquear capítulos.'))),
    unlocked.length ? null : h('p', null, 'Aún no hay capítulos desbloqueados.'),
    h('section', { class: 'card stack' },
      h('h2', null, 'Capítulos'),
      h('div', { class: 'chips' }, cat.chapters.map((c) => c.unlocked ? chip(`${CHAPTER_LABEL[c.id]} (${c.questions})`, chosen, c.id, redraw)
        : h('span', { class: 'chip', 'aria-disabled': 'true', style: { opacity: 0.5 } }, `${CHAPTER_LABEL[c.id]} · bloqueado`))),
      h('h2', { style: { marginTop: '8px' } }, 'Artículos (opcional)'), articles,
      h('details', null, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Temáticas (opcional)'), h('div', { style: { marginTop: '10px' } }, topics)),
      h('h2', { style: { marginTop: '8px' } }, 'Dificultad (opcional)'),
      h('div', { class: 'chips' }, [1, 2, 3, 4, 5].map((d) => chip(`Nivel ${d}`, selDiff, String(d)))),
      h('h2', { style: { marginTop: '8px' } }, 'Tipos de pregunta (opcional)'),
      h('div', { class: 'chips' }, Object.entries(TYPE_LABEL).map(([k, v]) => chip(v, selTypes, k))),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('label', { class: 'field', for: 'pn' }, 'Número de preguntas', n),
        h('label', { class: 'chip', for: 'pt', style: { marginTop: '22px' } }, timed, 'Con temporizador'),
        h('label', { class: 'chip', for: 'pf', style: { marginTop: '22px' } }, fb, 'Corrección inmediata')),
      h('div', null, start)));
  redraw();
}
