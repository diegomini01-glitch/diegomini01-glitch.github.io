-- AML learning platform — 019 practice availability (bug OPQA-B1, 2026-12-02).
-- «Repasar mis errores» for a student who has never failed a question called aml_start_practice('mistakes'); aml._generate
-- (018) keeps only candidates of concepts that were failed at least once, so the pool was empty, validation failed
-- ('empty practice set') and aml._create_attempt logged an aml.engine_errors row ('generation_failed') and returned
-- {"error":"no_valid_exam"} — shown to the student as a technical failure. The same happened in Práctica libre / Repaso
-- inteligente when the filters matched no servable question.
-- Fix (create or replace only, additive):
--   * aml._practice_pool: the exact candidate predicate of aml._generate for practice modes, counted (no side effects).
--   * aml_start_practice: an empty pool is a business situation, not an engine failure: raises AML_NO_MISTAKES (mistakes)
--     or AML_NO_QUESTIONS (review/practice) with a Spanish hint; nothing is written (no attempt, no engine_errors row, open
--     sessions are kept). A pool smaller than the requested size already yields a shorter session (validation accepts
--     1..n questions in practice modes); the start response now also carries `requested` and `short` so the UI can say so.
--   * aml_practice_availability(mode, filters): new RPC so pages can show the state up front (e.g. empty «Mis errores»).
-- Rollback: supabase/rollback/019_down.sql.

create or replace function aml._practice_pool(p_user uuid, p_mode text, p_filters jsonb default '{}'::jsonb)
returns jsonb language sql stable as $$
  -- must stay identical to the candidate pool of aml._generate for p_mode <> 'exam' (+ the mistakes-mode filter)
  with u as (select aml._unlocked(p_user) un),
  pool as (
    select s.question_id, s.family_id, s.concept_id, s.chapter_id
    from u, aml.servable_questions s
    left join aml.student_concept_mastery m on m.user_id = p_user and m.concept_id = s.concept_id
    where s.required_chapters <@ u.un
      and s.chapter_id = any(u.un)
      and (p_filters->'chapters' is null or s.chapter_id in (select jsonb_array_elements_text(p_filters->'chapters')))
      and (p_filters->'articles' is null or s.article in (select jsonb_array_elements_text(p_filters->'articles')))
      and (p_filters->'topics' is null or s.topic_id in (select jsonb_array_elements_text(p_filters->'topics')))
      and (p_filters->'difficulties' is null or s.difficulty in (select (jsonb_array_elements_text(p_filters->'difficulties'))::int))
      and (p_filters->'types' is null or s.qtype in (select jsonb_array_elements_text(p_filters->'types')))
      and (p_filters->'kinds' is null or s.kind in (select jsonb_array_elements_text(p_filters->'kinds')))
      and (p_mode <> 'mistakes' or coalesce(m.incorrect, 0) + coalesce(m.timeouts, 0) > 0)
  )
  select jsonb_build_object(
    'mode', p_mode,
    'questions', (select count(*) from pool),
    -- one question per family per session: the largest session the engine can build from this pool
    'max_session', (select count(distinct family_id) from pool),
    'concepts', (select count(distinct concept_id) from pool),
    'chapters', coalesce((select jsonb_agg(distinct chapter_id) from pool), '[]'::jsonb),
    'failed_concepts', (select count(*) from aml.student_concept_mastery m
                         where m.user_id = p_user and m.incorrect + m.timeouts > 0))
$$;

create or replace function public.aml_practice_availability(p_mode text, p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me();
begin
  if p_mode is null or p_mode not in ('review','mistakes','practice') then raise exception 'AML_BAD_REQUEST'; end if;
  if jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) <> 'object' then raise exception 'AML_BAD_REQUEST'; end if;
  return aml._practice_pool(uid, p_mode, coalesce(p_filters, '{}'::jsonb))
         || jsonb_build_object('default_questions', coalesce((aml._cfg('practice')->>'default_questions')::int, 12),
                               'max_questions', coalesce((aml._cfg('practice')->>'max_questions')::int, 40));
end $$;

create or replace function public.aml_start_practice(p_mode text, p_filters jsonb default '{}'::jsonb, p_n int default null,
                                                     p_timed boolean default false, p_feedback boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); o record; v_n int; v_max int := coalesce((aml._cfg('practice')->>'max_questions')::int, 40);
  v_ch text; v_pool jsonb; v_res jsonb;
begin
  if p_mode is null or p_mode not in ('review','mistakes','practice') then raise exception 'AML_BAD_REQUEST'; end if;
  if jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) <> 'object' then raise exception 'AML_BAD_REQUEST'; end if;
  perform aml._ensure_student(uid);
  perform pg_advisory_xact_lock(aml._h(0, 'practice/' || uid::text));
  -- nothing to practise is a normal situation: clear business error, no attempt, no engine error, open sessions kept
  v_pool := aml._practice_pool(uid, p_mode, coalesce(p_filters, '{}'::jsonb));
  if (v_pool->>'questions')::int = 0 then
    if p_mode = 'mistakes' then
      raise exception 'AML_NO_MISTAKES' using hint = 'Todavía no hay preguntas falladas que repasar.';
    end if;
    raise exception 'AML_NO_QUESTIONS' using hint = 'No hay preguntas disponibles con estos criterios.';
  end if;
  for o in select id from aml.exam_attempts where user_id = uid and mode = p_mode and status in ('not_started','in_progress','paused') for update loop
    perform aml._abandon(o.id);
  end loop;
  v_n := least(v_max, greatest(1, coalesce(p_n, (aml._cfg('practice')->>'default_questions')::int, 12)));
  if p_filters ? 'chapters' and jsonb_array_length(p_filters->'chapters') = 1 then v_ch := p_filters->'chapters'->>0; end if;
  v_res := aml._create_attempt(uid, v_ch, p_mode, v_n, coalesce(p_filters, '{}'::jsonb), p_timed, p_mode <> 'practice' or p_feedback);
  if v_res ? 'error' then return v_res; end if;
  -- fewer eligible questions than requested: shorter session with everything available (documented, not an error)
  return v_res || jsonb_build_object('requested', v_n, 'short', (v_res->>'total')::int < v_n);
end $$;

-- ------------------------------------------------------------------ privileges (same pattern as 009/010/016)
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
