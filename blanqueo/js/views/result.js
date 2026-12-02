import { h, append, clear, icon, pct, dur, date, bar, scoreTone, toast, promptDialog, CHAPTER_LABEL, TYPE_LABEL, KIND_LABEL, DIFF_LABEL, MODE_LABEL, artLabel, pdfPageLinks, passTotalPct } from '../ui.js';
import { api } from '../api.js';
import { lineChart, meters } from '../charts.js';
import { annotatedOptions, describeEl, describeMarked } from '../questions.js';
import { startExam } from './chapters.js';

export async function render(el, { params }) {
  const id = params[0];
  const r = await api.result(id);
  const res = r.result, a = r.attempt, isExam = a.mode === 'exam';
  const threshold = passTotalPct(null, a.chapter_id);   // 85 FINAL, 80 chapters (002 reference data)
  const tone = isExam ? (res.passed ? 'ok' : 'bad') : scoreTone(res.pct);
  clear(el);

  const head = h('div', { class: 'page-head' }, h('div', null,
    h('h1', null, isExam ? `Resultado · ${CHAPTER_LABEL[a.chapter_id]}` : `Resultado · ${MODE_LABEL[a.mode]}`),
    h('p', null, `${a.chapter_title ? a.chapter_title + ' · ' : ''}Intento ${a.attempt_no} · ${date(a.completed_at)}`)),
    h('button', { class: 'btn sm no-print', onclick: () => window.print() }, icon('printer'), 'Imprimir'));

  const summary = h('section', { class: 'card', 'aria-labelledby': 'h-sum' },
    h('h2', { id: 'h-sum', class: 'sr-only' }, 'Resumen'),
    h('div', { class: 'row', style: { alignItems: 'baseline' } },
      h('span', { style: { fontSize: '2.2rem', fontWeight: 700, color: `var(--${tone})` } }, pct(res.pct)),
      h('span', { class: 'spacer' }),
      isExam ? h('span', { class: `badge ${res.passed ? 'ok' : 'bad'}` }, icon(res.passed ? 'check' : 'x'), res.passed ? 'Aprobado' : 'No aprobado') : null,
      // the classification is shown only when it adds information to the pass badge (never «Aprobado» twice, OPQA B-12)
      isExam && res.classification === (res.passed ? 'Aprobado' : 'No aprobado') ? null : h('span', { class: 'badge' }, res.classification)),
    h('div', { style: { margin: '10px 0 16px' } }, bar(res.pct, tone === 'ok' ? 'ok' : tone === 'bad' ? 'warn' : tone, true, 'Porcentaje de aciertos')),
    h('div', { class: 'grid g4' },
      stat('Correctas', res.correct, 'ok'), stat('Incorrectas', res.incorrect, 'bad'), stat('Sin tiempo', res.timed_out, ''),
      stat('Tiempo total', dur(res.total_time_ms), '', `Media por pregunta: ${dur(r.avg_time_ms)}`)),
    isExam && a.chapter_id !== 'FINAL' ? h('div', { class: 'grid g2', style: { marginTop: '16px' } },
      h('div', null, h('div', { class: 'small muted' }, `Preguntas del capítulo (${res.current_correct}/${res.current_total})`),
        h('b', { style: { color: `var(--${scoreTone(res.current_pct, threshold)})` } }, pct(res.current_pct)), ' ',
        h('span', { class: 'xs muted' }, `mínimo ${threshold}%`)),
      res.previous_total ? h('div', null, h('div', { class: 'small muted' }, `Repaso de capítulos anteriores (${res.previous_correct}/${res.previous_total})`),
        h('b', null, pct(res.previous_pct))) : null) : null,
    isExam ? h('p', { class: 'small', style: { marginTop: '14px' } }, passText(res, threshold, a.chapter_id)) : null,
    h('div', { class: 'row no-print', style: { marginTop: '14px' } }, actions(r, isExam)));

  const compare = h('section', { class: 'card' }, h('h2', null, 'Comparación con intentos anteriores'),
    lineChart((r.history || []).map((x, i) => ({ label: `Intento ${i + 1} · ${date(x.date)}`, short: `#${i + 1}`, value: Number(x.pct), ok: isExam ? x.passed : undefined })),
      { threshold: isExam ? threshold : null, height: 150, label: 'Resultados de los intentos' }),
    h('p', { class: 'small muted' }, `Mejor resultado histórico: ${pct(r.best_pct)}`, improvement(r.history)));

  const topics = h('section', { class: 'card' }, h('h2', null, 'Dominio por temática'),
    meters((r.by_topic || []).map((t) => ({ label: t.label, value: t.pct, detail: `${t.correct}/${t.total} · ${t.articles.map(artLabel).join(', ')}` })), { threshold }));

  append(el, head, correctionNote(r.correction, isExam), summary, h('div', { class: 'grid g2', style: { marginTop: '16px' } }, topics, compare),
    recommendations(r.recommendations), review(r, id));
}

