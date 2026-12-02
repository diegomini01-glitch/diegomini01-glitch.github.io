import { h, append, clear, icon, toast, date, pct, confirmDialog, promptDialog, CHAPTER_LABEL, MODE_LABEL, TYPE_LABEL, KIND_LABEL } from '../ui.js';
import { api, ApiError } from '../api.js';

// ---------------------------------------------------------------- input validation (OPQA B-08, B-09, B-10)
const THRESHOLD_HELP = 'Escribe dos números enteros entre 1 y 100 separados por una barra (global/capítulo), por ejemplo 80/80.';
const FACTOR_HELP = 'El factor de tiempo debe ser un número entre 1,00 y 3,00 (por ejemplo 1,25 o 1.5).';

// «80/80», «85 / 90» -> { total, chapter }; anything else (text, decimals, out of range) -> null
export function parseThresholds(text) {
  const m = /^\s*(\d{1,3})\s*\/\s*(\d{1,3})\s*$/.exec(text || '');
  if (!m) return null;
  const total = Number(m[1]), chapter = Number(m[2]);
  return total >= 1 && total <= 100 && chapter >= 1 && chapter <= 100 ? { total, chapter } : null;
}
// «1,25», «1.5», «2» -> number in [1, 3] with at most two decimals; anything else -> null
export function parseTimeFactor(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!/^\d(\.\d{1,2})?$/.test(t)) return null;
  const v = Number(t);
  return v >= 1 && v <= 3 ? v : null;
}
const factorLabel = (v) => Number(v).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isRangeError = (e) => e instanceof ApiError && ['CHECK_VIOLATION', 'AML_BAD_REQUEST'].includes(e.code);

// ---------------------------------------------------------------- coverage table formatting (OPQA B-20)
const STATUS_LABEL = { APPROVED: 'aprobadas', PENDING: 'pendientes', REQUIRES_REVISION: 'en revisión', REJECTED: 'rechazadas' };
const STATUS_ORDER = ['APPROVED', 'PENDING', 'REQUIRES_REVISION', 'REJECTED'];
function listCounts(obj, order, label) {
  const keys = Object.keys(obj || {});
  if (!keys.length) return '—';
  keys.sort((a, b) => (order ? (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) : 0) || String(a).localeCompare(String(b), 'es', { numeric: true }));
  return h('ul', { class: 'plain xs' }, keys.map((k) => h('li', null, `${label(k)}: ${obj[k]}`)));
}
const statusCell = (o) => listCounts(o, STATUS_ORDER, (k) => STATUS_LABEL[k] || k);
const difficultyCell = (o) => listCounts(o, null, (k) => `Nivel ${k}`);
const kindCell = (o) => listCounts(o, ['theory', 'practice'], (k) => KIND_LABEL[k] || k);
const typeCell = (o) => listCounts(o, Object.keys(TYPE_LABEL), (k) => TYPE_LABEL[k] || k);

