-- 017: secure administrator correction of examination results after a confirmed question error.
--
-- Replaces the logic of aml_admin_credit_question (008), which kept no per-question original, did not update mastery and
-- unlocked the next chapter directly (crediting COMP could unlock FINAL without the nine modules passed).
--
-- A correction ("credit"): the question counts as correct in that attempt.
--   * never lowers a score, never revokes an unlock, idempotent per (attempt, question), serialised by row locks;
--   * preserves the original result (exam_results.original, set once) and the per-question original
--     (exam_attempt_questions.original_outcome: state, is_correct, partial, answer); state/answer/timestamps of the answer
--     history are never rewritten;
--   * stores reason, actor, timestamp, optional confirmed report, result before/after, progress before/after, new unlocks
--     and the mastery change in aml.result_corrections;
--   * recomputes exam_results from the stored per-question outcomes, then student_progress (best_pct, best attempt,
--     passed_at, last_pct) and unlocks through the SAME rule as aml._finalize (FINAL only when aml._unlocked says so);
--   * recomputes concept mastery and the question history of the student by REPLAYING the student's recorded answer
--     events (aml._answer_events) through the exact _record_answer arithmetic, with the corrected outcome. The replay with
--     the ORIGINAL outcomes must first reproduce the stored row exactly ("replay" method); if it does not (history not
--     reconstructible, e.g. data older than the recorded events), a conservative incremental adjustment is applied instead
--     ("incremental" method) and recorded as such. See MASTERY_MODEL.md, "Corrections".
-- Rollback: project/aml/supabase/rollback/015_017_down.sql

alter table aml.exam_attempt_questions add column if not exists original_outcome jsonb;
comment on column aml.exam_attempt_questions.original_outcome is
  'Outcome before the first administrative correction {state,is_correct,partial_score,answer,time_taken_ms}. NULL = never corrected.';

alter table aml.exam_results add column if not exists original jsonb;
alter table aml.exam_results add column if not exists corrected_at timestamptz;
comment on column aml.exam_results.original is 'Result as originally finalised (set by the first correction, never changed). NULL = never corrected.';

alter table aml.result_corrections add column if not exists position int;
alter table aml.result_corrections add column if not exists report_id bigint references aml.question_reports(id) on delete set null;
alter table aml.result_corrections add column if not exists original_question jsonb;
alter table aml.result_corrections add column if not exists corrected_question jsonb;
alter table aml.result_corrections add column if not exists progress_before jsonb;
alter table aml.result_corrections add column if not exists progress_after jsonb;
alter table aml.result_corrections add column if not exists unlocked text[] not null default '{}';
alter table aml.result_corrections add column if not exists mastery jsonb;
create unique index if not exists result_corrections_once on aml.result_corrections(attempt_id, question_id);

-- When a question row becomes answered / timed out. For practice modes this is the moment _record_answer ran (same
-- transaction); a practice timeout can be noticed by _expire long after its deadline, so the deadline alone does not give
-- the order in which mastery saw the events. Additive: no existing behaviour changes. NULL for rows closed before 017.
alter table aml.exam_attempt_questions add column if not exists closed_at timestamptz;
create or replace function aml._tg_attempt_question_closed() returns trigger language plpgsql as $$
begin
  if new.state in ('answered', 'timed_out') and new.state is distinct from old.state then new.closed_at := now(); end if;
  return new;
end $$;
drop trigger if exists exam_attempt_questions_closed on aml.exam_attempt_questions;
create trigger exam_attempt_questions_closed before update of state on aml.exam_attempt_questions
  for each row execute function aml._tg_attempt_question_closed();

-- ------------------------------------------------------------------ recorded answer events (what _record_answer has seen)
-- exam, finalised or abandoned: every answered/timed-out row, applied at completion, p_at = coalesce(answered, deadline, completed)
-- practice modes: answered rows at answered_at; timeouts recorded by _expire (time = deadline - revealed) with p_at =
-- deadline_at, applied when _expire noticed them (closed_at; deadline + grace for rows closed before 017).
-- Revealed questions closed by abandoning a practice session were never recorded and are excluded.
create or replace function aml._answer_events(p_user uuid)
returns table (attempt_id uuid, pos int, question_id text, version int, concept_id text, difficulty int, outcome text,
               time_ms int, at timestamptz, applied_at timestamptz)
language sql stable as $$
  select q.attempt_id, q.position, q.question_id, q.version, qv.concept_id, qv.difficulty, aml._outcome(q.state, q.is_correct),
         q.time_taken_ms,
         case when a.mode = 'exam' then coalesce(q.answered_at, q.deadline_at, a.completed_at)
              when q.state = 'answered' then q.answered_at else q.deadline_at end,
         case when a.mode = 'exam' then a.completed_at
              when q.state = 'answered' then q.answered_at else coalesce(q.closed_at, q.deadline_at + aml._grace()) end
  from aml.exam_attempt_questions q
  join aml.exam_attempts a on a.id = q.attempt_id
  join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
  where a.user_id = p_user and q.state in ('answered', 'timed_out')
    and case when a.mode = 'exam' then a.status in ('passed', 'failed', 'completed', 'abandoned')
             else q.state = 'answered'
                  or (q.deadline_at is not null and q.time_taken_ms = (extract(epoch from (q.deadline_at - q.revealed_at)) * 1000)::int) end $$;

