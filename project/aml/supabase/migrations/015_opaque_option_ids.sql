-- 015: opaque, non-predictable option identifiers per attempt question.
--
-- Problem: the stored option ids (a..e, v/f, l1/r1, i1..) reached the browser, and in multi-answer items id "a" is
-- correct far more often than chance, so ids leaked a key pattern through payloads and the DOM.
--
-- Design: every exam_attempt_questions row gets a random map {group: {real_id: token}} (groups: options, left, right,
-- items) generated at insertion from gen_random_uuid() (CSPRNG). Tokens are NOT derivable from anything the client
-- sees (attempt id, position, question id, real id). The real ids never leave the database for student-facing calls:
--   * public question payloads (options / left / right / items)       real -> token
--   * drafts (stored as real ids, echoed as tokens)                     token <-> real
--   * submit (token -> real BEFORE _answer_valid/_grade; unknown token -> AML_BAD_ANSWER)
--   * immediate-feedback corrections, results, review (correct, option_explanations keys, pairs, order, answer echo)
-- Grading, option shuffling (_option_order, still on real ids), the ordering "never already solved" rule, idempotent
-- retries and post-exam regrading are unchanged because everything stored keeps real ids.
-- Rows created before this migration have id_map = NULL and keep working with the identity mapping.
-- Rollback: project/aml/supabase/rollback/015_017_down.sql

alter table aml.exam_attempt_questions add column if not exists id_map jsonb;
comment on column aml.exam_attempt_questions.id_map is
  'Random per attempt-question option identifiers {"options"|"left"|"right"|"items": {real_id: token}}. NULL = legacy row (identity).';

-- ------------------------------------------------------------------ map generation (volatile, CSPRNG based)
create or replace function aml._new_id_map(p_content jsonb) returns jsonb
language plpgsql volatile as $$
declare g text; o jsonb; grp jsonb; m jsonb := '{}'::jsonb; tok text; used text[] := '{}';
begin
  foreach g in array array['options', 'left', 'right', 'items'] loop
    if jsonb_typeof(p_content->g) = 'array' then
      grp := '{}'::jsonb;
      for o in select value from jsonb_array_elements(p_content->g) loop
        loop   -- 64 random bits per token; unique inside the question
          tok := 'x' || left(md5(gen_random_uuid()::text), 16);
          exit when not (tok = any(used));
        end loop;
        used := used || tok;
        grp := grp || jsonb_build_object(o->>'id', tok);
      end loop;
      m := m || jsonb_build_object(g, grp);
    end if;
  end loop;
  return m;
end $$;

create or replace function aml._tg_attempt_question_id_map() returns trigger
language plpgsql as $$
begin
  if new.id_map is null then
    select aml._new_id_map(qv.content) into new.id_map
    from aml.question_versions qv where qv.question_id = new.question_id and qv.version = new.version;
  end if;
  return new;
end $$;

drop trigger if exists exam_attempt_questions_id_map on aml.exam_attempt_questions;
create trigger exam_attempt_questions_id_map before insert on aml.exam_attempt_questions
  for each row execute function aml._tg_attempt_question_id_map();

-- ------------------------------------------------------------------ translation helpers
-- real -> token (NULL map = identity)
create or replace function aml._tok(p_map jsonb, p_group text, p_id text) returns text
language sql immutable as $$ select case when p_map is null then p_id else p_map->p_group->>p_id end $$;

-- token -> real (NULL map = identity; unknown token -> NULL)
create or replace function aml._untok(p_map jsonb, p_group text, p_tok text) returns text
language sql immutable as $$
  select case when p_map is null then p_tok
              else (select e.key from jsonb_each_text(coalesce(p_map->p_group, '{}'::jsonb)) e where e.value = p_tok limit 1) end $$;

-- replaces the "id" of every element of a public list (options/left/right/items)
create or replace function aml._tok_list(p_map jsonb, p_group text, p_list jsonb) returns jsonb
language sql immutable as $$
  select case when p_map is null or jsonb_typeof(p_list) is distinct from 'array' then p_list
              else coalesce((select jsonb_agg(o || jsonb_build_object('id', aml._tok(p_map, p_group, o->>'id')) order by n)
                             from jsonb_array_elements(p_list) with ordinality t(o, n)), '[]'::jsonb) end $$;