// shown when an administrator corrected this result after a confirmed question error (017)
function correctionNote(c, isExam) {
  if (!c) return null;
  const n = c.items.length;
  return h('section', { class: 'callout', style: { marginBottom: '16px' }, 'aria-labelledby': 'h-corr' },
    h('div', { class: 'row', style: { gap: '8px', marginBottom: '6px' } }, h('span', { class: 'badge info' }, icon('refresh'), 'Corregido'),
      h('h2', { id: 'h-corr', style: { fontSize: '1rem', margin: 0 } }, `Resultado corregido el ${date(c.corrected_at)}`)),
    h('p', { style: { margin: '0 0 6px' } }, `${n === 1 ? 'Una pregunta con un error confirmado se cuenta' : `${n} preguntas con un error confirmado se cuentan`} como correcta${n === 1 ? '' : 's'}. `,
      `Resultado original: ${pct(c.original.pct)} (${c.original.correct} de ${c.original.total}`,
      isExam ? `, ${c.original.passed ? 'aprobado' : 'no aprobado'})` : ')', '. La corrección nunca baja la nota.'),
    h('ul', { class: 'small', style: { margin: 0, paddingLeft: '18px' } }, c.items.map((x) =>
      h('li', null, `Pregunta ${x.position + 1} · ${date(x.created_at)}: ${x.reason}`))));
}

function stat(label, value, tone, sub) {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: `value ${tone}` }, value), sub ? h('div', { class: 'xs muted' }, sub) : null);
}

function passText(res, threshold, ch) {
  if (res.passed) return ch === 'FINAL' ? 'Has superado el simulacro final.' : 'Has superado las dos condiciones. El siguiente módulo queda desbloqueado de forma permanente.';
  if (ch === 'FINAL') return `Para aprobar el simulacro final necesitas al menos un ${threshold}% de aciertos sobre el total de las ${res.total} preguntas (no hay mínimo por capítulo); has obtenido un ${pct(res.pct)}. Repasa los puntos señalados abajo y vuelve a intentarlo: el nuevo examen tendrá preguntas distintas.`;
  const totalOk = Number(res.pct) >= threshold, chOk = res.current_total === 0 || Number(res.current_pct) >= threshold;
  if (totalOk && !chOk) return `Tu nota global alcanza el ${threshold}%, pero en las preguntas del propio capítulo te has quedado en ${pct(res.current_pct)}. Ambas condiciones son obligatorias.`;
  return `Necesitas al menos un ${threshold}% de aciertos global y en las preguntas del capítulo. Repasa los puntos señalados abajo y vuelve a intentarlo: el nuevo examen tendrá preguntas distintas.`;
}

function improvement(hist) {
  if (!hist || hist.length < 2) return '';
  const d = Number(hist[hist.length - 1].pct) - Number(hist[hist.length - 2].pct);
  return d === 0 ? ' · Igual que el intento anterior.' : ` · ${d > 0 ? '+' : ''}${pct(d)} respecto al intento anterior.`;
}

function actions(r, isExam) {
  const out = [];
  const a = r.attempt;
  if (isExam && r.result.passed && r.next_chapter) out.push(h('button', { class: 'btn primary', onclick: () => startExam(r.next_chapter.id) }, r.next_chapter.id === 'FINAL' ? 'Ir al Simulacro final' : 'Continuar al siguiente capítulo', icon('arrowR')));
  if (isExam && !r.result.passed) out.push(h('button', { class: 'btn primary', onclick: () => startExam(a.chapter_id) }, icon('refresh'), 'Reintentar examen'));
  if (isExam && a.chapter_id === 'FINAL' && r.result.passed) out.push(h('a', { class: 'btn primary', href: '#/resumen' }, 'Ver resumen de preparación'));
  out.push(h('a', { class: 'btn', href: '#/errores' }, 'Repasar mis errores'));
  out.push(h('a', { class: 'btn', href: '#/repaso' }, 'Practicar conceptos débiles'));
  if (a.chapter_id && a.chapter_id !== 'FINAL') out.push(h('a', { class: 'btn ghost', href: `#/temario` }, icon('book'), 'Volver a estudiar el capítulo'));
  return out;
}