-- concept mastery rebuilt from the events, with exactly the arithmetic of aml._record_answer (003)
create or replace function aml._replay_concept(p_user uuid, p_concept text) returns aml.student_concept_mastery
language plpgsql volatile as $$
declare m aml.student_concept_mastery; e record; ok boolean; ladder int[] := array[1,3,7,14,30];
begin
  m.user_id := p_user; m.concept_id := p_concept; m.exposures := 0; m.correct := 0; m.incorrect := 0; m.timeouts := 0;
  m.consec_correct := 0; m.consec_incorrect := 0; m.total_time_ms := 0; m.ewma := 0; m.distinct_correct_questions := '{}';
  m.max_difficulty_correct := 0; m.sr_stage := -1;
  for e in select * from aml._answer_events(p_user) x where x.concept_id = p_concept order by x.applied_at, x.at, x.attempt_id, x.pos loop
    ok := e.outcome = 'correct';
    m.exposures := m.exposures + 1;
    m.total_time_ms := m.total_time_ms + coalesce(e.time_ms, 0);
    m.last_seen_at := e.at;
    m.ewma := round(m.ewma + 0.35 * ((case when ok then 1 else 0 end) - m.ewma), 5);
    if ok then
      m.correct := m.correct + 1; m.consec_correct := m.consec_correct + 1; m.consec_incorrect := 0;
      if m.last_correct_question is distinct from e.question_id then m.sr_stage := least(m.sr_stage + 1, 4); end if;
      m.sr_stage := greatest(m.sr_stage, 0);
      m.next_review_at := e.at + make_interval(days => ladder[m.sr_stage + 1]);
      m.last_correct_at := e.at; m.last_correct_question := e.question_id;
      if not (e.question_id = any(m.distinct_correct_questions)) then m.distinct_correct_questions := m.distinct_correct_questions || e.question_id; end if;
      m.max_difficulty_correct := greatest(m.max_difficulty_correct, e.difficulty);
    else
      if e.outcome = 'timeout' then m.timeouts := m.timeouts + 1; else m.incorrect := m.incorrect + 1; end if;
      m.consec_incorrect := m.consec_incorrect + 1; m.consec_correct := 0;
      m.sr_stage := case when m.sr_stage >= 0 then 0 else -1 end;
      m.next_review_at := e.at;
    end if;
    m.mastery := aml._mastery_value(m.ewma, cardinality(m.distinct_correct_questions), m.max_difficulty_correct,
                                    m.last_correct_at, m.sr_stage, m.exposures, e.at);
  end loop;
  return m;
end $$;

-- question history rebuilt from the events (same arithmetic as the history upsert in aml._record_answer)
create or replace function aml._replay_question(p_user uuid, p_qid text) returns aml.student_question_history
language plpgsql volatile as $$
declare h aml.student_question_history; e record; ok boolean;
begin
  h.user_id := p_user; h.question_id := p_qid; h.exposures := 0; h.correct := 0; h.incorrect := 0; h.timeouts := 0;
  h.consec_correct := 0; h.consec_incorrect := 0; h.total_time_ms := 0;
  for e in select * from aml._answer_events(p_user) x where x.question_id = p_qid order by x.applied_at, x.at, x.attempt_id, x.pos loop
    ok := e.outcome = 'correct';
    h.exposures := h.exposures + 1; h.correct := h.correct + ok::int;
    h.incorrect := h.incorrect + (e.outcome = 'incorrect')::int; h.timeouts := h.timeouts + (e.outcome = 'timeout')::int;
    h.consec_correct := case when ok then h.consec_correct + 1 else 0 end;
    h.consec_incorrect := case when ok then 0 else h.consec_incorrect + 1 end;
    h.total_time_ms := h.total_time_ms + coalesce(e.time_ms, 0);
    h.first_seen_at := coalesce(h.first_seen_at, e.at); h.last_seen_at := e.at;
    if ok then h.last_correct_at := e.at; end if;
    h.last_result := e.outcome;
  end loop;
  return h;
end $$;