-- Translates an answer/draft/key between real ids and tokens. p_to_real = true: token -> real.
-- Returns NULL for any malformed shape or unknown identifier (callers treat that as AML_BAD_ANSWER).
-- NULL map = identity (legacy rows keep their exact previous behaviour).
create or replace function aml._answer_map(p_qtype text, p_map jsonb, p_answer jsonb, p_to_real boolean) returns jsonb
language plpgsql immutable as $$
declare e jsonb; t text; k text; arr jsonb := '[]'::jsonb; obj jsonb := '{}'::jsonb; grp text;
begin
  if p_map is null or p_answer is null then return p_answer; end if;
  if jsonb_typeof(p_answer) is distinct from 'object' then return null; end if;
  if p_qtype in ('single', 'multi', 'truefalse', 'ordering') then
    k := case when p_qtype = 'ordering' then 'order' else 'selected' end;
    grp := case when p_qtype = 'ordering' then 'items' else 'options' end;
    if jsonb_typeof(p_answer->k) is distinct from 'array' then return null; end if;
    for e in select value from jsonb_array_elements(p_answer->k) loop
      if jsonb_typeof(e) is distinct from 'string' then return null; end if;
      t := case when p_to_real then aml._untok(p_map, grp, e #>> '{}') else aml._tok(p_map, grp, e #>> '{}') end;
      if t is null then return null; end if;
      arr := arr || to_jsonb(t);
    end loop;
    return jsonb_build_object(k, arr);
  elsif p_qtype = 'matching' then
    if jsonb_typeof(p_answer->'pairs') is distinct from 'object' then return null; end if;
    for k, e in select key, value from jsonb_each(p_answer->'pairs') loop
      if jsonb_typeof(e) is distinct from 'string' then return null; end if;
      if p_to_real then
        grp := aml._untok(p_map, 'left', k); t := aml._untok(p_map, 'right', e #>> '{}');
      else
        grp := aml._tok(p_map, 'left', k); t := aml._tok(p_map, 'right', e #>> '{}');
      end if;
      if grp is null or t is null then return null; end if;
      obj := obj || jsonb_build_object(grp, t);
    end loop;
    return jsonb_build_object('pairs', obj);
  end if;
  return null;
end $$;

-- public payload with tokens instead of real ids (3-argument version from 003 = identity, kept for compatibility)
create or replace function aml._public_question(p_qid text, p_version int, p_order jsonb, p_map jsonb) returns jsonb
language sql stable as $$
  select case when p_map is null then q else q || jsonb_build_object(
           'options', aml._tok_list(p_map, 'options', q->'options'),
           'left',    aml._tok_list(p_map, 'left', q->'left'),
           'right',   aml._tok_list(p_map, 'right', q->'right'),
           'items',   aml._tok_list(p_map, 'items', q->'items')) end
  from (select aml._public_question(p_qid, p_version, p_order) q) s $$;

-- correction payload with tokens (2-argument version from 003 = identity)
create or replace function aml._correction(p_qid text, p_version int, p_map jsonb) returns jsonb
language sql stable as $$
  select case when p_map is null then c else c || jsonb_build_object(
      'correct', case when qv.qtype in ('single', 'multi', 'truefalse')
                      then (select jsonb_agg(to_jsonb(aml._tok(p_map, 'options', x)) order by n)
                            from jsonb_array_elements_text(c->'correct') with ordinality t(x, n))
                      else aml._answer_map(qv.qtype, p_map, c->'correct', false) end,
      'option_explanations', coalesce((select jsonb_object_agg(coalesce(aml._tok(p_map, 'options', e.key), aml._tok(p_map, 'right', e.key),
                                                                        aml._tok(p_map, 'left', e.key), aml._tok(p_map, 'items', e.key), e.key), e.value)
                                       from jsonb_each(case when jsonb_typeof(c->'option_explanations') = 'object'
                                                            then c->'option_explanations' else '{}'::jsonb end) e), '{}'::jsonb)) end
  from aml.question_versions qv, lateral (select aml._correction(p_qid, p_version) c) s
  where qv.question_id = p_qid and qv.version = p_version $$;

-- ------------------------------------------------------------------ boundaries
create or replace function aml._state(p_attempt uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', a.id, 'chapter_id', a.chapter_id, 'chapter_title', c.title, 'mode', a.mode, 'status', a.status,
    'attempt_no', a.attempt_no, 'total', a.total, 'current_index', a.current_index, 'timed', a.timed,
    'immediate_feedback', a.immediate_feedback, 'server_now', now(),
    'answered', (select count(*) from aml.exam_attempt_questions q where q.attempt_id = a.id and q.state = 'answered'),
    'timed_out', (select count(*) from aml.exam_attempt_questions q where q.attempt_id = a.id and q.state = 'timed_out'),
    'finished', a.current_index >= a.total,
    'current', (select jsonb_build_object('position', q.position, 'state', q.state, 'time_limit_s', q.time_limit_s,
                  'question_id', case when q.state <> 'unseen' then q.question_id end,
                  'is_current_chapter', q.is_current_chapter,
                  'question', case when q.state = 'revealed' then aml._public_question(q.question_id, q.version, q.option_order, q.id_map) end,
                  'deadline_at', q.deadline_at,
                  'remaining_ms', case when q.state = 'revealed' and q.deadline_at is not null
                                   then greatest(0, (extract(epoch from (q.deadline_at - now())) * 1000)::bigint) end,
                  'draft', case when q.state = 'revealed' then aml._answer_map(qv.qtype, q.id_map, q.draft, false) end)
                from aml.exam_attempt_questions q
                join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
                where q.attempt_id = a.id and q.position = a.current_index))
  from aml.exam_attempts a left join aml.chapters c on c.id = a.chapter_id where a.id = p_attempt $$;

create or replace function public.aml_save_draft(p_attempt uuid, p_position int, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts; q aml.exam_attempt_questions; v_qtype text; v_real jsonb;
begin
  a := aml._lock_attempt(p_attempt);
  if octet_length(p_draft::text) > 4000 then raise exception 'AML_BAD_REQUEST'; end if;
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and position = p_position;
  if not found or q.state <> 'revealed' then return jsonb_build_object('ok', true); end if;   -- drafts are never scored
  select qtype into v_qtype from aml.question_versions where question_id = q.question_id and version = q.version;
  v_real := aml._answer_map(v_qtype, q.id_map, p_draft, true);
  if p_draft is not null and v_real is null then raise exception 'AML_BAD_ANSWER' using hint = 'Respuesta no válida'; end if;
  update aml.exam_attempt_questions set draft = v_real
   where attempt_id = p_attempt and position = p_position and state = 'revealed';
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_submit_answer(p_attempt uuid, p_position int, p_answer jsonb, p_request_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare a aml.exam_attempts; q aml.exam_attempt_questions; qv aml.question_versions; g record; v_ms int; fb jsonb; v_real jsonb;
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
             'feedback', case when a.immediate_feedback then aml._correction(q.question_id, q.version, q.id_map)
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
           'feedback', case when a.immediate_feedback then aml._correction(q.question_id, q.version, q.id_map)
                      || jsonb_build_object('is_correct', false, 'partial', 0) end);
  end if;
  -- opaque tokens -> real ids before validation and grading; unknown tokens (or real ids) are rejected
  v_real := aml._answer_map(qv.qtype, q.id_map, p_answer, true);
  if v_real is null or not aml._answer_valid(qv.qtype, qv.content, v_real) then raise exception 'AML_BAD_ANSWER' using hint = 'Respuesta no válida'; end if;

  select * into g from aml._grade(qv.qtype, qv.correct, v_real);
  v_ms := (extract(epoch from (least(now(), coalesce(q.deadline_at, now())) - q.revealed_at)) * 1000)::int;
  update aml.exam_attempt_questions set state = 'answered', answer = v_real, answered_at = now(), is_correct = g.is_correct,
         partial_score = g.partial, time_taken_ms = v_ms, submit_request_id = p_request_id, draft = null
  where attempt_id = p_attempt and position = p_position;
  update aml.exam_attempts set last_activity_at = now(), status = 'in_progress' where id = p_attempt;
  if a.mode <> 'exam' then perform aml._record_answer(a.user_id, q.question_id, q.version, aml._outcome('answered', g.is_correct), v_ms, now()); end if;
  perform aml._expire(p_attempt);   -- advances current_index

  if a.immediate_feedback then
    fb := aml._correction(q.question_id, q.version, q.id_map) || jsonb_build_object('is_correct', g.is_correct, 'partial', g.partial);
  end if;
  return aml._state(p_attempt) || jsonb_build_object('result_state', 'answered', 'feedback', fb);
end $$;

-- results / review: identical to 013 except that question, correction and the stored answer are expressed in tokens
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
         'answer', aml._answer_map(qv.qtype, q.id_map, q.answer, false), 'is_current_chapter', q.is_current_chapter, 'chapter_id', qv.chapter_id,
         'difficulty', qv.difficulty, 'type', qv.qtype, 'kind', qv.kind,
         'question', aml._public_question(q.question_id, q.version, q.option_order, q.id_map),
         'correction', aml._correction(q.question_id, q.version, q.id_map),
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
