import { h, append, clear, icon, pct, date, dur, scoreTone, passTotalPct, CHAPTER_LABEL, MODE_LABEL } from '../ui.js';
import { api } from '../api.js';
import { lineChart, meters, examPoints } from '../charts.js';

export async function render(el) {
  const [rows, d] = await Promise.all([api.history(200), api.dashboard()]);
  const exams = rows.filter((r) => r.mode === 'exam');
  const best = {};
  exams.forEach((r) => { if (!best[r.chapter_id] || Number(r.pct) > Number(best[r.chapter_id])) best[r.chapter_id] = r.pct; });
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Mis resultados'), h('p', null, 'Historial completo de exámenes y sesiones de práctica.')),
      h('a', { class: 'btn sm', href: '#/resumen' }, icon('printer'), 'Resumen imprimible')),
    h('div', { class: 'grid g2' },
      h('section', { class: 'card' }, h('h2', null, 'Notas de examen'), lineChart(examPoints(d.trends.exam_scores, d.chapters), { label: 'Notas de examen' })),
      h('section', { class: 'card' }, h('h2', null, 'Mejor nota por capítulo'),
        meters(d.chapters.map((c) => ({ label: CHAPTER_LABEL[c.id], value: best[c.id] ?? null, detail: c.attempts ? `${c.attempts} intentos` : 'sin intentos',
            threshold: passTotalPct(d.chapters, c.id) })),
          { emptyText: 'Sin exámenes todavía', digits: 1 }))),
    h('section', { class: 'card', style: { marginTop: '16px' } }, h('h2', null, 'Historial'),
      rows.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'simple' },
        h('thead', null, h('tr', null, ['Fecha', 'Tipo', 'Módulo', 'Resultado', 'Aciertos', 'Sin tiempo', 'Tiempo', ''].map((t) => h('th', null, t)))),
        h('tbody', null, rows.map((r) => h('tr', null,
          h('td', null, date(r.date)), h('td', null, MODE_LABEL[r.mode]), h('td', null, r.chapter_id ? CHAPTER_LABEL[r.chapter_id] : 'Varios'),
          h('td', null, h('b', { style: { color: `var(--${scoreTone(r.pct, r.mode === 'exam' ? passTotalPct(d.chapters, r.chapter_id) : 80)})` } }, pct(r.pct)), ' ',
            r.mode === 'exam' ? h('span', { class: `badge ${r.passed ? 'ok' : 'bad'}` }, r.passed ? 'Aprobado' : 'No aprobado') : null),
          h('td', null, `${r.correct}/${r.total}`), h('td', null, r.timed_out), h('td', null, dur(r.total_time_ms)),
          h('td', null, h('a', { href: `#/resultado/${r.attempt_id}` }, 'Ver corrección')))))))
        : h('p', { class: 'empty' }, 'Todavía no hay resultados.')));
}