-- comparable fingerprints (used to prove that the replay reproduces the stored state)
create or replace function aml._mastery_fp(m aml.student_concept_mastery) returns jsonb language sql immutable as $$
  select jsonb_build_object('exposures', coalesce(m.exposures, 0), 'correct', coalesce(m.correct, 0), 'incorrect', coalesce(m.incorrect, 0),
    'timeouts', coalesce(m.timeouts, 0), 'consec_correct', coalesce(m.consec_correct, 0), 'consec_incorrect', coalesce(m.consec_incorrect, 0),
    'total_time_ms', coalesce(m.total_time_ms, 0), 'ewma', coalesce(m.ewma, 0),
    'distinct_correct_questions', to_jsonb(array(select x from unnest(coalesce(m.distinct_correct_questions, '{}')) x order by x)),
    'max_difficulty_correct', coalesce(m.max_difficulty_correct, 0), 'last_seen_at', m.last_seen_at, 'last_correct_at', m.last_correct_at,
    'last_correct_question', m.last_correct_question, 'sr_stage', coalesce(m.sr_stage, -1), 'next_review_at', m.next_review_at, 'mastery', m.mastery) $$;

create or replace function aml._history_fp(h aml.student_question_history) returns jsonb language sql immutable as $$
  select jsonb_build_object('exposures', coalesce(h.exposures, 0), 'correct', coalesce(h.correct, 0), 'incorrect', coalesce(h.incorrect, 0),
    'timeouts', coalesce(h.timeouts, 0), 'consec_correct', coalesce(h.consec_correct, 0), 'consec_incorrect', coalesce(h.consec_incorrect, 0),
    'total_time_ms', coalesce(h.total_time_ms, 0), 'first_seen_at', h.first_seen_at, 'last_seen_at', h.last_seen_at,
    'last_correct_at', h.last_correct_at, 'last_result', h.last_result) $$;

-- ------------------------------------------------------------------ unlock rule shared with aml._finalize (005)
create or replace function aml._unlock_after_pass(p_user uuid, p_chapter text) returns text language plpgsql as $$
declare v_next text;
begin
  select n.id into v_next from aml.chapters n where n.ord = (select c.ord from aml.chapters c where c.id = p_chapter) + 1;
  if v_next is not null and (v_next <> 'FINAL' or 'FINAL' = any(aml._unlocked(p_user))) then
    insert into aml.student_progress as p (user_id, chapter_id, unlocked_at) values (p_user, v_next, now())
    on conflict (user_id, chapter_id) do update set unlocked_at = coalesce(p.unlocked_at, now());
    if v_next <> 'FINAL' and not (v_next = any(aml._unlocked(p_user))) then
      raise exception 'AML_INTERNAL' using hint = 'unlock verification failed';
    end if;
    return v_next;
  end if;
  return null;
end $$;

-- ------------------------------------------------------------------ the correction itself (internal)
create or replace function aml._correct_result(p_actor uuid, p_attempt uuid, p_question_id text, p_reason text, p_report bigint)
returns jsonb language plpgsql as $$
declare
  a aml.exam_attempts; r aml.exam_results; r2 aml.exam_results; q aml.exam_attempt_questions; qv aml.question_versions;
  ex aml.result_corrections; rep aml.question_reports; v_reason text := trim(coalesce(p_reason, ''));
  n int; n_c int; n_i int; n_t int; cur_t int; cur_c int; prev_t int; prev_c int; v_rule boolean; v_passed boolean; v_pct numeric;
  v_prog_before jsonb; v_prog_after jsonb; v_unl_before text[]; v_unl_after text[]; v_new_unlocks text[];
  sm aml.student_concept_mastery; base aml.student_concept_mastery; nw aml.student_concept_mastery; m aml.student_concept_mastery;
  hq aml.student_question_history; hbase aml.student_question_history; hnew aml.student_question_history; hh aml.student_question_history;
  v_cm text; v_hm text; v_orig_q jsonb; v_res_before jsonb; v_id bigint; ev record; v_later int; v_last boolean;
