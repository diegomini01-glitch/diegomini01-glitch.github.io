import { h, icon, pct, passTotalPct, CHAPTER_LABEL, confirmDialog, toast } from '../ui.js';
import { api } from '../api.js';
import { navigate } from '../app.js';

const STATUS = {
  'Bloqueado': { tone: '', icon: 'lock' },
  'Disponible': { tone: 'cur', icon: 'play' },
  'En progreso': { tone: 'warn', icon: 'clock' },
  'Pendiente de repaso': { tone: 'warn', icon: 'refresh' },
  'Aprobado': { tone: 'ok', icon: 'check' },
};

export async function startExam(chapterId, { restart = false } = {}) {
  try {
    const r = await api.startExam(chapterId, restart);
    if (r.other_open) {
      const go = await confirmDialog({ title: 'Tienes otro examen en curso',
        body: `Hay un examen sin terminar de ${CHAPTER_LABEL[r.attempt.chapter_id]}. Puedes continuarlo o abandonarlo para empezar este. Si lo abandonas, las preguntas ya vistas quedarán registradas y no podrás recuperarlo.`,
        ok: 'Abandonarlo y empezar este', cancel: 'Continuar el otro', danger: true });
      if (!go) return navigate(`#/examen/${r.attempt.id}`);
      return startExam(chapterId, { restart: true });
    }
    navigate(`#/examen/${r.id}`);
  } catch (e) { toast(e.message); }
}

export async function restartExam(chapterId) {
  const ok = await confirmDialog({ title: '¿Reiniciar el examen?',
    body: 'El intento actual se registrará como abandonado: las preguntas que ya has visto cuentan en tu historial y la pregunta abierta contará como no respondida. Se generará un examen nuevo distinto.',
    ok: 'Reiniciar examen', danger: true });
  if (ok) startExam(chapterId, { restart: true });
}

export function chapterList(chapters, { compact = false, exams = false } = {}) {
  return h('div', { class: 'list' }, chapters.map((c) => {
    const st = STATUS[c.status] || STATUS.Disponible;
    const isFinal = c.id === 'FINAL';
    const actions = [];
    if (c.unlocked) {
      if (c.open_attempt) {
        actions.push(h('a', { class: 'btn primary sm', href: `#/examen/${c.open_attempt}` }, icon('play'), 'Continuar examen'));
        if (exams) actions.push(h('button', { class: 'btn sm', onclick: () => restartExam(c.id) }, 'Reiniciar'));
      } else {
        actions.push(h('button', { class: `btn sm ${c.passed_at ? '' : 'primary'}`, onclick: () => startExam(c.id) },
          c.passed_at ? 'Repetir examen' : c.attempts ? 'Reintentar examen' : 'Empezar examen'));
      }
      if (!compact && !isFinal) actions.push(h('a', { class: 'btn sm ghost', href: `#/pdf/${c.pdf_page_start}` }, icon('file'), 'Estudiar'));
      if (!compact && c.passed_at && !isFinal) actions.push(h('a', { class: 'btn sm ghost', href: `#/practica?c=${c.id}` }, 'Practicar'));
    } else if (!isFinal) {
      actions.push(h('a', { class: 'btn sm ghost', href: `#/pdf/${c.pdf_page_start}` }, icon('file'), 'Leer en el PDF'));
    }
    const lockedWhy = !c.unlocked ? (isFinal ? 'Se desbloquea al aprobar los ocho capítulos y las disposiciones complementarias.'
      : `Aprueba el examen de ${c.prerequisite ? CHAPTER_LABEL[c.prerequisite.id] : 'el módulo anterior'} para desbloquear este examen. El contenido del PDF está siempre disponible.`) : null;
    return h('div', { class: 'item' },
      h('div', { class: `ico ${st.tone}` }, icon(st.icon)),
      h('div', { class: 'body' },
        h('div', { class: 'title' }, `${CHAPTER_LABEL[c.id]} · ${c.title}`),
        h('div', { class: 'sub' }, h('span', { class: `badge ${st.tone === 'cur' ? 'info' : st.tone}` }, c.status),
          ' ', c.article_range),
        h('div', { class: 'meta' },
          h('span', null, `Examen: ${c.exam_questions} preguntas`),
          c.attempts ? h('span', null, `Intentos: ${c.attempts}`) : null,
          c.best_pct !== null && c.best_pct !== undefined ? h('span', null, `Mejor: ${pct(c.best_pct)}`) : null,
          c.last_pct !== null && c.last_pct !== undefined ? h('span', null, `Último: ${pct(c.last_pct)}`) : null,
          !isFinal && c.concepts_evaluated ? h('span', null, `Dominio: ${pct(c.mastery, 0)} (${c.concepts_evaluated}/${c.concepts_total} conceptos)`) : null,
          c.due ? h('span', null, `${c.due} ${c.due === 1 ? 'concepto pendiente' : 'conceptos pendientes'} de repaso`) : null),
        isFinal ? h('div', { class: 'xs muted final-rule', style: { marginTop: '4px' } }, finalRule(chapters, c)) : null,
        lockedWhy ? h('div', { class: 'xs muted', style: { marginTop: '4px' } }, lockedWhy) : null),
      h('div', { class: 'actions' }, actions));
  }));
}

// pass rule of the FINAL, from the configured threshold (OPQA F-2)
export function finalRule(chapters, c) {
  const n = c?.exam_questions;
  return `Para aprobar el simulacro necesitas al menos un ${passTotalPct(chapters, 'FINAL')} % de aciertos sobre ${n ? `las ${n} preguntas` : 'el total de preguntas'}; no hay mínimo por capítulo.`;
}