function recommendations(rec) {
  if (!rec) return null;
  const pageLink = (p, to) => h('a', { href: `#/pdf/${p}` }, to && to !== p ? `Págs. ${p}–${to}` : `Pág. ${p}`);
  const section = (title, items, render2, empty) => h('div', null, h('h3', { style: { margin: '14px 0 6px' } }, title),
    items?.length ? h('div', { class: 'list' }, items.map(render2)) : h('p', { class: 'empty' }, empty));
  return h('section', { class: 'card', style: { marginTop: '16px' }, 'aria-labelledby': 'h-rec' },
    h('h2', { id: 'h-rec' }, 'Repaso recomendado'),
    section('Artículos que conviene repasar', rec.review_articles, (x) => h('div', { class: 'item' }, h('div', { class: 'ico warn' }, icon('book')),
        h('div', { class: 'body' }, h('div', { class: 'title small' }, `${artLabel(x.article)} · ${CHAPTER_LABEL[x.chapter_id]}`),
          h('div', { class: 'sub' }, `${x.errors} ${x.errors === 1 ? 'fallo' : 'fallos'} · ${x.topics}`)),
        h('div', { class: 'end small' }, pageLink(x.pdf_page, x.pdf_page_to))), '¡Sin fallos en este intento!'),
    section('Conceptos más débiles', rec.weakest_concepts, (x) => h('div', { class: 'item' },
        h('div', { class: 'body' }, h('div', { class: 'small' }, x.rule), h('div', { class: 'sub' }, `${artLabel(x.article)} · dominio ${pct(x.mastery, 0)}`)),
        h('div', { class: 'end small' }, pageLink(x.pdf_page))), 'No hay conceptos con dominio bajo.'),
    section('Errores recurrentes', rec.recurring_mistakes, (x) => h('div', { class: 'item' },
        h('div', { class: 'body' }, h('div', { class: 'small' }, x.rule), h('div', { class: 'sub' }, `${artLabel(x.article)} · ${x.fails} fallos`)),
        h('div', { class: 'end small' }, pageLink(x.pdf_page))), 'No se repiten errores en los mismos conceptos.'),
    section('Conceptos que estás mejorando', rec.improving, (x) => h('div', { class: 'item' },
        h('div', { class: 'ico ok' }, icon('trend')), h('div', { class: 'body' }, h('div', { class: 'small' }, x.rule), h('div', { class: 'sub' }, `${artLabel(x.article)} · dominio ${pct(x.mastery, 0)}`))),
        'Todavía no hay conceptos recuperados tras un fallo.'),
    h('p', { class: 'small muted', style: { marginTop: '12px' } }, `Conceptos todavía sin evaluar en el material desbloqueado: ${rec.not_evaluated}.`));
}

function review(r, attemptId) {
  const qs = r.questions || [];
  const list = h('div');
  const filters = [
    ['Todas las preguntas', () => true], ['Incorrectas', (q) => q.state === 'answered' && !q.is_correct],
    ['Correctas', (q) => q.is_correct], ['Sin tiempo', (q) => q.state === 'timed_out']];
  let active = 0, extra = { chapter: '', article: '', topic: '', difficulty: '' };
  const opts = (key, vals, label, fmt = (v) => v) => {
    const sel = h('select', { 'aria-label': label, style: { width: 'auto' }, onchange: () => { extra[key] = sel.value; draw(); } },
      h('option', { value: '' }, label), [...new Set(vals)].sort().map((v) => h('option', { value: v }, fmt(v))));
    return sel;
  };
  const bar2 = h('div', { class: 'filters', role: 'toolbar', 'aria-label': 'Filtrar preguntas' });
  const btns = filters.map(([label], i) => h('button', { class: `btn sm ${i === 0 ? 'primary' : ''}`, 'aria-pressed': i === 0 ? 'true' : 'false',
    onclick: () => { active = i; btns.forEach((b, j) => { b.className = `btn sm ${j === i ? 'primary' : ''}`; b.setAttribute('aria-pressed', j === i); }); draw(); } }, label));
  bar2.append(...btns,
    opts('chapter', qs.map((q) => q.chapter_id), 'Por capítulo', (v) => CHAPTER_LABEL[v]),
    opts('article', qs.map((q) => q.correction.article), 'Por artículo', artLabel),
    opts('topic', qs.map((q) => q.correction.topic_label), 'Por temática'),
    opts('difficulty', qs.map((q) => String(q.difficulty)), 'Por dificultad', (v) => `Nivel ${v}`));
  const count = h('p', { class: 'small muted', 'aria-live': 'polite' });

  function draw() {
    const shown = qs.filter(filters[active][1]).filter((q) => (!extra.chapter || q.chapter_id === extra.chapter)
      && (!extra.article || q.correction.article === extra.article) && (!extra.topic || q.correction.topic_label === extra.topic)
      && (!extra.difficulty || String(q.difficulty) === extra.difficulty));
    count.textContent = `${shown.length} de ${qs.length} preguntas`;
    clear(list).append(...shown.map((q) => item(q, attemptId)));
  }
  draw();
  return h('section', { class: 'card', style: { marginTop: '16px' }, 'aria-labelledby': 'h-rev' },
    h('h2', { id: 'h-rev' }, 'Corrección detallada'), bar2, count, list);
}