begin
  if char_length(v_reason) < 10 then
    raise exception 'AML_BAD_REQUEST' using hint = 'Indica el motivo de la corrección (mínimo 10 caracteres)';
  end if;
  select * into a from aml.exam_attempts where id = p_attempt for update;          -- serialises corrections of one attempt
  if not found then raise exception 'AML_NOT_FOUND' using hint = 'Intento no encontrado'; end if;
  select * into r from aml.exam_results where attempt_id = p_attempt for update;
  if not found then raise exception 'AML_NOT_FOUND' using hint = 'El intento no tiene un resultado finalizado'; end if;
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and question_id = p_question_id for update;
  if not found then raise exception 'AML_NOT_FOUND' using hint = 'La pregunta no forma parte de este intento'; end if;
  if p_report is not null then
    select * into rep from aml.question_reports where id = p_report;
    if not found or rep.question_id <> p_question_id or rep.version <> q.version or rep.status <> 'confirmed_error' then
      raise exception 'AML_BAD_REQUEST' using hint = 'El informe no es un error confirmado de esta pregunta y versión';
    end if;
  end if;

  -- idempotent: one correction per (attempt, question); an already correct answer is never "corrected"
  select * into ex from aml.result_corrections where attempt_id = p_attempt and question_id = p_question_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'correction_id', ex.id, 'pct', r.pct, 'passed', r.passed);
  end if;
  if q.is_correct then
    return jsonb_build_object('ok', true, 'unchanged', true, 'reason', 'already_correct', 'pct', r.pct, 'passed', r.passed);
  end if;

  select * into qv from aml.question_versions where question_id = q.question_id and version = q.version;
  v_res_before := to_jsonb(r) - 'verification' - 'user_id' - 'original';
  v_orig_q := jsonb_build_object('state', q.state, 'is_correct', q.is_correct, 'partial_score', q.partial_score,
                                 'answer', q.answer, 'time_taken_ms', q.time_taken_ms);
  v_unl_before := aml._unlocked(a.user_id);
  v_prog_before := (select jsonb_agg(to_jsonb(p) - 'user_id' order by c.ord) from aml.student_progress p
                    join aml.chapters c on c.id = p.chapter_id where p.user_id = a.user_id);

  -- mastery rows locked first: a concurrent practice answer waits and is then applied on top of the corrected row
  select * into sm from aml.student_concept_mastery where user_id = a.user_id and concept_id = qv.concept_id for update;
  select * into hq from aml.student_question_history where user_id = a.user_id and question_id = q.question_id for update;
  base := aml._replay_concept(a.user_id, qv.concept_id);
  hbase := aml._replay_question(a.user_id, q.question_id);
  select * into ev from aml._answer_events(a.user_id) x where x.attempt_id = p_attempt and x.pos = q.position;

  -- per-question outcome: original preserved once; state, answer and timestamps are history and stay untouched
  update aml.exam_attempt_questions set original_outcome = coalesce(original_outcome, v_orig_q), is_correct = true, partial_score = 1
   where attempt_id = p_attempt and position = q.position;

  nw := aml._replay_concept(a.user_id, qv.concept_id);
  hnew := aml._replay_question(a.user_id, q.question_id);

  -- ---- concept mastery
  if sm.user_id is null or ev.attempt_id is null then
    v_cm := 'not_recorded';                     -- the answer never reached mastery (nothing to correct)
  elsif aml._mastery_fp(base) = aml._mastery_fp(sm) then
    v_cm := 'replay';
    update aml.student_concept_mastery set
      exposures = nw.exposures, correct = nw.correct, incorrect = nw.incorrect, timeouts = nw.timeouts,
      consec_correct = nw.consec_correct, consec_incorrect = nw.consec_incorrect, total_time_ms = nw.total_time_ms,
      ewma = nw.ewma, distinct_correct_questions = nw.distinct_correct_questions, max_difficulty_correct = nw.max_difficulty_correct,
      last_seen_at = nw.last_seen_at, last_correct_at = nw.last_correct_at, last_correct_question = nw.last_correct_question,
      sr_stage = nw.sr_stage, next_review_at = nw.next_review_at, mastery = nw.mastery
    where user_id = a.user_id and concept_id = qv.concept_id;
  else
    v_cm := 'incremental';
    select count(*) into v_later from aml._answer_events(a.user_id) x
     where x.concept_id = qv.concept_id and (x.applied_at, x.at, x.attempt_id, x.pos) > (ev.applied_at, ev.at, ev.attempt_id, ev.pos);
    m := sm;
    m.correct := m.correct + 1;
    if q.state = 'timed_out' then m.timeouts := greatest(m.timeouts - 1, 0); else m.incorrect := greatest(m.incorrect - 1, 0); end if;
    m.ewma := least(1, round(m.ewma + 0.35 * power(0.65, v_later), 5));
    if not (q.question_id = any(m.distinct_correct_questions)) then m.distinct_correct_questions := m.distinct_correct_questions || q.question_id; end if;
    m.max_difficulty_correct := greatest(m.max_difficulty_correct, qv.difficulty);
    m.last_correct_at := greatest(m.last_correct_at, ev.at);
    m.sr_stage := greatest(m.sr_stage, 0);
    m.mastery := greatest(coalesce(sm.mastery, 0), aml._mastery_value(m.ewma, cardinality(m.distinct_correct_questions), m.max_difficulty_correct,
                                                                      m.last_correct_at, m.sr_stage, m.exposures, now()));
    update aml.student_concept_mastery set correct = m.correct, incorrect = m.incorrect, timeouts = m.timeouts, ewma = m.ewma,
      distinct_correct_questions = m.distinct_correct_questions, max_difficulty_correct = m.max_difficulty_correct,
      last_correct_at = m.last_correct_at, sr_stage = m.sr_stage, mastery = m.mastery
    where user_id = a.user_id and concept_id = qv.concept_id;
    nw := m;
  end if;

  -- ---- question history (aggregate of the same events)
  if hq.user_id is null or ev.attempt_id is null then
    v_hm := 'not_recorded';
  elsif aml._history_fp(hbase) = aml._history_fp(hq) then
    v_hm := 'replay';
    update aml.student_question_history set exposures = hnew.exposures, correct = hnew.correct, incorrect = hnew.incorrect,
      timeouts = hnew.timeouts, consec_correct = hnew.consec_correct, consec_incorrect = hnew.consec_incorrect,
      total_time_ms = hnew.total_time_ms, first_seen_at = hnew.first_seen_at, last_seen_at = hnew.last_seen_at,
      last_correct_at = hnew.last_correct_at, last_result = hnew.last_result
    where user_id = a.user_id and question_id = q.question_id;
  else
    v_hm := 'incremental';
    hh := hq;
    hh.correct := hh.correct + 1;
    if q.state = 'timed_out' then hh.timeouts := greatest(hh.timeouts - 1, 0); else hh.incorrect := greatest(hh.incorrect - 1, 0); end if;
    hh.last_correct_at := greatest(hh.last_correct_at, ev.at);
    select not exists (select 1 from aml._answer_events(a.user_id) x where x.question_id = q.question_id
                       and (x.applied_at, x.at, x.attempt_id, x.pos) > (ev.applied_at, ev.at, ev.attempt_id, ev.pos)) into v_last;
    if v_last then hh.last_result := 'correct'; end if;
    update aml.student_question_history set correct = hh.correct, incorrect = hh.incorrect, timeouts = hh.timeouts,
      last_correct_at = hh.last_correct_at, last_result = hh.last_result
    where user_id = a.user_id and question_id = q.question_id;
    hnew := hh;
  end if;

  -- ---- result recomputed from the stored per-question outcomes (integer rule of aml._finalize)
  select count(*), count(*) filter (where is_correct),
         count(*) filter (where state = 'answered' and not coalesce(is_correct, false)),
         count(*) filter (where state = 'timed_out' and not coalesce(is_correct, false)),
         count(*) filter (where is_current_chapter), count(*) filter (where is_current_chapter and is_correct),
         count(*) filter (where not is_current_chapter), count(*) filter (where not is_current_chapter and is_correct)
    into n, n_c, n_i, n_t, cur_t, cur_c, prev_t, prev_c
  from aml.exam_attempt_questions where attempt_id = p_attempt;
  if n <> r.total or n_c < r.correct or n_c + n_i + n_t <> n then
    raise exception 'AML_INTERNAL' using hint = 'correction consistency check failed';
  end if;
  v_rule := a.mode = 'exam' and n_c * 100 >= (a.grading_config->>'pass_total_pct')::int * n
            and (cur_t = 0 or cur_c * 100 >= (a.grading_config->>'pass_chapter_pct')::int * cur_t);
  v_passed := r.passed or v_rule;                                   -- a pass is never withdrawn
  v_pct := round(100.0 * n_c / n, 3);
  update aml.exam_results set correct = n_c, incorrect = n_i, timed_out = n_t, current_correct = cur_c, previous_correct = prev_c,
         pct = v_pct, current_pct = case when cur_t > 0 then round(100.0 * cur_c / cur_t, 3) end,
         previous_pct = case when prev_t > 0 then round(100.0 * prev_c / prev_t, 3) end,
         passed = v_passed, classification = aml._classify(n_c, n, v_passed, a.mode),
         original = coalesce(original, v_res_before), corrected_at = now(),
         verification = verification || jsonb_build_object('corrected', true)
   where attempt_id = p_attempt returning * into r2;

  -- ---- progress (formal exams only): never lowered, unlocks through the normal rule
  if a.mode = 'exam' then
    if v_passed and a.status <> 'passed' then update aml.exam_attempts set status = 'passed' where id = p_attempt; end if;
    update aml.student_progress p set
      best_pct = greatest(coalesce(p.best_pct, 0), v_pct),
      best_attempt_id = case when v_pct > coalesce(p.best_pct, -1) then p_attempt else p.best_attempt_id end,
      passed_at = coalesce(p.passed_at, case when v_passed then a.completed_at end),
      last_pct = case when not exists (select 1 from aml.exam_results x where x.user_id = a.user_id and x.mode = 'exam'
                                       and x.chapter_id = a.chapter_id and x.created_at > r.created_at) then v_pct else p.last_pct end
    where p.user_id = a.user_id and p.chapter_id = a.chapter_id;
    if v_passed and not r.passed then perform aml._unlock_after_pass(a.user_id, a.chapter_id); end if;
  end if;
  v_unl_after := aml._unlocked(a.user_id);
  v_new_unlocks := array(select x from unnest(v_unl_after) x where not (x = any(v_unl_before)));
  if exists (select 1 from unnest(v_unl_before) x where not (x = any(v_unl_after))) then
    raise exception 'AML_INTERNAL' using hint = 'a correction can never revoke an unlock';
  end if;
  v_prog_after := (select jsonb_agg(to_jsonb(p) - 'user_id' order by c.ord) from aml.student_progress p
                   join aml.chapters c on c.id = p.chapter_id where p.user_id = a.user_id);

  insert into aml.result_corrections (attempt_id, question_id, position, report_id, reason, before, after, original_question,
                                      corrected_question, progress_before, progress_after, unlocked, mastery, created_by)
  values (p_attempt, q.question_id, q.position, p_report, v_reason, v_res_before, to_jsonb(r2) - 'verification' - 'user_id' - 'original',
          v_orig_q, jsonb_build_object('state', q.state, 'is_correct', true, 'partial_score', 1, 'answer', q.answer),
          v_prog_before, v_prog_after, v_new_unlocks,
          jsonb_build_object('concept_id', qv.concept_id, 'method', v_cm, 'before', aml._mastery_fp(sm), 'after', aml._mastery_fp(nw),
                             'question_history', jsonb_build_object('method', v_hm, 'before', aml._history_fp(hq), 'after', aml._history_fp(hnew))),
          p_actor)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'correction_id', v_id, 'pct_before', r.pct, 'pct', v_pct, 'passed_before', r.passed,
                            'passed', v_passed, 'classification', r2.classification, 'unlocked', to_jsonb(v_new_unlocks),
                            'mastery_method', v_cm);
