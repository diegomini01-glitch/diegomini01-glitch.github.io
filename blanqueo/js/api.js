import { resolveConfig } from './config.js';

const MESSAGES = {
  AML_AUTH: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
  AML_NOT_ALLOWED: 'Esta cuenta no tiene acceso a la plataforma.',
  AML_LOCKED: 'Este examen todavía está bloqueado. Aprueba antes el capítulo anterior.',
  AML_NOT_FOUND: 'No se ha encontrado el elemento solicitado.',
  AML_CLOSED: 'Este intento ya está cerrado.',
  AML_ALREADY_ANSWERED: 'Esta pregunta ya se respondió (quizá desde otra pestaña o dispositivo). Actualizamos el examen.',
  AML_NOT_REVEALED: 'La pregunta todavía no se ha mostrado.',
  AML_BAD_ANSWER: 'La respuesta no es válida. Revisa tu selección.',
  AML_QUESTION_ACTIVE: 'El tiempo de la pregunta actual no se puede pausar. Respóndela y podrás guardar el examen antes de la siguiente.',
  AML_NOT_COMPLETE: 'Todavía quedan preguntas por responder.',
  AML_NOT_FINISHED: 'Las correcciones se publican cuando el examen ha terminado.',
  AML_FORBIDDEN: 'No tienes acceso a esta sección.',
  AML_BAD_REQUEST: 'Solicitud no válida.',
  AML_NO_MISTAKES: 'Todavía no tienes errores que repasar: aún no has fallado ninguna pregunta. Prueba el Repaso inteligente o haz un examen.',
  AML_NO_QUESTIONS: 'No hay preguntas disponibles con esos criterios. Prueba a ampliar los filtros o elige otros capítulos.',
  AML_INTERNAL: 'Se ha producido un error interno. Inténtalo de nuevo.',
};

export class ApiError extends Error {
  constructor(code, message, raw) { super(message); this.code = code; this.raw = raw; }
}

let client = null;
export function configured() { const c = resolveConfig(); return Boolean(c.url && c.key); }
export function sb() {
  if (client) return client;
  const c = resolveConfig();
  if (!window.supabase?.createClient) throw new ApiError('LIB', 'No se pudo cargar la librería de conexión.');
  client = window.supabase.createClient(c.url, c.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'aml-auth' },
  });
  return client;
}

export async function rpc(fn, args = {}, { retries = 2 } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await sb().rpc(fn, args);
    } catch (e) {
      if (attempt < retries) { await new Promise((r) => setTimeout(r, 600 * (attempt + 1))); continue; }
      throw new ApiError('NETWORK', 'Sin conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.', e);
    }
    if (!res.error) {
      const d = res.data;
      if (d && typeof d === 'object' && d.error) {
        const msg = d.error === 'no_valid_exam'
          ? 'No ha sido posible generar un examen válido ahora mismo. El problema ha quedado registrado; inténtalo de nuevo más tarde.'
          : d.error === 'needs_review'
            ? 'La verificación automática del examen ha detectado una incoherencia. El resultado queda pendiente de revisión y no se ha perdido nada.'
            : 'Error inesperado.';
        throw new ApiError(d.error, msg, d);
      }
      return d;
    }
    const raw = res.error;
    const code = (raw.message || '').match(/AML_[A-Z_]+/)?.[0];
    // transport-level failures are retried; business errors never are
    const transient = !code && (raw.code === '' || /fetch|network|timeout|503|502/i.test(raw.message || '') || raw.status >= 500);
    if (transient && attempt < retries) { await new Promise((r) => setTimeout(r, 600 * (attempt + 1))); continue; }
    if (code === 'AML_AUTH' || raw.code === 'PGRST301' || /JWT/i.test(raw.message || '')) {
      throw new ApiError('AML_AUTH', MESSAGES.AML_AUTH, raw);
    }
    throw new ApiError(code || 'UNKNOWN', MESSAGES[code] || 'Ha ocurrido un error. Inténtalo de nuevo.', raw);
  }
}

