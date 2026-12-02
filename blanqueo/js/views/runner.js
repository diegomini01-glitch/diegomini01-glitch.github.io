import { h, append, clear, icon, clock, toast, confirmDialog, promptDialog, uuid, CHAPTER_LABEL, TYPE_LABEL, KIND_LABEL, DIFF_LABEL, MODE_LABEL, artLabel, pdfPageLinks } from '../ui.js';
import { api, ApiError } from '../api.js';
import { navigate, onCleanup } from '../app.js';
import { answerInput, annotatedOptions, describeEl, describeMarked } from '../questions.js';
import { createViewer } from '../pdfviewer.js';
import { finalRule } from './chapters.js';

export async function render(el, { params }) {
  const id = params[0];
  let st = await api.attempt(id);
  if (['completed', 'passed', 'failed'].includes(st.status)) return navigate(`#/resultado/${id}`);
  if (st.status === 'abandoned') {
    append(clear(el), h('div', { class: 'callout warn' }, 'Este intento fue abandonado. ', h('a', { href: '#/examenes' }, 'Volver a exámenes')));
    return;
  }
  if (st.status === 'needs_review') {
    append(clear(el), h('div', { class: 'callout warn' }, 'Este intento está pendiente de revisión por una incoherencia detectada en la verificación automática. Tus respuestas están guardadas.'));
    return;
  }

  const isExam = st.mode === 'exam';
  // the FINAL's pass rule is stated on its ready screen, from the configured threshold (OPQA F-2)
  const finalCh = isExam && st.chapter_id === 'FINAL' ? (await api.dashboard().catch(() => null))?.chapters || [] : null;
  let timerHandle = null, draftTimer = null, viewer = null, pdfOpen = false, busy = false, pendingFeedback = null;
  const wrap = h('div', { class: 'exam-wrap' });
  const left = h('div', { class: 'exam' });
  const pdfHolder = h('div');
  wrap.append(left);
  append(clear(el), wrap);

  // compact copy of the question timer shown in the phone PDF overlay, so the remaining time stays visible (OPQA B-05)
  const overlayTimer = h('span', { class: 'timer', role: 'timer', 'aria-label': 'Tiempo restante de la pregunta' });
  const overlayClock = h('span', { class: 'row small', style: { gap: '8px' }, hidden: true }, h('span', { class: 'muted' }, 'Tiempo restante'), overlayTimer);
  const stopTimer = () => { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } overlayClock.hidden = true; };
  // a pending draft must never be sent after the answer was confirmed or the attempt finished (OPQA B-18)
  const cancelDraft = () => { clearTimeout(draftTimer); draftTimer = null; };
  const onVisible = () => { if (document.visibilityState === 'visible' && !busy && !pendingFeedback) refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  onCleanup(() => { stopTimer(); clearTimeout(draftTimer); document.removeEventListener('visibilitychange', onVisible); viewer?.destroy(); });

  async function refresh() {
    try { st = await api.attempt(id); draw(); } catch (e) { toast(e.message); }
  }

  // the toggle label and state follow the panel (OPQA B-04)
  function syncPdfButtons() {
    left.querySelectorAll('.pdf-toggle').forEach((b) => {
      b.replaceChildren(icon(pdfOpen ? 'x' : 'file'), pdfOpen ? 'Cerrar PDF' : 'Consultar PDF');
      b.setAttribute('aria-expanded', String(pdfOpen));
    });
  }

  function togglePdf(force) {
    const was = pdfOpen;
    pdfOpen = force ?? !pdfOpen;
    const wide = window.matchMedia('(min-width: 1100px)').matches;
    if (!pdfOpen) {
      viewer?.destroy(); viewer = null; pdfHolder.remove(); document.querySelector('.pdf-overlay')?.remove(); wrap.classList.remove('with-pdf');
      syncPdfButtons();
      if (was && !wide) left.querySelector('.pdf-toggle')?.focus({ preventScroll: true });
      return;
    }
    viewer = createViewer({ page: 1, compact: wide, onClose: () => togglePdf(false) });
    clear(pdfHolder).append(viewer.el);
    if (wide) { wrap.classList.add('with-pdf'); wrap.append(pdfHolder); }
    else {
      document.body.append(h('div', { class: 'pdf-overlay', role: 'dialog', 'aria-label': 'Documento PDF' },
        h('div', { class: 'pdf-overlay-head' }, h('b', { class: 'small' }, 'Documento PDF'), overlayClock),
        pdfHolder));
    }
    syncPdfButtons();
  }

  function header(positionOverride) {
    const done = st.answered + st.timed_out;
    const p = h('span'); p.style.width = `${(100 * done) / st.total}%`;
    return h('div', null,
      h('div', { class: 'qhead' },
        h('span', null, isExam ? `${CHAPTER_LABEL[st.chapter_id]} · Examen` : MODE_LABEL[st.mode]),
        h('span', null, `Pregunta ${positionOverride !== undefined ? positionOverride + 1 : Math.min(st.current_index + 1, st.total)} de ${st.total}`)),
      h('div', { class: 'progress-line', role: 'progressbar', 'aria-label': 'Progreso del examen', 'aria-valuemin': 0, 'aria-valuemax': st.total, 'aria-valuenow': done }, p));
  }

  function toolButtons(extra = []) {
    return h('div', { class: 'row', style: { marginTop: '14px' } },
      h('button', { class: 'btn pdf-toggle', 'aria-expanded': String(pdfOpen), onclick: () => togglePdf() }, icon(pdfOpen ? 'x' : 'file'), pdfOpen ? 'Cerrar PDF' : 'Consultar PDF'), ...extra);
  }

  function draw() {
    stopTimer(); cancelDraft();
    clear(left);
    if (['completed', 'passed', 'failed'].includes(st.status)) return navigate(`#/resultado/${id}`);
    if (st.finished) return drawFinish();
    const cur = st.current;
    if (cur.state === 'revealed') return drawQuestion(cur);
    drawReady(cur);
  }

  function drawReady(cur) {
    const pauseBtn = isExam ? h('button', { class: 'btn', onclick: async () => {
        try { await api.pause(id); toast('Examen guardado. Puedes continuar cuando quieras, desde cualquier dispositivo.'); navigate('#/'); }
        catch (e) { toast(e.message); refresh(); }
      } }, icon('pause'), 'Guardar y continuar más tarde')
      : h('a', { class: 'btn', href: '#/' }, 'Salir (se guarda la sesión)');
    left.append(h('div', { class: 'card' }, header(),
      h('div', { class: 'reveal' },
        h('p', { class: 'muted' }, st.timed ? 'Cuando muestres la pregunta empezará su temporizador.' : 'Sesión sin límite de tiempo.'),
        st.timed ? h('div', { class: 'big' }, clock(cur.time_limit_s * 1000)) : null,
        st.timed ? h('p', { class: 'small muted' }, 'Tiempo disponible para esta pregunta') : null,
        st.status === 'paused' ? h('p', { class: 'badge info' }, 'Examen en pausa') : null,
        h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '18px' } },
          h('button', { class: 'btn primary', id: 'reveal-btn', onclick: async (e) => {
              e.target.disabled = true;
              try { st = await api.reveal(id); draw(); } catch (err) { toast(err.message); e.target.disabled = false; refresh(); }
            } }, icon('play'), st.current_index === 0 && st.answered + st.timed_out === 0 ? 'Empezar' : 'Mostrar pregunta'))),
      toolButtons([pauseBtn]),
      finalCh ? h('p', { class: 'small final-rule', style: { marginTop: '10px' } },
        finalRule(finalCh, { exam_questions: st.total })) : null,
      isExam ? h('p', { class: 'xs muted', style: { marginTop: '10px' } },
        'No verás si aciertas hasta terminar el examen. Una vez confirmada, una respuesta no se puede cambiar.') : null));
    left.querySelector('#reveal-btn')?.focus();
  }

  function drawQuestion(cur) {
    const q = cur.question;
    const reqKey = `aml-req-${id}-${cur.position}`;
    let reqId = sessionStorage.getItem(reqKey) || uuid();
    try { sessionStorage.setItem(reqKey, reqId); } catch { /* private mode */ }

    const confirmBtn = h('button', { class: 'btn primary block', disabled: true }, 'Confirmar respuesta');
    let confirming = false;
    const input = answerInput(q, cur.draft, (ans) => {
      confirmBtn.disabled = !input.complete();
      cancelDraft();
      if (confirming || expired) return;
      draftTimer = setTimeout(() => { draftTimer = null; if (ans && !confirming) api.draft(id, cur.position, ans).catch(() => {}); }, 900);
    });
    confirmBtn.disabled = !input.complete();

    // ---- timer: server remaining time + monotonic clock (immune to local clock changes)
    const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': 'Tiempo restante' });
    const tb = h('span'); const timeBar = h('div', { class: 'timebar', 'aria-hidden': 'true' }, tb);
    const sr = h('span', { class: 'sr-only', 'aria-live': 'assertive' });
    const limitMs = cur.time_limit_s * 1000;
    const t0 = performance.now(); const rem0 = cur.remaining_ms;
    let warned = false, crit = false, expired = false;
    const tick = () => {
      if (!st.timed) return;
      const rem = Math.max(0, rem0 - (performance.now() - t0));
      timerEl.replaceChildren(icon('clock'), clock(rem));
      overlayTimer.replaceChildren(icon('clock'), clock(rem)); overlayClock.hidden = false;
      tb.style.width = `${(100 * rem) / limitMs}%`;
      const w = rem <= limitMs * 0.25, c = rem <= 5000;
      for (const t of [timerEl, overlayTimer]) { t.classList.toggle('warn', w && !c); t.classList.toggle('crit', c); }
      timeBar.classList.toggle('warn', w && !c); timeBar.classList.toggle('crit', c);
      if (w && !warned) { warned = true; sr.textContent = `Queda un cuarto del tiempo: ${clock(rem)}`; }
      if (c && !crit) { crit = true; sr.textContent = 'Quedan 5 segundos'; }
      if (rem <= 0 && !expired) {
        expired = true; stopTimer(); cancelDraft(); overlayClock.hidden = false;   // keep showing 00:00 over the PDF
        confirmBtn.disabled = true; confirmBtn.textContent = 'Tiempo agotado';
        left.querySelectorAll('input, select, .order button').forEach((x) => { x.disabled = true; });
        sr.textContent = 'Tiempo agotado';
        setTimeout(async () => { if (!busy) { await refresh(); toast('Tiempo agotado: la pregunta cuenta como no respondida.'); } }, 2300);
      }
    };
    if (st.timed) { tick(); timerHandle = setInterval(tick, 250); }

    confirmBtn.addEventListener('click', async () => {
      const ans = input.get();
      if (!ans || busy) return;
      busy = true; confirming = true; cancelDraft(); confirmBtn.disabled = true; confirmBtn.textContent = 'Enviando…';
      try {
        const r = await api.submit(id, cur.position, ans, reqId);
        sessionStorage.removeItem(reqKey);
        stopTimer();
        st = r;
        if (r.result_state === 'timed_out') toast('El tiempo había terminado: la pregunta cuenta como no respondida.');
        if (r.feedback) { pendingFeedback = r.feedback; return drawFeedback(q, ans, r.feedback, cur); }
        draw();
      } catch (e) {
        if (e instanceof ApiError && ['AML_ALREADY_ANSWERED', 'AML_CLOSED', 'AML_NOT_REVEALED'].includes(e.code)) { toast(e.message); await refresh(); }
        else { confirming = false; toast(e.message + ' Pulsa de nuevo para reintentar: no se duplicará.'); confirmBtn.disabled = false; confirmBtn.textContent = 'Confirmar respuesta'; }
      } finally { busy = false; }
    });

    left.append(h('div', { class: 'card' },
      header(),
      st.timed ? h('div', null, h('div', { class: 'qhead' }, h('span', null, `${TYPE_LABEL[q.type]} · ${KIND_LABEL[q.kind]} · Dificultad ${DIFF_LABEL[q.difficulty].toLowerCase()}`), timerEl), timeBar, sr)
               : h('div', { class: 'qhead' }, h('span', null, `${TYPE_LABEL[q.type]} · ${KIND_LABEL[q.kind]} · Dificultad ${DIFF_LABEL[q.difficulty].toLowerCase()}`)),
      h('div', { style: { marginTop: '14px' } },
        q.scenario ? h('div', { class: 'scenario' }, q.scenario) : null,
        h('p', { class: 'stem', id: 'stem' }, q.stem),
        input.el,
        confirmBtn),
      toolButtons(isExam ? [h('span', { class: 'xs muted' }, 'El temporizador sigue corriendo mientras consultas el PDF. Podrás guardar y continuar más tarde en cuanto respondas esta pregunta.')] : [])));
    left.querySelector('.opts input, .match select, .order button')?.focus({ preventScroll: true });
  }

  function drawFeedback(q, ans, fb, cur) {
    const ok = fb.is_correct;
    const next = h('button', { class: 'btn primary', onclick: () => { pendingFeedback = null; draw(); } },
      st.finished ? 'Ver resumen de la sesión' : 'Siguiente pregunta', icon('arrowR'));
    clear(left).append(h('div', { class: 'card' }, header(cur.position),
      q.scenario ? h('div', { class: 'scenario' }, q.scenario) : null,
      h('p', { class: 'stem' }, q.stem),
      annotatedOptions(q, ans, fb) || h('div', null,
        h('div', { class: 'ans-line' }, h('b', null, 'Tu respuesta: '), describeMarked(q, ans, fb.correct)),
        h('p', { class: 'ans-line' }, h('b', null, 'Respuesta correcta: '), describeEl(q, fb.correct))),
      h('div', { class: `fb ${ok ? 'ok' : 'bad'}`, role: 'status' },
        h('h3', null, icon(ok ? 'checkCircle' : 'xCircle'), ok ? 'Correcta' : fb.partial > 0 ? 'Incorrecta (parcialmente acertada)' : 'Incorrecta'),
        h('p', null, fb.explanation),
        fb.source_excerpt ? h('p', { class: 'excerpt' }, `«${fb.source_excerpt}»`) : null,
        h('p', { class: 'small' }, `${artLabel(fb.article)}${fb.subsection ? ' · apartado ' + fb.subsection : ''} · `,
          pdfPageLinks(fb.pdf_pages))),
      h('div', { class: 'row', style: { marginTop: '14px' } }, next,
        h('button', { class: 'btn ghost sm', onclick: async () => {
            const reason = await promptDialog({ title: 'Informar de un problema', body: 'Explica qué te parece incorrecto o ambiguo. Se revisará; la respuesta no cambia automáticamente.', placeholder: 'Describe el problema…' });
            if (reason) { try { await api.report(id, cur.question_id || '', reason); toast('Gracias. La pregunta queda en revisión.'); } catch (e) { toast(e.message); } }
          } }, icon('flag'), 'Informar de un problema'))));
    next.focus();
  }

  async function drawFinish() {
    left.append(h('div', { class: 'card' }, header(), h('div', { class: 'reveal' },
      h('h2', null, isExam ? 'Has completado todas las preguntas' : 'Sesión completada'),
      h('p', { class: 'muted' }, 'Calculando y verificando el resultado…'), h('div', { class: 'spinner', style: { margin: '10px auto' } }))));
    try {
      await api.finish(id);
      navigate(`#/resultado/${id}`);
    } catch (e) {
      clear(left).append(h('div', { class: 'callout warn' }, h('p', null, e.message),
        h('button', { class: 'btn sm', onclick: () => draw() }, icon('refresh'), 'Reintentar')));
    }
  }

  draw();
}
