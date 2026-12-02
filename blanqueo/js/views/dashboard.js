import { h, s, append, clear, icon, greeting, pct, num, bar, date, dur, scoreTone, passTotalPct, sectionStatus, CHAPTER_LABEL, TYPE_LABEL, KIND_LABEL, artLabel, MODE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { lineChart, meters, examPoints } from '../charts.js';
import { chapterList, startExam } from './chapters.js';
import { firstName, onCleanup } from '../app.js';

export async function render(el) {
  const d = await api.dashboard();
  const o = d.overall;
  const modulesPct = (100 * o.modules_passed) / o.modules_total;
  const name = firstName();
  const next = d.chapters.find((c) => c.unlocked && !c.passed_at);
  // greeting follows the local clock while the page stays open (checked every 30 s and when the tab regains focus)
  const text = () => `${greeting()}${name ? ', ' + name : ''}`;
  const heading = h('h1', { id: 'h-hero' }, text());
  const refresh = () => { const t = text(); if (heading.textContent !== t) heading.textContent = t; };
  const timer = setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', refresh);
  onCleanup(() => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); });
  const cta = d.open_attempt
    ? h('a', { class: 'btn primary', href: `#/examen/${d.open_attempt.id}` }, icon('play'), 'Continuar examen')
    : next ? h('button', { class: 'btn primary', onclick: () => startExam(next.id) }, icon('play'), `Empezar: ${CHAPTER_LABEL[next.id]}`)
      : h('a', { class: 'btn primary', href: '#/repaso' }, icon('shuffle'), 'Repaso inteligente');

  append(clear(el),
    h('section', { class: 'hero', 'aria-labelledby': 'h-hero' },
      h('div', { class: 'hero-grid' },
        h('div', null,
          h('div', { class: 'kicker' }, 'Celia sin Límites · Ley 10/2010'),
          heading,
          h('p', null, heroLine(o, next, d.open_attempt)),
          h('div', { class: 'row', style: { marginTop: '18px' } }, cta,
            h('a', { class: 'btn', href: '#/temario' }, icon('book'), 'Temario'))),
        ring(modulesPct, `${o.modules_passed}/${o.modules_total}`)),
      h('div', { class: 'hero-stats' },
        hs('Nota media', pct(o.avg_exam_pct), o.avg_exam_pct === null ? 'Aún sin exámenes' : 'de tus exámenes'),
        hs('Preguntas respondidas', num(o.questions_answered), `Acierto ${pct(o.accuracy_pct)}`),
        hs('Conceptos dominados', `${o.concepts_mastered}`, `de ${o.concepts_total} · ${o.concepts_to_review} por reforzar`),
        hs('Banco visto', `${o.bank_seen}`, `de ${o.bank_total} preguntas`))),

    h('div', { class: 'dash' },
      h('div', { class: 'col' },
        h('section', { class: 'card journey', 'aria-labelledby': 'h-journey' },
          h('div', { class: 'card-head' }, h('h2', { id: 'h-journey' }, 'Itinerario de aprendizaje'), h('a', { class: 'small', href: '#/examenes' }, 'Ver exámenes')),
          chapterList(d.chapters, { compact: true }))),
      h('div', { class: 'col' },
        d.open_attempt ? continueCard(d.open_attempt) : null,
        h('section', { class: 'card', 'aria-labelledby': 'h-due' },
          h('div', { class: 'card-head' }, h('h2', { id: 'h-due' }, 'Repaso recomendado'),
            h('span', { class: `badge ${d.due_reviews.count ? 'warn' : 'ok'}` }, `${d.due_reviews.count} ${d.due_reviews.count === 1 ? 'pendiente' : 'pendientes'} de repaso`)),
          d.due_reviews.items.length
            ? h('div', { class: 'list' }, d.due_reviews.items.slice(0, 4).map((c) => h('div', { class: 'item' },
                h('div', { class: 'ico warn' }, icon('refresh')),
                h('div', { class: 'body' }, h('div', { class: 'title small' }, c.rule.length > 110 ? c.rule.slice(0, 108) + '…' : c.rule),
                  h('div', { class: 'sub' }, `${artLabel(c.article)} · pág. ${c.pdf_page}`, c.mastery !== null ? ` · dominio ${pct(c.mastery, 0)}` : '')))))
            : h('p', { class: 'empty' }, 'No tienes conceptos pendientes de repaso hoy.'),
          h('div', { class: 'row', style: { marginTop: '12px' } },
            h('a', { class: 'btn primary sm', href: '#/repaso' }, icon('shuffle'), 'Repaso inteligente'),
            h('a', { class: 'btn sm', href: '#/errores' }, 'Mis errores'))),
        h('section', { class: 'card', 'aria-labelledby': 'h-recent' },
          h('h2', { id: 'h-recent' }, 'Actividad reciente'),
          d.recent.length ? h('div', { class: 'list' }, d.recent.slice(0, 5).map((r) => h('a', { class: 'item', href: `#/resultado/${r.attempt_id}`, style: { textDecoration: 'none' } },
              h('div', { class: `ico ${r.mode === 'exam' ? (r.passed ? 'ok' : 'bad') : ''}` }, icon(r.mode === 'exam' ? (r.passed ? 'checkCircle' : 'xCircle') : 'target')),
              h('div', { class: 'body' }, h('div', { class: 'title small' }, r.mode === 'exam' ? `${CHAPTER_LABEL[r.chapter_id]} · Examen` : MODE_LABEL[r.mode]),
                h('div', { class: 'sub' }, `${date(r.date)} · ${r.correct}/${r.total} correctas`)),
              h('div', { class: 'end' }, h('b', { style: { color: `var(--${scoreTone(r.pct, r.mode === 'exam' ? passTotalPct(d.chapters, r.chapter_id) : 80)})` } }, pct(r.pct)),
                r.mode === 'exam' ? h('div', { class: 'xs muted' }, r.passed ? 'Aprobado' : 'No aprobado') : null))))
            : h('p', { class: 'empty' }, 'Aún no has completado ningún examen ni sesión de práctica.')))),

    h('div', { class: 'section-title' }, h('h2', null, 'Evolución del rendimiento')),
    h('div', { class: 'charts' },
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Notas de examen'), lineChart(examPoints(d.trends.exam_scores, d.chapters), { label: 'Notas de examen a lo largo del tiempo' })),
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Dominio por capítulo'),
        meters(d.chapters.filter((c) => c.id !== 'FINAL').map((c) => ({ label: CHAPTER_LABEL[c.id], value: c.mastery,
          detail: `${c.concepts_evaluated}/${c.concepts_total} conceptos` }))),
        sectionMeters(d.sections)),
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Temáticas más débiles'),
        meters(d.trends.by_topic.filter((t) => t.total >= 2).sort((a, b) => a.correct / a.total - b.correct / b.total).slice(0, 7)
          .map((t) => ({ label: t.label, value: (100 * t.correct) / t.total, detail: `${CHAPTER_LABEL[t.chapter_id]} · ${t.total} respuestas` })),
          { emptyText: 'Responde algunas preguntas más para ver tus temáticas débiles.' })),
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Acierto por dificultad'),
        meters(d.trends.by_difficulty.map((x) => ({ label: `Nivel ${x.difficulty}`, value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` })))),
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Teoría y casos prácticos'),
        meters(d.trends.by_kind.map((x) => ({ label: KIND_LABEL[x.kind], value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` }))),
        h('h3', { style: { margin: '14px 0 10px' } }, 'Por tipo de pregunta'),
        meters(d.trends.by_type.map((x) => ({ label: TYPE_LABEL[x.type], value: (100 * x.correct) / x.total, detail: `${x.total} respuestas` })))),
      h('div', { class: 'card' }, h('h3', { style: { marginBottom: '10px' } }, 'Gestión del tiempo'), timeCard(d.trends.exam_scores))),

    h('p', { class: 'disclaimer', style: { marginTop: '22px' } },
      `Fuente: ${d.source?.title || 'Ley 10/2010'} — ${d.source?.version || ''}. `,
      'Los umbrales de aprobado son objetivos internos de estudio y no representan el sistema de calificación de ningún examen oficial. ',
      'Progreso del temario = módulos aprobados; banco visto = preguntas distintas que has respondido (son datos diferentes). ',
      'Pendientes de repaso = conceptos cuya fecha de repaso espaciado ya ha llegado; por reforzar = conceptos con dominio inferior al 60 % o con un repaso pendiente.'));
}

