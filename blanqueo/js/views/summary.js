import { h, append, clear, icon, pct, date, CHAPTER_LABEL, artLabel } from '../ui.js';
import { api } from '../api.js';

export async function render(el) {
  const s = await api.summary();
  const mastery = Object.fromEntries((s.by_chapter_mastery || []).map((m) => [m.chapter_id, m.mastery]));
  const done = s.final?.passed;
  append(clear(el), 
    done ? h('section', { class: 'card', style: { textAlign: 'center', marginBottom: '16px', borderColor: 'var(--ok)' } },
      h('div', { style: { color: 'var(--ok)' } }, icon('checkCircle')),
      h('h1', { style: { margin: '6px 0' } }, '¡Enhorabuena! Has completado la preparación'),
      h('p', { class: 'muted' }, `Simulacro final superado con un ${pct(s.final.pct)} (${s.final.correct} de ${s.final.total}).`)) : null,
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Resumen de preparación'),
      h('p', null, `${s.email || ''} · generado el ${date(s.generated_at)}`)),
      h('button', { class: 'btn no-print', onclick: () => window.print() }, icon('printer'), 'Imprimir o guardar en PDF')),
    h('section', { class: 'card' }, h('h2', null, 'Módulos'),
      h('table', { class: 'simple' }, h('thead', null, h('tr', null, ['Módulo', 'Estado', 'Mejor nota', 'Intentos', 'Dominio'].map((t) => h('th', null, t)))),
        h('tbody', null, s.chapters.map((c) => h('tr', null, h('td', null, `${CHAPTER_LABEL[c.id]} · ${c.title}`),
          h('td', null, c.passed_at ? `Aprobado (${date(c.passed_at, false)})` : 'Pendiente'), h('td', null, pct(c.best_pct)),
          h('td', null, c.attempts), h('td', null, mastery[c.id] !== undefined ? pct(mastery[c.id], 0) : '—')))))),
    h('section', { class: 'card', style: { marginTop: '16px' } }, h('h2', null, 'Puntos fuertes y débiles'),
      h('h3', null, 'Conceptos más débiles'),
      (s.recommendations?.weakest_concepts || []).length ? h('ul', null, s.recommendations.weakest_concepts.map((c) => h('li', null, `${artLabel(c.article)}: ${c.rule} (${pct(c.mastery, 0)})`)))
        : h('p', { class: 'empty' }, 'Sin conceptos débiles destacados.'),
      h('h3', null, 'Conceptos recuperados'),
      (s.recommendations?.improving || []).length ? h('ul', null, s.recommendations.improving.map((c) => h('li', null, `${artLabel(c.article)}: ${c.rule}`)))
        : h('p', { class: 'empty' }, '—')),
    h('p', { class: 'disclaimer', style: { marginTop: '16px' } },
      `Material de estudio: ${s.source?.title} (${s.source?.version}). `,
      'Este resumen refleja el progreso en una herramienta de estudio personal. No es una titulación, certificación profesional ni acreditación oficial.'));
}