export async function render(el, { state }) {
  if (!state.isAdmin) { append(clear(el), h('p', null, 'Acceso restringido.')); return; }
  const [o, allowed, candidates, corrHistory] = await Promise.all([api.admin.overview(), api.admin.allowed(),
    api.admin.correctionCandidates(), api.admin.correctionHistory()]);
  const rerender = () => render(el, { state });

  const newEmail = h('input', { type: 'email', placeholder: 'correo@gmail.com', 'aria-label': 'Correo a autorizar' });
  const newRole = h('select', { 'aria-label': 'Rol', style: { width: 'auto' } }, h('option', { value: 'student' }, 'Estudiante'), h('option', { value: 'admin' }, 'Administrador'));
  const access = h('section', { class: 'card stack', style: { marginTop: '16px' } }, h('h2', null, 'Cuentas autorizadas'),
    h('p', { class: 'small muted' }, 'Solo estas direcciones (Google o correo verificado) pueden usar la plataforma. Cualquier otra cuenta verá «Sin acceso».'),
    h('div', { class: 'list' }, allowed.map((a) => h('div', { class: 'item' },
      h('div', { class: 'body' }, h('div', { class: 'small' }, a.email), h('div', { class: 'sub' }, a.role === 'admin' ? 'Administrador' : 'Estudiante')),
      h('button', { class: 'btn sm ghost', onclick: async () => {
        if (!(await confirmDialog({ title: 'Retirar acceso', body: `${a.email} dejará de poder usar la plataforma. Sus datos se conservan.`, ok: 'Retirar', danger: true }))) return;
        try { await api.admin.allow(a.email, a.role, false); rerender(); } catch (e) { toast(e.message); } } }, 'Retirar')))),
    h('div', { class: 'row' }, newEmail, newRole, h('button', { class: 'btn sm primary', onclick: async () => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail.value.trim())) return toast('Introduce un correo válido');
      try { await api.admin.allow(newEmail.value.trim(), newRole.value, true); rerender(); } catch (e) { toast(e.message); } } }, 'Autorizar')));

  const file = h('input', { type: 'file', accept: 'application/json', 'aria-label': 'Archivo de importación' });
  const importBtn = h('button', { class: 'btn primary sm', onclick: async () => {
      const f = file.files?.[0]; if (!f) return toast('Selecciona el archivo JSON generado con build_import.py');
      let payload;
      try { payload = JSON.parse(await f.text()); } catch { return toast('El archivo no es un JSON válido. Usa el archivo generado con build_import.py.'); }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Array.isArray(payload.questions)) {
        return toast('El archivo no tiene el formato de importación esperado (falta la lista «questions»). Usa el archivo generado con build_import.py.');
      }
      importBtn.disabled = true;
      try {
        // import in chunks so large banks stay under request limits
        const qs = payload.questions;
        let res = await api.admin.import({ topics: payload.topics, concepts: payload.concepts, questions: [], validation_records: [] });
        const totals = { questions_written: 0, unchanged: 0, conflicts: [] };
        for (let i = 0; i < qs.length; i += 150) {
          res = await api.admin.import({ questions: qs.slice(i, i + 150) });
          totals.questions_written += res.questions_written; totals.unchanged += res.unchanged; totals.conflicts.push(...res.conflicts);
        }
        const recs = payload.validation_records || [];
        let nrec = 0;
        for (let i = 0; i < recs.length; i += 300) nrec += (await api.admin.import({ validation_records: recs.slice(i, i + 300) })).validation_records;
        toast(`Importación: ${totals.questions_written} escritas, ${totals.unchanged} sin cambios, ${nrec} registros QA, ${totals.conflicts.length} conflictos`);
        if (totals.conflicts.length) console.warn('Conflictos', totals.conflicts);
        rerender();
      } catch (e) { toast(e instanceof ApiError ? e.message : 'No se ha podido completar la importación. Revisa el archivo e inténtalo de nuevo.'); }
      finally { importBtn.disabled = false; }
    } }, 'Importar');

  const download = async () => {
    try {
      const data = await api.admin.exportQa();
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `qa-export-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a); a.click(); a.remove();
    } catch (e) { toast(e.message); }
  };

  const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Administración'), h('p', null, 'Banco de preguntas, validación, incidencias y configuración.')),
    h('button', { class: 'btn sm', onclick: download }, 'Exportar informe QA'));

  const coverage = h('section', { class: 'card', style: { marginTop: '16px' }, 'aria-labelledby': 'h-cov' }, h('h2', { id: 'h-cov' }, 'Cobertura del banco'),
    h('div', { class: 'scroll-x' }, h('table', { class: 'simple' },
      h('thead', null, h('tr', null, ['Módulo', 'Disponibles', 'Estados (versión actual)', 'Desactivadas', 'Dificultad', 'Teoría/Práctica', 'Tipos', 'Conceptos cubiertos'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, (o.coverage || []).map((c) => h('tr', null, h('td', null, CHAPTER_LABEL[c.chapter_id]), h('td', null, c.servable),
        h('td', { class: 'small' }, statusCell(c.by_status)), h('td', null, c.disabled),
        h('td', { class: 'small' }, difficultyCell(c.by_difficulty)), h('td', { class: 'small' }, kindCell(c.by_kind)),
        h('td', { class: 'small' }, typeCell(c.by_type)),
        h('td', null, `${c.concepts_covered}/${c.concepts}`)))))));

  const reports = h('section', { class: 'card', style: { marginTop: '16px' } }, h('h2', null, `Informes de estudiantes (${o.reports.length})`),
    o.reports.length ? h('div', { class: 'list' }, o.reports.map((r) => h('div', { class: 'item' },
      h('div', { class: 'body' }, h('div', { class: 'title small' }, `${r.question_id} v${r.version} · ${date(r.created_at)}`),
        h('div', { class: 'small' }, r.stem), h('div', { class: 'sub' }, `Motivo: ${r.reason}`)),
      h('div', { class: 'actions row' },
        h('button', { class: 'btn sm', onclick: async () => { try { await api.admin.updateReport(r.id, 'in_review', null); rerender(); } catch (e) { toast(e.message); } } }, 'En revisión'),
        h('button', { class: 'btn sm danger', onclick: async () => {
          // B-21: the question stays disabled until a corrected, re-validated version is imported (enforced by the server, 020)
          const ok = await confirmDialog({ title: 'Confirmar error',
            body: 'La pregunta se desactivará y no se podrá reactivar hasta importar una versión corregida y revalidada. Después podrás corregir los resultados afectados.',
            ok: 'Confirmar error', danger: true });
          if (ok) { try { await api.admin.updateReport(r.id, 'confirmed_error', 'Confirmado por administración'); rerender(); } catch (e) { toast(e.message); } } } }, 'Error confirmado'),
        h('button', { class: 'btn sm ghost', onclick: async () => { try { await api.admin.updateReport(r.id, 'dismissed', null); rerender(); } catch (e) { toast(e.message); } } }, 'Descartar')))))
      : h('p', { class: 'empty' }, 'No hay informes abiertos.'));

  const qid = h('input', { type: 'text', placeholder: 'Q-CH2-0001', 'aria-label': 'Identificador de la pregunta' });
  const questionTools = h('section', { class: 'card stack' }, h('h2', null, 'Desactivar o reactivar una pregunta'),
    h('p', { class: 'small muted' }, 'Una pregunta con un error confirmado solo puede reactivarse después de importar una versión corregida y revalidada.'),
    h('div', { class: 'stack' }, qid, h('div', { class: 'row' },
      h('button', { class: 'btn sm danger', onclick: async () => {
        if (!qid.value.trim()) return toast('Indica el identificador de la pregunta.');
        const reason = await promptDialog({ title: 'Motivo de la desactivación', placeholder: 'Motivo…' });
        if (reason === null) return;
        if (reason.length < 3) return toast('Indica el motivo de la desactivación.');
        try { await api.admin.setActive(qid.value.trim(), false, reason); toast('Desactivada'); rerender(); } catch (e) { toast(e.message); } } }, 'Desactivar'),
      h('button', { class: 'btn sm', onclick: async () => {
        if (!qid.value.trim()) return toast('Indica el identificador de la pregunta.');
        try { await api.admin.setActive(qid.value.trim(), true, null); toast('Reactivada'); rerender(); } catch (e) { toast(e.message); } } }, 'Reactivar'))),
    h('h2', { style: { marginTop: '10px' } }, 'Importar preguntas validadas'),
    h('p', { class: 'small muted' }, 'Archivo generado con project/aml/tools/build_import.py desde el repositorio privado. Las versiones existentes no se sobrescriben.'),
    h('div', { class: 'row' }, file, importBtn));

  const settings = h('section', { class: 'card stack' }, h('h2', null, 'Estudiantes y adaptaciones de tiempo'),
    h('p', { class: 'small muted' }, 'El factor multiplica el tiempo de cada pregunta: 1,00 = sin adaptación, 3,00 = el triple (máximo). Se aplica a exámenes nuevos.'),
    h('div', { class: 'list' }, (o.students || []).map((s) => h('div', { class: 'item' }, h('div', { class: 'body' }, h('div', { class: 'small' }, s.email),
      h('div', { class: 'sub' }, `Factor de tiempo ×${factorLabel(s.time_factor)}${s.is_test_user ? ' · cuenta de pruebas' : ''}`)),
      h('button', { class: 'btn sm', onclick: async () => {
        const v = await promptDialog({ title: `Factor de tiempo para ${s.email}`,
          body: 'Número entre 1,00 (sin adaptación) y 3,00 (el triple de tiempo), con coma o punto decimal, por ejemplo 1,25. Se aplica a exámenes nuevos.',
          placeholder: factorLabel(s.time_factor), ok: 'Guardar' });
        if (v === null || v === '') return;
        const f = parseTimeFactor(v);
        if (f === null) return toast(FACTOR_HELP);
        try { await api.admin.setStudent(s.email, f, s.is_test_user); toast(`Factor de tiempo: ×${factorLabel(f)}`); rerender(); }
        catch (e) { toast(isRangeError(e) ? FACTOR_HELP : e.message); } } }, 'Cambiar')))),
    h('h2', { style: { marginTop: '10px' } }, 'Umbrales de aprobado'),
    h('div', { class: 'scroll-x' }, h('table', { class: 'simple' }, h('tbody', null, o.chapters_config.map((c) => h('tr', null, h('td', null, CHAPTER_LABEL[c.id]),
      h('td', null, `${c.pass_total_pct}% global / ${c.pass_chapter_pct}% capítulo`),
      h('td', null, h('button', { class: 'btn sm ghost', 'aria-label': `Editar umbral de ${CHAPTER_LABEL[c.id]}`, onclick: async () => {
        const v = await promptDialog({ title: `Umbral de ${CHAPTER_LABEL[c.id]}`,
          body: `${THRESHOLD_HELP} Se aplica a intentos nuevos.`, placeholder: `${c.pass_total_pct}/${c.pass_chapter_pct}`, ok: 'Guardar' });
        if (v === null || v === '') return;
        const t = parseThresholds(v);
        if (!t) return toast(`Valor no válido. ${THRESHOLD_HELP}`);
        try { await api.admin.setThresholds(c.id, t.total, t.chapter); toast(`Umbral de ${CHAPTER_LABEL[c.id]}: ${t.total}/${t.chapter}`); rerender(); }
        catch (e) { toast(isRangeError(e) ? `Valor no válido. ${THRESHOLD_HELP}` : e.message); } } }, 'Editar'))))))));

  const stats = h('section', { class: 'card', 'aria-labelledby': 'h-qstats' }, h('h2', { id: 'h-qstats' }, 'Preguntas con peor rendimiento'),
    o.question_stats.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'simple' },
      h('thead', null, h('tr', null, ['Pregunta', 'Acierto', 'Respuestas', 'Sin tiempo'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, o.question_stats.map((q) => h('tr', null, h('td', null, q.question_id),
        h('td', null, pct(q.accuracy)), h('td', null, q.answers), h('td', null, q.timeouts))))))
      : h('p', { class: 'empty' }, 'Aún no hay datos suficientes (se excluyen las cuentas de prueba).'));
  const errors = h('section', { class: 'card', 'aria-labelledby': 'h-engine' }, h('h2', { id: 'h-engine' }, 'Errores técnicos del motor de exámenes'),
    o.errors.length ? h('div', { class: 'list' }, o.errors.map((e) => h('details', { class: 'item' },
      h('summary', null, `${date(e.created_at)} · ${e.context}`), h('pre', { class: 'xs', style: { whiteSpace: 'pre-wrap' } }, JSON.stringify(e.detail, null, 1)))))
      : h('p', { class: 'empty' }, 'Sin errores registrados.'));

  // every section is appended explicitly (OPQA B-02: the last grid used to fall outside the append call and was discarded)
  append(clear(el), head, access, coverage, reports, corrections(candidates, corrHistory),
    h('div', { class: 'grid g2', style: { marginTop: '16px' } }, questionTools, settings),
    h('div', { class: 'grid g2', style: { marginTop: '16px' } }, stats, errors));
}

// ---------------------------------------------------------------- corrección de resultados (error confirmado)
const outcome = (o) => (!o ? '—' : o.state === 'timed_out' ? 'Sin tiempo' : o.is_correct ? 'Correcta' : 'Incorrecta');
const passLabel = (p) => (p === true ? 'aprobado' : p === false ? 'no aprobado' : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const attemptLabel = (x) => `${x.chapter_id ? CHAPTER_LABEL[x.chapter_id] : 'Varios'} · ${x.mode === 'exam' ? 'Examen' : MODE_LABEL[x.mode]} · intento ${x.attempt_no}`;

function corrections(candidates, history) {
  const results = h('div', { 'aria-live': 'polite' });
  const histBox = h('div');
  const qInput = h('input', { type: 'text', id: 'corr-q', placeholder: 'Q-CH2-0001' });
  const emailInput = h('input', { type: 'email', id: 'corr-email', placeholder: 'correo@gmail.com' });

  const drawHistory = (rows) => {
    clear(histBox).append(rows.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'simple' },
      h('thead', null, h('tr', null, ['Fecha', 'Corregido por', 'Estudiante e intento', 'Pregunta', 'Original → corregido', 'Motivo'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, rows.map((c) => h('tr', null,
        h('td', null, date(c.created_at)), h('td', null, c.actor_email || '—'),
        h('td', null, c.student_email, h('div', { class: 'xs muted' }, attemptLabel(c))),
        h('td', null, `${c.question_id} (n.º ${c.position + 1})`, c.report_id ? h('div', { class: 'xs muted' }, `Informe ${c.report_id}`) : null),
        h('td', null,
          h('div', null, `${pct(c.original_result.pct)} (${passLabel(c.original_result.passed)}) → ${pct(c.corrected_result.pct)} (${passLabel(c.corrected_result.passed)})`),
          h('div', { class: 'xs muted' }, `Pregunta: ${outcome(c.original_question)} → Correcta`),
          c.unlocked?.length ? h('div', { class: 'xs' }, `Desbloqueó: ${c.unlocked.map((x) => CHAPTER_LABEL[x]).join(', ')}`) : null,
          c.mastery_method ? h('div', { class: 'xs muted' }, `Dominio: ${c.mastery_method === 'replay' ? 'recalculado con el historial' : c.mastery_method === 'incremental' ? 'ajuste incremental' : 'sin cambios'}`) : null),
        h('td', null, c.reason))))))
      : h('p', { class: 'empty' }, 'Todavía no se ha corregido ningún resultado.'));
  };

  async function load(qid, reportId) {
    clear(results).append(h('p', { class: 'small muted' }, 'Buscando intentos…'));
    try {
      const email = emailInput.value.trim() || null;
      const d = await api.admin.affectedAttempts(qid, reportId, email);
      drawAffected(d, reportId);
      drawHistory(await api.admin.correctionHistory(null, d.question.id));
    } catch (e) { clear(results).append(h('p', { class: 'callout warn' }, e.message)); }
  }

  function drawAffected(d, reportId) {
    const q = d.question;
    const pending = d.attempts.filter((x) => x.status === 'affected').length;
    const row = (x) => {
      const status = x.status === 'corrected'
        ? h('span', { class: 'badge ok' }, icon('check'), `Corregida (${date(x.correction.created_at, false)})`)
        : x.status === 'correct' ? h('span', { class: 'badge info' }, icon('check'), 'Ya era correcta')
          : h('span', { class: 'badge warn' }, icon('alert'), 'Pendiente');
      const btn = x.status === 'affected' ? h('button', { class: 'btn sm primary', onclick: () => correct(q, x, reportId) }, 'Corregir') : null;
      return h('tr', null, h('td', null, x.email), h('td', null, attemptLabel(x), h('div', { class: 'xs muted' }, `versión ${x.version}`)),
        h('td', null, date(x.completed_at)), h('td', null, outcome(x.original || x)),
        h('td', null, `${pct(x.pct)} · ${x.mode === 'exam' ? passLabel(x.passed) : x.classification}`), h('td', null, status), h('td', null, btn));
    };
    clear(results).append(
      h('h3', { style: { margin: '14px 0 4px' } }, `Intentos con ${q.id}${d.version ? ` (versión ${d.version})` : ''}`),
      h('p', { class: 'small' }, q.stem),
      h('p', { class: 'small muted' }, `${plural(d.attempts.length, 'intento finalizado', 'intentos finalizados')} · ${plural(pending, 'pendiente', 'pendientes')} de corregir`,
        q.active ? '' : ' · pregunta desactivada', d.unfinished ? ` · ${plural(d.unfinished, 'intento', 'intentos')} sin finalizar (se podrán corregir cuando tengan resultado)` : ''),
      d.attempts.length ? h('div', { class: 'scroll-x' }, h('table', { class: 'simple' },
        h('thead', null, h('tr', null, ['Estudiante', 'Intento', 'Fecha', 'Respuesta original', 'Nota actual', 'Estado', ''].map((t) =>
          h('th', { scope: 'col' }, t || h('span', { class: 'sr-only' }, 'Acción'))))),
        h('tbody', null, d.attempts.map(row))))
        : h('p', { class: 'empty' }, 'Ningún intento finalizado contiene esta pregunta.'));
  }

  async function correct(q, x, reportId) {
    const reason = await promptDialog({ title: 'Motivo de la corrección',
      body: 'Obligatorio, mínimo 10 caracteres. El estudiante verá este motivo junto a su resultado.',
      placeholder: 'Por ejemplo: error confirmado, la opción C también era correcta', ok: 'Continuar' });
    if (reason === null) return;
    if (reason.length < 10) return toast('Indica un motivo de al menos 10 caracteres.');
    const ok = await confirmDialog({ title: 'Confirmar corrección',
      body: `La pregunta ${q.id} contará como correcta en ${attemptLabel(x)} de ${x.email} (nota actual ${pct(x.pct)}). `
        + 'Se conserva el resultado original, la nota no puede bajar y los desbloqueos siguen las reglas normales. '
        + `Motivo: «${reason}».`, ok: 'Aplicar corrección' });
    if (!ok) return;
    try {
      const r = await api.admin.correctResult(x.attempt_id, q.id, reason, reportId);
      toast(r.duplicate ? 'Esta corrección ya estaba aplicada.' : r.unchanged ? 'La respuesta ya era correcta: no hay nada que corregir.'
        : `Corrección aplicada: ${pct(r.pct_before)} → ${pct(r.pct)}${r.passed && !r.passed_before ? ' · ahora aprobado' : ''}`
          + `${r.unlocked?.length ? ' · desbloqueado: ' + r.unlocked.map((c) => CHAPTER_LABEL[c]).join(', ') : ''}`);
    } catch (e) { toast(e.message); }
    load(q.id, reportId);
  }

  drawHistory(history);
  return h('section', { class: 'card stack', style: { marginTop: '16px' }, 'aria-labelledby': 'h-corr' },
    h('h2', { id: 'h-corr' }, 'Corrección de resultados'),
    h('p', { class: 'small muted' }, 'Tras confirmar un error en una pregunta, puedes contarla como correcta en los intentos afectados. '
      + 'El resultado original se conserva, la nota nunca baja, los desbloqueos siguen las reglas normales y el dominio se recalcula.'),
    h('h3', null, 'Errores confirmados'),
    candidates.length ? h('div', { class: 'list' }, candidates.map((c) => h('div', { class: 'item' },
      h('div', { class: 'body' }, h('div', { class: 'title small' }, `${c.question_id} v${c.version} · ${date(c.created_at)}`),
        h('div', { class: 'small' }, c.stem), h('div', { class: 'sub' }, `Informe: ${c.reason}`)),
      h('div', { class: 'end row' },
        h('span', { class: `badge ${c.affected ? 'warn' : 'ok'}` }, icon(c.affected ? 'alert' : 'check'), `${plural(c.affected, 'pendiente', 'pendientes')} · ${plural(c.corrected, 'corregido', 'corregidos')}`),
        h('button', { class: 'btn sm', onclick: () => load(c.question_id, c.report_id) }, 'Ver intentos afectados')))))
      : h('p', { class: 'empty' }, 'No hay errores confirmados.'),
    h('h3', null, 'Buscar por pregunta'),
    h('div', { class: 'row' },
      h('label', { class: 'field', for: 'corr-q' }, 'Identificador de la pregunta', qInput),
      h('label', { class: 'field', for: 'corr-email' }, 'Correo del estudiante (opcional)', emailInput),
      h('button', { class: 'btn sm', style: { marginTop: '22px' }, onclick: () => {
        const v = qInput.value.trim(); if (!v) return toast('Indica el identificador de la pregunta.'); load(v, null);
      } }, icon('search'), 'Buscar intentos')),
    results,
    h('h3', null, 'Historial de correcciones'),
    histBox);
}