end $$;

-- ------------------------------------------------------------------ admin API
create or replace function public.aml_admin_correct_result(p_attempt uuid, p_question_id text, p_reason text, p_report_id bigint default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._admin();
begin
  return aml._correct_result(uid, p_attempt, p_question_id, p_reason, p_report_id);
end $$;

-- legacy entry point (008): same signature, now the audited, rule-respecting correction
create or replace function public.aml_admin_credit_question(p_attempt uuid, p_question_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._admin();
begin
  return aml._correct_result(uid, p_attempt, p_question_id, p_reason, null);
end $$;

-- confirmed-error reports with the number of finished attempts still affected
create or replace function public.aml_admin_correction_candidates()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return coalesce((select jsonb_agg(jsonb_build_object('report_id', rp.id, 'question_id', rp.question_id, 'version', rp.version,
           'reason', rp.reason, 'admin_note', rp.admin_note, 'created_at', rp.created_at, 'stem', qv.stem,
           'affected', (select count(*) from aml.exam_attempt_questions q join aml.exam_results r on r.attempt_id = q.attempt_id
                        where q.question_id = rp.question_id and q.version = rp.version and not coalesce(q.is_correct, false)),
           'corrected', (select count(*) from aml.result_corrections c join aml.exam_attempt_questions q
                           on q.attempt_id = c.attempt_id and q.question_id = c.question_id
                         where c.question_id = rp.question_id and q.version = rp.version))
         order by rp.created_at desc)
    from aml.question_reports rp join aml.question_versions qv on qv.question_id = rp.question_id and qv.version = rp.version
    where rp.status = 'confirmed_error'), '[]'::jsonb);
end $$;

-- finished attempts that contain a question (optionally: the version of a confirmed report, one student by e-mail)
create or replace function public.aml_admin_affected_attempts(p_question_id text default null, p_report_id bigint default null,
                                                              p_email text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_q text := nullif(trim(coalesce(p_question_id, '')), ''); v_ver int; rep aml.question_reports;
begin
  perform aml._admin();
  if p_report_id is not null then
    select * into rep from aml.question_reports where id = p_report_id;
    if not found then raise exception 'AML_NOT_FOUND'; end if;
    if rep.status <> 'confirmed_error' then
      raise exception 'AML_BAD_REQUEST' using hint = 'Solo se corrigen resultados tras confirmar el error';
    end if;
    if v_q is not null and v_q <> rep.question_id then raise exception 'AML_BAD_REQUEST'; end if;
    v_q := rep.question_id; v_ver := rep.version;
  end if;
  if v_q is null then raise exception 'AML_BAD_REQUEST' using hint = 'Indica una pregunta'; end if;
  if not exists (select 1 from aml.questions where id = v_q) then raise exception 'AML_NOT_FOUND' using hint = 'Pregunta no encontrada'; end if;
  return jsonb_build_object(
    'question', (select jsonb_build_object('id', qq.id, 'chapter_id', qq.chapter_id, 'active', qq.active, 'disabled_reason', qq.disabled_reason,
                        'current_version', qq.current_version, 'stem', qv.stem, 'type', qv.qtype)
                 from aml.questions qq join aml.question_versions qv on qv.question_id = qq.id and qv.version = qq.current_version where qq.id = v_q),
    'version', v_ver, 'report_id', p_report_id,
    'confirmed_reports', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'version', version, 'reason', reason) order by id), '[]'::jsonb)
                          from aml.question_reports where question_id = v_q and status = 'confirmed_error'),
    'attempts', coalesce((select jsonb_agg(jsonb_build_object(
          'attempt_id', a.id, 'position', q.position, 'version', q.version, 'email', u.email, 'chapter_id', a.chapter_id,
          'mode', a.mode, 'attempt_no', a.attempt_no, 'completed_at', a.completed_at, 'state', q.state,
          'is_correct', q.is_correct, 'answer', q.answer, 'original', q.original_outcome,
          'pct', r.pct, 'passed', r.passed, 'classification', r.classification,
          'correction', (select jsonb_build_object('id', c.id, 'created_at', c.created_at, 'reason', c.reason)
                         from aml.result_corrections c where c.attempt_id = a.id and c.question_id = q.question_id),
          'status', case when exists (select 1 from aml.result_corrections c where c.attempt_id = a.id and c.question_id = q.question_id) then 'corrected'
                         when q.is_correct then 'correct' else 'affected' end)
          order by a.completed_at desc)
        from aml.exam_attempt_questions q join aml.exam_attempts a on a.id = q.attempt_id
        join aml.exam_results r on r.attempt_id = a.id join auth.users u on u.id = a.user_id
        where q.question_id = v_q and (v_ver is null or q.version = v_ver)
          and (p_email is null or lower(u.email) = lower(trim(p_email)))), '[]'::jsonb),
    'unfinished', (select count(*) from aml.exam_attempt_questions q join aml.exam_attempts a on a.id = q.attempt_id
                   join auth.users u on u.id = a.user_id
                   where q.question_id = v_q and (v_ver is null or q.version = v_ver)
                     and not exists (select 1 from aml.exam_results r where r.attempt_id = a.id)
                     and (p_email is null or lower(u.email) = lower(trim(p_email)))));
