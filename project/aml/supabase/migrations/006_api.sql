-- AML learning platform — 006 public API (the ONLY entry points available to the browser)
-- Every function: SECURITY DEFINER, fixed search_path, derives the user from auth.uid(), never returns
-- answer keys for an unfinished exam. Errors are raised as 'AML_<CODE>' and translated by the frontend.

create or replace function aml._ensure_student(p_user uuid) returns void language plpgsql as $$
begin
  insert into aml.student_settings (user_id) values (p_user) on conflict do nothing;
  insert into aml.student_progress (user_id, chapter_id, unlocked_at) values (p_user, 'CH1', now()) on conflict do nothing;
end $$;

-- ------------------------------------------------------------------ exams
create or replace function public.aml_start_exam(p_chapter text, p_restart boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); o aml.exam_attempts; ch aml.chapters;
begin
  perform aml._ensure_student(uid);
  select * into ch from aml.chapters where id = p_chapter;
  if not found then raise exception 'AML_BAD_REQUEST'; end if;
  if not (p_chapter = any(aml._unlocked(uid))) then raise exception 'AML_LOCKED' using hint = 'Este examen todavía está bloqueado'; end if;
  perform pg_advisory_xact_lock(aml._h(0, 'start/' || uid::text));   -- serialise concurrent "start" clicks
  select * into o from aml.exam_attempts where user_id = uid and mode = 'exam' and status in ('not_started','in_progress','paused') for update;
  if found then
    if not p_restart then
      if o.chapter_id <> p_chapter then
        return jsonb_build_object('other_open', true, 'attempt', aml._state(o.id));
      end if;
      perform aml._expire(o.id);
      return aml._state(o.id) || jsonb_build_object('resumed', true);
    end if;
    perform aml._abandon(o.id);
  end if;
  return aml._create_attempt(uid, p_chapter, 'exam', ch.exam_questions, '{}'::jsonb, true, false);
end $$;