export const api = {
  dashboard: () => rpc('aml_dashboard'),
  catalog: () => rpc('aml_catalog'),
  history: (limit = 100) => rpc('aml_results_history', { p_limit: limit }),
  startExam: (chapter, restart = false) => rpc('aml_start_exam', { p_chapter: chapter, p_restart: restart }, { retries: 0 }),
  startPractice: (mode, filters = {}, n = null, timed = false, feedback = true) =>
    rpc('aml_start_practice', { p_mode: mode, p_filters: filters, p_n: n, p_timed: timed, p_feedback: feedback }, { retries: 0 }),
  // counts only (questions / largest possible session) for a practice mode and filters (019)
  practiceAvailability: (mode, filters = {}) => rpc('aml_practice_availability', { p_mode: mode, p_filters: filters }),
  attempt: (id) => rpc('aml_get_attempt', { p_attempt: id }),
  reveal: (id) => rpc('aml_reveal_question', { p_attempt: id }),
  draft: (id, pos, draft) => rpc('aml_save_draft', { p_attempt: id, p_position: pos, p_draft: draft }, { retries: 0 }),
  // safe to retry: the server deduplicates by request id and never extends a deadline
  submit: (id, pos, answer, requestId) => rpc('aml_submit_answer', { p_attempt: id, p_position: pos, p_answer: answer, p_request_id: requestId }, { retries: 3 }),
  pause: (id) => rpc('aml_pause', { p_attempt: id }),
  finish: (id) => rpc('aml_finish', { p_attempt: id }, { retries: 3 }),
  abandon: (id) => rpc('aml_abandon', { p_attempt: id }),
  result: (id) => rpc('aml_attempt_result', { p_attempt: id }),
  report: (id, qid, reason) => rpc('aml_report_question', { p_attempt: id, p_question_id: qid, p_reason: reason }),
  summary: () => rpc('aml_study_summary'),
  isAdmin: () => rpc('aml_is_admin'),
  whoami: () => rpc('aml_whoami'),
  admin: {
    overview: () => rpc('aml_admin_overview'),
    import: (payload) => rpc('aml_admin_import', { p_payload: payload }, { retries: 0 }),
    setActive: (qid, active, reason) => rpc('aml_admin_set_question_active', { p_question_id: qid, p_active: active, p_reason: reason }),
    updateReport: (id, status, note) => rpc('aml_admin_update_report', { p_report: id, p_status: status, p_note: note }),
    setConfig: (key, value) => rpc('aml_admin_set_config', { p_key: key, p_value: value }),
    setThresholds: (ch, total, chap) => rpc('aml_admin_set_chapter_thresholds', { p_chapter: ch, p_total: total, p_chapter_pct: chap }),
    setStudent: (email, factor, isTest) => rpc('aml_admin_set_student', { p_email: email, p_time_factor: factor, p_is_test: isTest }),
    credit: (attempt, qid, reason) => rpc('aml_admin_credit_question', { p_attempt: attempt, p_question_id: qid, p_reason: reason }),
    // audited correction of results after a confirmed question error (017); idempotent on the server
    correctionCandidates: () => rpc('aml_admin_correction_candidates'),
    affectedAttempts: (qid, reportId = null, email = null) =>
      rpc('aml_admin_affected_attempts', { p_question_id: qid, p_report_id: reportId, p_email: email }),
    correctResult: (attempt, qid, reason, reportId = null) =>
      rpc('aml_admin_correct_result', { p_attempt: attempt, p_question_id: qid, p_reason: reason, p_report_id: reportId }, { retries: 2 }),
    correctionHistory: (attempt = null, qid = null) => rpc('aml_admin_correction_history', { p_attempt: attempt, p_question_id: qid }),
    exportQa: () => rpc('aml_admin_export_qa'),
    allowed: () => rpc('aml_admin_allowed'),
    allow: (email, role, allow = true) => rpc('aml_admin_allow_email', { p_email: email, p_role: role, p_allow: allow }),
  },
};
