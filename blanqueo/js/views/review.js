import { h, append, clear, icon, toast, artLabel, pct } from '../ui.js';
import { api } from '../api.js';
import { navigate } from '../app.js';

export async function render(el, { hash }) {
  const mistakes = hash.startsWith('#/errores');
  const mode = mistakes ? 'mistakes' : 'review';
  // availability (019) is optional: if it cannot be read the page keeps the start button and the server decides
  const [d, avail] = await Promise.all([api.dashboard(), api.practiceAvailability(mode).catch(() => null)]);
  const nothing = avail && avail.questions === 0;
  const open = (d.open_practice || []).find((p) => p.mode === (mistakes ? 'mistakes' : 'review'));
  const size = h('select', { id: 'n', style: { width: 'auto' } }, [10, 12, 15, 20].map((n) => h('option', { value: n, selected: n === 12 || null }, `${n} preguntas`)));
  const timed = h('input', { type: 'checkbox', id: 'timed' });
  const start = h('button', { class: 'btn primary', onclick: async () => {
      start.disabled = true;
      try {
        const r = await api.startPractice(mode, {}, Number(size.value), timed.checked, true);
        if (r.short) toast(`Solo hay ${r.total} ${r.total === 1 ? 'pregunta disponible' : 'preguntas disponibles'}: la sesión tendrá ${r.total} en lugar de ${r.requested}.`);
        navigate(`#/sesion/${r.id}`);
      } catch (e) {
        toast(e.message); start.disabled = false;
        if (e.code === 'AML_NO_MISTAKES' || e.code === 'AML_NO_QUESTIONS') render(el, { hash });
      }
    } }, icon('play'), mistakes ? 'Empezar repaso de errores' : 'Empezar repaso');
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, mistakes ? 'Repasar mis errores' : 'Repaso inteligente'),
      h('p', null, mistakes ? 'Practica los conceptos en los que has fallado, con formulaciones distintas siempre que sea posible.'
        : 'Sesiones cortas que combinan conceptos pendientes de repaso, errores anteriores y conceptos con poco dominio.'))),
    open ? h('div', { class: 'callout', style: { marginBottom: '16px' } }, `Tienes una sesión a medias (${open.current_index} de ${open.total}). `,
      h('a', { href: `#/sesion/${open.id}` }, 'Continuarla'), '. Si empiezas una nueva, la anterior se cerrará.') : null,
    nothing ? emptyState(mistakes) : h('section', { class: 'card' },
      avail && mistakes ? h('p', { class: 'small', style: { marginBottom: '12px' } },
        `Tienes ${avail.questions} ${avail.questions === 1 ? 'pregunta disponible' : 'preguntas disponibles'} sobre ${avail.concepts} ${avail.concepts === 1 ? 'concepto' : 'conceptos'} en ${avail.concepts === 1 ? 'el' : 'los'} que has fallado.`,
        avail.max_session < 20 ? ` Cada sesión puede incluir como máximo ${avail.max_session} (una por familia de preguntas); si eliges más, la sesión será más corta.` : '') : null,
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

function emptyState(mistakes) {
  return h('section', { class: 'card stack' },
    h('h2', null, mistakes ? 'Todavía no tienes errores que repasar' : 'No hay preguntas disponibles para repasar'),
    mistakes
      ? h('p', null, 'Aquí aparecerán las preguntas de los conceptos que falles en los exámenes y en las sesiones de práctica, para que puedas repasarlos con formulaciones distintas. Por ahora no has fallado ninguna pregunta, así que no hay nada que repasar.')
      : h('p', null, 'Ahora mismo no hay preguntas disponibles en el material desbloqueado.'),
    h('p', { class: 'muted' }, mistakes
      ? 'Mientras tanto, refuerza lo que estudias con el Repaso inteligente o avanza con los exámenes del temario.'
      : 'Prueba más tarde o continúa con los exámenes del temario.'),
    h('div', { class: 'row', style: { marginTop: '4px' } },
      mistakes ? h('a', { class: 'btn primary', href: '#/repaso' }, icon('shuffle'), 'Ir al Repaso inteligente') : null,
      h('a', { class: mistakes ? 'btn' : 'btn primary', href: '#/examenes' }, icon('cap'), 'Ver exámenes')));
}
