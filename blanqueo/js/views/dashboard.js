import { h, append, clear, icon, pct, num, bar, date, dur, scoreTone, CHAPTER_LABEL, TYPE_LABEL, KIND_LABEL, artLabel, MODE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { lineChart, meters, examPoints } from '../charts.js';
import { chapterList } from './chapters.js';

export async function render(el) {
  const d = await api.dashboard();
  const o = d.overall;
  const modulesPct = (100 * o.modules_passed) / o.modules_total;
  clear(el);
  append(el, 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Mi preparación'),
      h('p', null, 'Prevención del blanqueo de capitales y de la financiación del terrorismo · Ley 10/2010'))),

    d.open_attempt ? continueCard(d.open_attempt) : null,

    h('section', { class: 'card', 'aria-labelledby': 'h-prog' },
      h('h2', { id: 'h-prog', class: 'sr-only' }, 'Progreso general'),
      h('div', { class: 'grid g4' },
        stat('Progreso del temario', pct(modulesPct, 0), `${o.modules_passed} de ${o.modules_total} módulos aprobados`),
        stat('Nota media de exámenes', pct(o.avg_exam_pct), o.avg_exam_pct === null ? 'Aún sin exámenes' : 'Media de todos los intentos'),
        stat('Preguntas respondidas', num(o.questions_answered), `Acierto global: ${pct(o.accuracy_pct)}`),
        stat('Conceptos dominados', `${o.concepts_mastered}`, `${o.concepts_to_review} por repasar · ${o.concepts_total} en total`)),
      h('div', { style: { marginTop: '14px' } }, bar(modulesPct, 'ok', true, 'Progreso del temario')),
      h('p', { class: 'xs muted', style: { marginTop: '8px' } },
        `Progreso de aprendizaje: módulos aprobados. Cobertura del banco (dato distinto): has visto ${o.bank_seen} de ${o.bank_total} preguntas.`,
        o.final_passed ? ' · Simulacro final aprobado.' : '')),

    h('div', { class: 'grid g2', style: { marginTop: '16px' } },
      h('section', { class: 'card', 'aria-labelledby': 'h-due' },
        h('div', { class: 'card-head' }, h('h2', { id: 'h-due' }, 'Repaso recomendado'),
          h('span', { class: `badge ${d.due_reviews.count ? 'warn' : 'ok'}` }, `${d.due_reviews.count} pendientes`)),
        d.due_reviews.items.length
          ? h('div', { class: 'list' }, d.due_reviews.items.slice(0, 5).map((c) => h('div', { class: 'item' },
              h('div', { class: 'ico warn' }, icon('refresh')),
              h('div', { class: 'body' }, h('div', { class: 'title small' }, c.rule.length > 120 ? c.rule.slice(0, 118) + '…' : c.rule),
                h('div', { class: 'sub' }, `${artLabel(c.article)} · pág. ${c.pdf_page}`, c.mastery !== null ? ` · dominio ${pct(c.mastery, 0)}` : '')))))
          : h('p', { class: 'empty' }, 'No tienes conceptos pendientes de repaso hoy.'),
        h('div', { class: 'row', style: { marginTop: '12px' } },
          h('a', { class: 'btn primary', href: '#/repaso' }, icon('shuffle'), 'Empezar repaso inteligente'),
          h('a', { class: 'btn', href: '#/errores' }, 'Repasar mis errores'))),
      h('section', { class: 'card', 'aria-labelledby': 'h-recent' },
        h('h2', { id: 'h-recent' }, 'Actividad reciente'),
        d.recent.length ? h('div', { class: 'list' }, d.recent.slice(0, 5).map((r) => h('a', { class: 'item', href: `#/resultado/${r.attempt_id}`, style: { textDecoration: 'none' } },
            h('div', { class: `ico ${r.mode === 'exam' ? (r.passed ? 'ok' : 'bad') : ''}` }, icon(r.mode === 'exam' ? (r.passed ? 'checkCircle' : 'xCircle') : 'target')),
            h('div', { class: 'body' }, h('div', { class: 'title small' }, r.mode === 'exam' ? `${CHAPTER_LABEL[r.chapter_id]} · Examen` : MODE_LABEL[r.mode]),
              h('div', { class: 'sub' }, `${date(r.date)} · ${r.correct}/${r.total} correctas`)),
            h('div', { class: 'end' }, h('b', { style: { color: `var(--${scoreTone(r.pct)})` } }, pct(r.pct)),
              r.mode === 'exam' ? h('div', { class: 'xs muted' }, r.passed ? 'Aprobado' : 'No aprobado') : null))))
          : h('p', { class: 'empty' }, 'Aún no has completado ningún examen ni sesión de práctica.'))),

    h('section', { class: 'card journey', style: { marginTop: '16px' }, 'aria-labelledby': 'h-journey' },
      h('div', { class: 'card-head' }, h('h2', { id: 'h-journey' }, 'Itinerario de aprendizaje'), h('a', { class: 'small', href: '#/examenes' }, 'Ver exámenes')),
      chapterList(d.chapters, { compact: true })),

    h('section', { style: { marginTop: '16px' }, 'aria-labelledby': 'h-evol' },
      h('h2', { id: 'h-evol', style: { margin: '6px 0 12px' } }, 'Evolución del rendimiento'),
      h('div', { class: 'grid g2' },
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Notas de examen'), lineChart(examPoints(d.trends.exam_scores), { label: 'Notas de examen a lo largo del tiempo' })),
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Dominio por capítulo'),
          meters(d.chapters.filter((c) => c.id !== 'FINAL').map((c) => ({ label: CHAPTER_LABEL[c.id], value: c.mastery,
            detail: `${c.concepts_evaluated}/${c.concepts_total} conceptos evaluados` })))),
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Acierto por dificultad'),
          meters(d.trends.by_difficulty.map((x) => ({ label: `Nivel ${x.difficulty}`, value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` })))),
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Teoría frente a casos prácticos'),
          meters(d.trends.by_kind.map((x) => ({ label: KIND_LABEL[x.kind], value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` }))),
          h('h3', { style: { margin: '14px 0 10px' } }, 'Por tipo de pregunta'),
          meters(d.trends.by_type.map((x) => ({ label: TYPE_LABEL[x.type], value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` })))),
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Temáticas más débiles'),
          meters(d.trends.by_topic.filter((t) => t.total >= 2).sort((a, b) => a.correct / a.total - b.correct / b.total).slice(0, 8)
            .map((t) => ({ label: t.label, value: (100 * t.correct) / t.total, detail: `${CHAPTER_LABEL[t.chapter_id]} · ${t.total} respuestas` })),
            { emptyText: 'Necesitas responder algunas preguntas más para ver tus temáticas débiles.' })),
        h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Gestión del tiempo'), timeCard(d.trends.exam_scores)))),

    h('p', { class: 'disclaimer', style: { marginTop: '20px' } },
      `Fuente: ${d.source?.title || 'Ley 10/2010'} — ${d.source?.version || ''}. `,
      'Los umbrales de aprobado son objetivos internos de estudio y no representan el sistema de calificación de ningún examen oficial.'));
}

function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), h('div', { class: 'xs muted' }, sub));
}

function continueCard(a) {
  const done = a.answered + a.timed_out;
  return h('section', { class: 'card', style: { marginBottom: '16px', borderColor: 'var(--ink)' }, 'aria-labelledby': 'h-cont' },
    h('div', { class: 'row' },
      h('div', { class: 'body', style: { flex: 1, minWidth: '220px' } },
        h('h2', { id: 'h-cont', style: { marginBottom: '4px' } }, 'Continuar donde lo dejaste'),
        h('p', { class: 'muted small', style: { margin: 0 } },
          `${CHAPTER_LABEL[a.chapter_id]} · ${done} de ${a.total} preguntas completadas · quedan ${a.total - done}`,
          a.status === 'paused' ? ' · En pausa' : '')),
      h('a', { class: 'btn primary', href: `#/examen/${a.id}` }, icon('play'), 'Continuar examen')),
    h('div', { style: { marginTop: '12px' } }, bar((100 * done) / a.total, '', false, 'Progreso del examen')));
}

function timeCard(scores) {
  if (!scores.length) return h('p', { class: 'empty' }, 'Todavía no hay exámenes completados.');
  const last = scores.slice(-6);
  return h('div', null, h('table', { class: 'simple' },
    h('thead', null, h('tr', null, h('th', null, 'Examen'), h('th', null, 'Tiempo medio'), h('th', null, 'Sin tiempo'))),
    h('tbody', null, last.map((s2) => h('tr', null, h('td', null, `${CHAPTER_LABEL[s2.chapter_id]} · ${date(s2.date, false)}`),
      h('td', null, dur(s2.avg_time_ms)), h('td', null, `${s2.timed_out} de ${s2.total}`))))),
    h('p', { class: 'xs muted', style: { marginTop: '8px' } }, 'Usar el tiempo disponible no penaliza: solo cuentan las preguntas sin responder a tiempo.'));
}