// Mastery by section. In the Ley 10/2010 only Chapter II is divided into sections. Status = text + icon, never colour only.
function sectionMeters(sections) {
  if (!sections?.length) return null;
  return h('div', null, h('h3', { style: { margin: '14px 0 10px' } }, 'Capítulo II por secciones'),
    sections.map((x) => {
      const st = sectionStatus(x.mastery);
      return h('div', { class: 'meter' },
        h('span', { class: 'small' }, x.label, h('span', { class: 'muted xs' }, ` · ${x.article_range} · ${x.concepts_evaluated}/${x.concepts_total} conceptos`)),
        h('span', { class: `badge ${st.tone}` }, icon(st.ico), x.mastery === null ? st.text : `${pct(x.mastery, 0)} · ${st.text}`),
        bar(x.mastery ?? 0, x.mastery === null ? '' : scoreTone(x.mastery), false, `Dominio de la ${x.label}`));
    }));
}

function heroLine(o, next, open) {
  if (open) return `Tienes un examen de ${CHAPTER_LABEL[open.chapter_id]} a medias: ${open.answered + open.timed_out} de ${open.total} preguntas completadas.`;
  if (o.final_passed) return 'Has superado el simulacro final. Sigue repasando para mantener lo aprendido.';
  if (!o.modules_passed) return 'Empieza por el Capítulo I. Cada capítulo aprobado desbloquea el siguiente; el PDF completo está siempre disponible.';
  return `Llevas ${o.modules_passed} de ${o.modules_total} módulos aprobados.${next ? ` Siguiente paso: ${CHAPTER_LABEL[next.id]}.` : ''}`;
}

function hs(label, value, sub) {
  return h('div', { class: 'hs' }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, value), h('div', { class: 's' }, sub));
}

function ring(p, label) {
  const r = 52, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, p));
  const prog = s('circle', { class: 'p', cx: 66, cy: 66, r, 'stroke-dasharray': `${(c * v) / 100} ${c}` });
  return s('svg', { class: 'ring', viewBox: '0 0 132 132', role: 'img', 'aria-label': `Progreso del temario: ${Math.round(v)} %, ${label} módulos` },
    s('circle', { class: 't', cx: 66, cy: 66, r }), v > 0 ? prog : null,
    s('text', { x: 66, y: 68, 'text-anchor': 'middle', 'font-size': 26 }, `${Math.round(v)}%`),
    s('text', { x: 66, y: 90, 'text-anchor': 'middle', 'font-size': 11, opacity: .8 }, `${label} módulos`));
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