function item(q, attemptId) {
  const c = q.correction, pq = q.question;
  const status = q.corrected ? h('span', { class: 'badge ok' }, icon('check'), 'Correcta tras corrección')
    : q.state === 'timed_out' ? h('span', { class: 'badge warn' }, icon('clock'), 'Sin tiempo')
    : q.is_correct ? h('span', { class: 'badge ok' }, icon('check'), 'Correcta') : h('span', { class: 'badge bad' }, icon('x'), 'Incorrecta');
  const reportBtn = h('button', { class: 'btn ghost sm no-print', disabled: q.reported || null, onclick: async () => {
      const reason = await promptDialog({ title: 'Informar de un problema en la pregunta',
        body: 'Indica por qué crees que la pregunta es incorrecta o ambigua. Se revisará de forma independiente; las respuestas no cambian automáticamente.',
        placeholder: 'Describe el problema…' });
      if (!reason) return;
      try { await api.report(attemptId, q.question_id, reason); reportBtn.disabled = true; reportBtn.textContent = 'Informe enviado'; toast('Gracias. La pregunta queda en revisión.'); }
      catch (e) { toast(e.message); }
    } }, icon('flag'), q.reported ? 'Informe enviado' : 'Informar de un problema');
  return h('article', { class: 'review-q' },
    h('div', { class: 'qtop' }, h('b', null, `Pregunta ${q.position + 1}`), status,
      h('span', { class: 'badge' }, TYPE_LABEL[q.type]), h('span', { class: 'badge' }, KIND_LABEL[q.kind]),
      h('span', { class: 'badge' }, `Dificultad ${DIFF_LABEL[q.difficulty].toLowerCase()} (${q.difficulty})`),
      !q.is_current_chapter ? h('span', { class: 'badge info' }, `Repaso: ${CHAPTER_LABEL[q.chapter_id]}`) : null),
    q.corrected ? h('p', { class: 'callout small', style: { margin: '0 0 8px' } },
      `Anulada por un error confirmado (${date(q.corrected.at)}): ${q.corrected.reason.replace(/[.\s]+$/, '')}. `,
      `Tu respuesta original contaba como ${q.corrected.original_state === 'timed_out' ? 'sin tiempo' : 'incorrecta'}; ahora cuenta como correcta.`) : null,
    pq.scenario ? h('div', { class: 'scenario' }, pq.scenario) : null,
    h('p', { class: 'stem' }, pq.stem),
    annotatedOptions(pq, q.answer, c) || h('div', null,
      h('div', { class: 'ans-line' }, h('b', null, 'Tu respuesta: '), q.state === 'timed_out' ? 'Sin respuesta (tiempo agotado)' : describeMarked(pq, q.answer, c.correct),
        q.partial > 0 && !q.is_correct ? h('span', { class: 'xs muted' }, ` · ${pct(q.partial * 100, 0)} de acierto parcial (no puntúa)`) : null),
      h('div', { class: 'ans-line' }, h('b', null, 'Respuesta correcta: '), describeEl(pq, c.correct))),
    q.state === 'timed_out' && ['single', 'multi', 'truefalse'].includes(pq.type) ? h('p', { class: 'small muted' }, 'No respondiste a tiempo.') : null,
    h('div', { class: `fb ${q.is_correct ? 'ok' : 'bad'}` },
      h('p', { style: { margin: 0 } }, c.explanation),
      c.source_excerpt ? h('p', { class: 'excerpt' }, `«${c.source_excerpt}»`) : null,
      h('p', { class: 'small', style: { margin: '6px 0 0' } },
        `${artLabel(c.article)}${c.subsection ? ', apartado ' + c.subsection : ''} · ${c.topic_label} · `,
        pdfPageLinks(c.pdf_pages))),
    h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'xs muted' }, `Tiempo: ${dur(q.time_taken_ms)} de ${q.time_limit_s} s`), h('span', { class: 'spacer' }), reportBtn));
}