end $$;

-- audit trail: original vs corrected, who and when
create or replace function public.aml_admin_correction_history(p_attempt uuid default null, p_question_id text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return coalesce((select jsonb_agg(x order by (x->>'created_at')::timestamptz desc, (x->>'id')::bigint desc) from (
    select jsonb_build_object('id', c.id, 'attempt_id', c.attempt_id, 'question_id', c.question_id, 'position', c.position,
      'report_id', c.report_id, 'reason', c.reason, 'created_at', c.created_at,
      'actor_email', (select email from auth.users where id = c.created_by), 'student_email', u.email,
      'chapter_id', a.chapter_id, 'mode', a.mode, 'attempt_no', a.attempt_no,
      'original_result', jsonb_build_object('pct', c.before->'pct', 'correct', c.before->'correct', 'total', c.before->'total',
                                            'passed', c.before->'passed', 'classification', c.before->'classification'),
      'corrected_result', jsonb_build_object('pct', c.after->'pct', 'correct', c.after->'correct', 'total', c.after->'total',
                                             'passed', c.after->'passed', 'classification', c.after->'classification'),
      'original_question', coalesce(c.original_question, q.original_outcome), 'corrected_question', c.corrected_question,
      'unlocked', to_jsonb(c.unlocked), 'mastery_method', c.mastery->>'method',
      'mastery_before', c.mastery->'before'->'mastery', 'mastery_after', c.mastery->'after'->'mastery') x
    from aml.result_corrections c join aml.exam_attempts a on a.id = c.attempt_id join auth.users u on u.id = a.user_id
    left join aml.exam_attempt_questions q on q.attempt_id = c.attempt_id and q.question_id = c.question_id
    where (p_attempt is null or c.attempt_id = p_attempt) and (p_question_id is null or c.question_id = p_question_id)
    order by c.created_at desc limit 500) s), '[]'::jsonb);
end $$;

-- ------------------------------------------------------------------ student-facing result: 015 + correction notes
create or replace function public.aml_attempt_result(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); a aml.exam_attempts; res aml.exam_results; v jsonb;
begin
  select * into a from aml.exam_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  if a.status not in ('completed','passed','failed') then raise exception 'AML_NOT_FINISHED' using hint = 'Las correcciones se publican al finalizar'; end if;
  select * into res from aml.exam_results where attempt_id = p_attempt;

  v := jsonb_build_object(
    'attempt', jsonb_build_object('id', a.id, 'chapter_id', a.chapter_id, 'chapter_title', (select title from aml.chapters where id = a.chapter_id),
               'mode', a.mode, 'attempt_no', a.attempt_no, 'started_at', a.started_at, 'completed_at', a.completed_at, 'status', a.status),
    'result', to_jsonb(res) - 'verification' - 'user_id' - 'original' - 'corrected_at',
    'correction', case when res.corrected_at is not null then jsonb_build_object(
        'corrected_at', res.corrected_at,
        'original', jsonb_build_object('pct', res.original->'pct', 'correct', res.original->'correct', 'total', res.original->'total',
                                       'passed', res.original->'passed', 'classification', res.original->'classification'),
        'items', (select coalesce(jsonb_agg(jsonb_build_object('position', c.position, 'question_id', c.question_id, 'reason', c.reason,
                                                               'created_at', c.created_at) order by c.created_at, c.id), '[]'::jsonb)
                  from aml.result_corrections c where c.attempt_id = a.id)) end,
    'avg_time_ms', case when res.total > 0 then res.total_time_ms / res.total end,
    'questions', (select jsonb_agg(jsonb_build_object(
         'position', q.position, 'question_id', q.question_id, 'version', q.version, 'state', q.state,
         'is_correct', q.is_correct, 'partial', q.partial_score, 'time_taken_ms', q.time_taken_ms, 'time_limit_s', q.time_limit_s,
         'answer', aml._answer_map(qv.qtype, q.id_map, q.answer, false), 'is_current_chapter', q.is_current_chapter, 'chapter_id', qv.chapter_id,
         'difficulty', qv.difficulty, 'type', qv.qtype, 'kind', qv.kind,
         'question', aml._public_question(q.question_id, q.version, q.option_order, q.id_map),
         'correction', aml._correction(q.question_id, q.version, q.id_map),
         'corrected', (select jsonb_build_object('at', c.created_at, 'reason', c.reason,
                              'original_state', coalesce(c.original_question, q.original_outcome)->>'state')
                       from aml.result_corrections c where c.attempt_id = a.id and c.question_id = q.question_id),
         'reported', exists (select 1 from aml.question_reports rp where rp.user_id = uid and rp.attempt_id = a.id and rp.question_id = q.question_id))
         order by q.position)
       from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
       where q.attempt_id = a.id),
    'by_topic', (select jsonb_agg(t order by t->>'chapter_id', (t->>'pct')::numeric) from (
         select jsonb_build_object('topic_id', qv.topic_id, 'label', tp.label, 'chapter_id', qv.chapter_id, 'total', count(*),
                'correct', count(*) filter (where q.is_correct), 'pct', round(100.0 * count(*) filter (where q.is_correct) / count(*), 1),
                'articles', jsonb_agg(distinct qv.article), 'pdf_page', min(cp.pdf_pages[1])) t
         from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
         join aml.topics tp on tp.id = qv.topic_id join aml.concepts cp on cp.id = qv.concept_id where q.attempt_id = a.id group by qv.topic_id, tp.label, qv.chapter_id) s),
    'history', (select jsonb_agg(jsonb_build_object('attempt_id', r.attempt_id, 'pct', r.pct, 'passed', r.passed, 'date', r.created_at) order by r.created_at)
                from aml.exam_results r where r.user_id = uid and r.mode = a.mode and r.chapter_id is not distinct from a.chapter_id),
    'best_pct', (select max(r.pct) from aml.exam_results r where r.user_id = uid and r.mode = a.mode and r.chapter_id is not distinct from a.chapter_id),
    'recommendations', aml._recommendations(uid, a.id),
    'next_chapter', case when res.passed then (select jsonb_build_object('id', n.id, 'title', n.title) from aml.chapters n
                         where n.ord = (select ord from aml.chapters where id = a.chapter_id) + 1 and n.id = any(aml._unlocked(uid))) end);
  return v;
end $$;

-- study summary: 016 without the internal correction snapshot in "final"
create or replace function public.aml_study_summary()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me();
begin
  return jsonb_build_object(
    'generated_at', now(),
    'email', (select email from auth.users where id = uid),
    'source', (select jsonb_build_object('title', title, 'version', version_label) from aml.source_documents where active limit 1),
    'chapters', (select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'passed_at', p.passed_at, 'best_pct', p.best_pct, 'attempts', coalesce(p.exam_attempts, 0)) order by c.ord)
                 from aml.chapters c left join aml.student_progress p on p.user_id = uid and p.chapter_id = c.id),
    'final', (select to_jsonb(r) - 'verification' - 'user_id' - 'original' from aml.exam_results r where r.user_id = uid and r.chapter_id = 'FINAL' and r.mode = 'exam'
              order by r.pct desc, r.created_at limit 1),
    'by_chapter_mastery', (select jsonb_agg(jsonb_build_object('chapter_id', chapter_id, 'mastery', m)) from (
        select c.chapter_id, round(avg(aml._mastery_value(sm.ewma, cardinality(sm.distinct_correct_questions), sm.max_difficulty_correct,
               sm.last_correct_at, sm.sr_stage, sm.exposures, now())), 1) m
        from aml.student_concept_mastery sm join aml.concepts c on c.id = sm.concept_id where sm.user_id = uid group by c.chapter_id) s),
    'by_section_mastery', aml._section_stats(uid),
    'recommendations', aml._recommendations(uid, null));
end $$;

-- ------------------------------------------------------------------ privileges (same pattern as 009/010)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'aml\_%' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
revoke all on all functions in schema aml from public, anon, authenticated;
