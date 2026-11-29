import { h, append, clear, icon, toast, artLabel, pct } from '../ui.js';
import { api } from '../api.js';
import { navigate } from '../app.js';

export async function render(el, { hash }) {
  const mistakes = hash.startsWith('#/errores');
  const d = await api.dashboard();
  const open = (d.open_practice || []).find((p) => p.mode === (mistakes ? 'mistakes' : 'review'));
  const size = h('select', { id: 'n', style: { width: 'auto' } }, [10, 12, 15, 20].map((n) => h('option', { value: n, selected: n === 12 || null }, `${n} preguntas`)));
  const timed = h('input', { type: 'checkbox', id: 'timed' });
  const start = h('button', { class: 'btn primary', onclick: async () => {
      start.disabled = true;
      try {
        const r = await api.startPractice(mistakes ? 'mistakes' : 'review', {}, Number(size.value), timed.checked, true);
        navigate(`#/sesion/${r.id}`);
      } catch (e) { toast(e.message); start.disabled = false; }
    } }, icon('play'), mistakes ? 'Empezar repaso de errores' : 'Empezar repaso');
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, mistakes ? 'Repasar mis errores' : 'Repaso inteligente'),
      h('p', null, mistakes ? 'Practica los conceptos en los que has fallado, con formulaciones distintas siempre que sea posible.'
        : 'Sesiones cortas que combinan conceptos pendientes de repaso, errores anteriores y conceptos con poco dominio.'))),
    open ? h('div', { class: 'callout', style: { marginBottom: '16px' } }, `Tienes una sesión a medias (${open.current_index} de ${open.total}). `,
      h('a', { href: `#/sesion/${open.id}` }, 'Continuarla'), '. Si empiezas una nueva, la anterior se cerrará.') : null,
    h('section', { class: 'card' },
      h('div', { class: 'row' }, h('label', { class: 'field', for: 'n' }, 'Tamaño de la sesión', size),
        h('label', { class: 'chip', for: 'timed', style: { marginTop: '22px' } }, timed, 'Con temporizador')),
      h('p', { class: 'small muted', style: { marginTop: '12px' } },
        'Verás la corrección y la explicación después de cada respuesta. Estas sesiones no desbloquean capítulos, pero sí actualizan tu dominio de cada concepto y tu calendario de repaso.'),
      h('div', { style: { marginTop: '12px' } }, start)),
    !mistakes ? h('section', { class: 'card', style: { marginTop: '16px' } },
      h('h2', null, `Conceptos pendientes de repaso (${d.due_reviews.count})`),
      d.due_reviews.items.length ? h('div', { class: 'list' }, d.due_reviews.items.map((c) => h('div', { class: 'item' },
        h('div', { class: 'body' }, h('div', { class: 'small' }, c.rule), h('div', { class: 'sub' }, `${artLabel(c.article)}${c.mastery !== null ? ' · dominio ' + pct(c.mastery, 0) : ''}`)),
        h('a', { class: 'small', href: `#/pdf/${c.pdf_page}` }, `Pág. ${c.pdf_page}`))))
        : h('p', { class: 'empty' }, 'Nada pendiente hoy. El repaso usará tus conceptos con menor dominio.'),
      h('p', { class: 'xs muted', style: { marginTop: '10px' } }, 'Intervalos de repaso: 1, 3, 7, 14 y 30 días. Aciertos con preguntas distintas alargan el intervalo; un fallo lo reinicia y el concepto pasa a ser prioritario.')) : null);
}