create or replace function public.aml_get_attempt(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts;
begin
  a := aml._lock_attempt(p_attempt);
  if a.status in ('not_started','in_progress','paused') then perform aml._expire(p_attempt); end if;
  return aml._state(p_attempt);
end $$;

create or replace function public.aml_reveal_question(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts; q aml.exam_attempt_questions;
begin
  a := aml._lock_attempt(p_attempt);
  if a.status not in ('not_started','in_progress','paused') then raise exception 'AML_CLOSED' using hint = 'El intento ya está cerrado'; end if;
  perform aml._expire(p_attempt);
  select * into a from aml.exam_attempts where id = p_attempt;
  if a.current_index < a.total then
    select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and position = a.current_index;
    if q.state = 'unseen' then
      update aml.exam_attempt_questions set state = 'revealed', revealed_at = now(),
             deadline_at = case when a.timed then now() + make_interval(secs => q.time_limit_s) end
      where attempt_id = p_attempt and position = q.position;
    end if;
    update aml.exam_attempts set status = 'in_progress', started_at = coalesce(started_at, now()), last_activity_at = now() where id = p_attempt;
  end if;
  return aml._state(p_attempt);
end $$;

create or replace function public.aml_save_draft(p_attempt uuid, p_position int, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts;
begin
  a := aml._lock_attempt(p_attempt);
  if octet_length(p_draft::text) > 4000 then raise exception 'AML_BAD_REQUEST'; end if;
  update aml.exam_attempt_questions set draft = p_draft
   where attempt_id = p_attempt and position = p_position and state = 'revealed';   -- drafts are never scored
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_submit_answer(p_attempt uuid, p_position int, p_answer jsonb, p_request_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts; q aml.exam_attempt_questions; qv aml.question_versions; g record; v_ms int; fb jsonb;
begin
  a := aml._lock_attempt(p_attempt);
  if p_request_id is null or char_length(p_request_id) not between 8 and 80 then raise exception 'AML_BAD_REQUEST'; end if;
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and position = p_position;
  if not found then raise exception 'AML_BAD_REQUEST'; end if;
  select * into qv from aml.question_versions where question_id = q.question_id and version = q.version;

  -- idempotent retry of an already processed submission (never re-evaluates timing, never extends a deadline)
  if q.state in ('answered','timed_out') then
    if q.submit_request_id = p_request_id then
      return aml._state(p_attempt) || jsonb_build_object('duplicate', true, 'result_state', q.state,
             'feedback', case when a.immediate_feedback then aml._correction(q.question_id, q.version)
                        || jsonb_build_object('is_correct', q.is_correct, 'partial', q.partial_score) end);
    end if;
    raise exception 'AML_ALREADY_ANSWERED' using hint = 'Esta pregunta ya fue respondida';
  end if;
  if a.status not in ('in_progress','paused','not_started') then raise exception 'AML_CLOSED'; end if;
  if q.state = 'unseen' then raise exception 'AML_NOT_REVEALED'; end if;

  perform aml._expire(p_attempt);
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and position = p_position;
  if q.state = 'timed_out' then
    update aml.exam_attempt_questions set submit_request_id = p_request_id where attempt_id = p_attempt and position = p_position;
    return aml._state(p_attempt) || jsonb_build_object('result_state', 'timed_out',
           'feedback', case when a.immediate_feedback then aml._correction(q.question_id, q.version)
                      || jsonb_build_object('is_correct', false, 'partial', 0) end);
  end if;
  if not aml._answer_valid(qv.qtype, qv.content, p_answer) then raise exception 'AML_BAD_ANSWER' using hint = 'Respuesta no válida'; end if;

  select * into g from aml._grade(qv.qtype, qv.correct, p_answer);
  v_ms := (extract(epoch from (least(now(), coalesce(q.deadline_at, now())) - q.revealed_at)) * 1000)::int;
  update aml.exam_attempt_questions set state = 'answered', answer = p_answer, answered_at = now(), is_correct = g.is_correct,
         partial_score = g.partial, time_taken_ms = v_ms, submit_request_id = p_request_id, draft = null
  where attempt_id = p_attempt and position = p_position;
  update aml.exam_attempts set last_activity_at = now(), status = 'in_progress' where id = p_attempt;
  if a.mode <> 'exam' then perform aml._record_answer(a.user_id, q.question_id, q.version, aml._outcome('answered', g.is_correct), v_ms, now()); end if;
  perform aml._expire(p_attempt);   -- advances current_index

  if a.immediate_feedback then
    fb := aml._correction(q.question_id, q.version) || jsonb_build_object('is_correct', g.is_correct, 'partial', g.partial);
  end if;
  return aml._state(p_attempt) || jsonb_build_object('result_state', 'answered', 'feedback', fb);
end $$;

create or replace function public.aml_pause(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts;
begin
  a := aml._lock_attempt(p_attempt);
  if a.status not in ('not_started','in_progress','paused') then raise exception 'AML_CLOSED'; end if;
  perform aml._expire(p_attempt);
  if exists (select 1 from aml.exam_attempt_questions where attempt_id = p_attempt and state = 'revealed') then
    raise exception 'AML_QUESTION_ACTIVE' using hint = 'El tiempo de la pregunta actual no se puede pausar';
  end if;
  update aml.exam_attempts set status = 'paused', last_activity_at = now() where id = p_attempt;
  return aml._state(p_attempt);
end $$;

create or replace function public.aml_finish(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts; r jsonb;
begin
  a := aml._lock_attempt(p_attempt);
  if a.status in ('completed','passed','failed') then return jsonb_build_object('ok', true, 'attempt_id', p_attempt, 'duplicate', true); end if;
  if a.status = 'needs_review' then return jsonb_build_object('error', 'needs_review'); end if;
  if a.status = 'abandoned' then raise exception 'AML_CLOSED'; end if;
  perform aml._expire(p_attempt);
  if exists (select 1 from aml.exam_attempt_questions where attempt_id = p_attempt and state in ('unseen','revealed')) then
    raise exception 'AML_NOT_COMPLETE' using hint = 'Quedan preguntas por responder';
  end if;
  return aml._finalize(p_attempt);
end $$;

create or replace function public.aml_abandon(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts;
begin
  a := aml._lock_attempt(p_attempt);
  if a.status in ('not_started','in_progress','paused') then perform aml._abandon(p_attempt); end if;
  return aml._state(p_attempt);
end $$;

-- ------------------------------------------------------------------ practice modes
create or replace function public.aml_start_practice(p_mode text, p_filters jsonb default '{}'::jsonb, p_n int default null,
                                                     p_timed boolean default false, p_feedback boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); o record; v_n int; v_max int := coalesce((aml._cfg('practice')->>'max_questions')::int, 40);
  v_ch text;
begin
  if p_mode not in ('review','mistakes','practice') then raise exception 'AML_BAD_REQUEST'; end if;
  if jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) <> 'object' then raise exception 'AML_BAD_REQUEST'; end if;
  perform aml._ensure_student(uid);
  perform pg_advisory_xact_lock(aml._h(0, 'practice/' || uid::text));
  for o in select id from aml.exam_attempts where user_id = uid and mode = p_mode and status in ('not_started','in_progress','paused') for update loop
    perform aml._abandon(o.id);
  end loop;
  v_n := least(v_max, greatest(1, coalesce(p_n, (aml._cfg('practice')->>'default_questions')::int, 12)));
  if p_filters ? 'chapters' and jsonb_array_length(p_filters->'chapters') = 1 then v_ch := p_filters->'chapters'->>0; end if;
  return aml._create_attempt(uid, v_ch, p_mode, v_n, coalesce(p_filters, '{}'::jsonb), p_timed, p_mode <> 'practice' or p_feedback);
end $$;

-- ------------------------------------------------------------------ results and corrections (only for finished attempts)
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
    'result', to_jsonb(res) - 'verification' - 'user_id',
    'avg_time_ms', case when res.total > 0 then res.total_time_ms / res.total end,
    'questions', (select jsonb_agg(jsonb_build_object(
         'position', q.position, 'question_id', q.question_id, 'version', q.version, 'state', q.state,
         'is_correct', q.is_correct, 'partial', q.partial_score, 'time_taken_ms', q.time_taken_ms, 'time_limit_s', q.time_limit_s,
         'answer', q.answer, 'is_current_chapter', q.is_current_chapter, 'chapter_id', qv.chapter_id,
         'difficulty', qv.difficulty, 'type', qv.qtype, 'kind', qv.kind,
         'question', aml._public_question(q.question_id, q.version, q.option_order),
         'correction', aml._correction(q.question_id, q.version),
         'reported', exists (select 1 from aml.question_reports rp where rp.user_id = uid and rp.attempt_id = a.id and rp.question_id = q.question_id))
         order by q.position)
       from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
       where q.attempt_id = a.id),
    'by_topic', (select jsonb_agg(t order by t->>'chapter_id', (t->>'pct')::numeric) from (
         select jsonb_build_object('topic_id', qv.topic_id, 'label', tp.label, 'chapter_id', qv.chapter_id, 'total', count(*),
                'correct', count(*) filter (where q.is_correct), 'pct', round(100.0 * count(*) filter (where q.is_correct) / count(*), 1),
                'articles', jsonb_agg(distinct qv.article), 'pdf_page', min(qv.pdf_pages[1])) t
         from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
         join aml.topics tp on tp.id = qv.topic_id where q.attempt_id = a.id group by qv.topic_id, tp.label, qv.chapter_id) s),
    'history', (select jsonb_agg(jsonb_build_object('attempt_id', r.attempt_id, 'pct', r.pct, 'passed', r.passed, 'date', r.created_at) order by r.created_at)
                from aml.exam_results r where r.user_id = uid and r.mode = a.mode and r.chapter_id is not distinct from a.chapter_id),
    'best_pct', (select max(r.pct) from aml.exam_results r where r.user_id = uid and r.mode = a.mode and r.chapter_id is not distinct from a.chapter_id),
    'recommendations', aml._recommendations(uid, a.id),
    'next_chapter', case when res.passed then (select jsonb_build_object('id', n.id, 'title', n.title) from aml.chapters n
                         where n.ord = (select ord from aml.chapters where id = a.chapter_id) + 1 and n.id = any(aml._unlocked(uid))) end);
  return v;
end $$;

create or replace function aml._recommendations(p_user uuid, p_attempt uuid) returns jsonb language sql stable as $$
  with unlocked as (select unnest(aml._unlocked(p_user)) id),
  wrong as (
    select qv.chapter_id, qv.article, min(qv.pdf_pages[1]) page, max(qv.pdf_pages[cardinality(qv.pdf_pages)]) page_to, count(*) n,
           string_agg(distinct tp.label, ' · ') topics
    from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
    join aml.topics tp on tp.id = qv.topic_id
    where q.attempt_id = p_attempt and not coalesce(q.is_correct, false)
    group by qv.chapter_id, qv.article),
  m as (select c.id, c.chapter_id, c.article, c.rule, c.pdf_pages, sm.incorrect + sm.timeouts fails, sm.consec_correct,
               aml._mastery_value(sm.ewma, cardinality(sm.distinct_correct_questions), sm.max_difficulty_correct, sm.last_correct_at,
                                  sm.sr_stage, sm.exposures, now()) mastery
        from aml.student_concept_mastery sm join aml.concepts c on c.id = sm.concept_id
        where sm.user_id = p_user and sm.exposures > 0)
  select jsonb_build_object(
    'review_articles', coalesce((select jsonb_agg(jsonb_build_object('chapter_id', chapter_id, 'article', article, 'pdf_page', page,
                         'pdf_page_to', page_to, 'errors', n, 'topics', topics) order by n desc, page) from wrong), '[]'::jsonb),
    'weakest_concepts', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'article', article, 'rule', rule,
                         'pdf_page', pdf_pages[1], 'mastery', mastery) x from m where mastery < 60 order by mastery, id limit 6) s), '[]'::jsonb),
    'recurring_mistakes', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'article', article, 'rule', rule,
                         'pdf_page', pdf_pages[1], 'fails', fails) x from m where fails >= 2 and consec_correct = 0 order by fails desc, id limit 6) s), '[]'::jsonb),
    'improving', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'article', article, 'rule', rule, 'mastery', mastery) x
                         from m where fails >= 1 and consec_correct >= 2 order by mastery desc, id limit 6) s), '[]'::jsonb),
    'not_evaluated', (select count(*) from aml.concepts c join unlocked u on u.id = c.chapter_id
                       where not exists (select 1 from aml.student_concept_mastery sm where sm.user_id = p_user and sm.concept_id = c.id)
                         and exists (select 1 from aml.servable_questions s where s.concept_id = c.id))) $$;

create or replace function public.aml_report_question(p_attempt uuid, p_question_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); q aml.exam_attempt_questions; a aml.exam_attempts;
begin
  select * into a from aml.exam_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and question_id = p_question_id;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  -- only after the correction is visible: finished attempts, or answered questions in immediate-feedback practice
  if not (a.status in ('completed','passed','failed') or (a.immediate_feedback and q.state in ('answered','timed_out'))) then
    raise exception 'AML_NOT_FINISHED'; end if;
  if char_length(coalesce(trim(p_reason), '')) < 5 then raise exception 'AML_BAD_REQUEST' using hint = 'Describe brevemente el problema'; end if;
  insert into aml.question_reports (user_id, question_id, version, attempt_id, reason) values (uid, q.question_id, q.version, p_attempt, left(trim(p_reason), 2000));
  return jsonb_build_object('ok', true);
end $$;
