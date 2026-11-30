-- AML learning platform — 005 attempt lifecycle (internal) + post-exam verification

create or replace function aml._me() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'AML_AUTH' using hint = 'Sesión no válida'; end if;
  return u;
end $$;

create or replace function aml._grace() returns interval language sql stable as
$$ select make_interval(secs => coalesce((aml._cfg('timing')->>'grace_ms')::numeric, 2000) / 1000) $$;

create or replace function aml._outcome(p_state text, p_correct boolean) returns text language sql immutable as
$$ select case when p_state = 'timed_out' then 'timeout' when p_correct then 'correct' else 'incorrect' end $$;

-- Marks the CURRENT revealed question as timed out if its deadline (+grace) has passed, then
-- moves current_index to the first unanswered position. Unseen questions never expire.
create or replace function aml._expire(p_attempt uuid) returns void language plpgsql as $$
declare a aml.exam_attempts; r record;
begin
  select * into a from aml.exam_attempts where id = p_attempt;
  for r in update aml.exam_attempt_questions set state = 'timed_out', answer = null, is_correct = false, partial_score = 0,
                  time_taken_ms = (extract(epoch from (deadline_at - revealed_at)) * 1000)::int
           where attempt_id = p_attempt and state = 'revealed' and deadline_at is not null and now() > deadline_at + aml._grace()
           returning question_id, version, deadline_at, time_taken_ms loop
    if a.mode <> 'exam' then perform aml._record_answer(a.user_id, r.question_id, r.version, 'timeout', r.time_taken_ms, r.deadline_at); end if;
  end loop;
  update aml.exam_attempts set current_index = coalesce(
           (select min(position) from aml.exam_attempt_questions where attempt_id = p_attempt and state in ('unseen','revealed')), total)
  where id = p_attempt;
end $$;

create or replace function aml._lock_attempt(p_attempt uuid) returns aml.exam_attempts language plpgsql as $$
declare a aml.exam_attempts;
begin
  select * into a from aml.exam_attempts where id = p_attempt for update;
  if not found or a.user_id <> aml._me() then raise exception 'AML_NOT_FOUND' using hint = 'Intento no encontrado'; end if;
  return a;
end $$;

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
                  'question', case when q.state = 'revealed' then aml._public_question(q.question_id, q.version, q.option_order) end,
                  'deadline_at', q.deadline_at,
                  'remaining_ms', case when q.state = 'revealed' and q.deadline_at is not null
                                   then greatest(0, (extract(epoch from (q.deadline_at - now())) * 1000)::bigint) end,
                  'draft', case when q.state = 'revealed' then q.draft end)
                from aml.exam_attempt_questions q where q.attempt_id = a.id and q.position = a.current_index))
  from aml.exam_attempts a left join aml.chapters c on c.id = a.chapter_id where a.id = p_attempt $$;

-- records exposures for an exam that will not be finalised (restart/abandon) so a restart cannot hide answers
create or replace function aml._abandon(p_attempt uuid) returns void language plpgsql as $$
declare a aml.exam_attempts; r record;
begin
  perform aml._expire(p_attempt);
  select * into a from aml.exam_attempts where id = p_attempt;
  update aml.exam_attempt_questions set state = 'timed_out', is_correct = false, partial_score = 0, answer = null,
         time_taken_ms = (extract(epoch from (now() - revealed_at)) * 1000)::int
  where attempt_id = p_attempt and state = 'revealed';
  if a.mode = 'exam' then
    for r in select * from aml.exam_attempt_questions where attempt_id = p_attempt and state in ('answered','timed_out') order by position loop
      perform aml._record_answer(a.user_id, r.question_id, r.version, aml._outcome(r.state, r.is_correct), r.time_taken_ms,
                                 coalesce(r.answered_at, r.deadline_at, now()));
    end loop;
  end if;
  update aml.exam_attempts set status = 'abandoned', completed_at = now(), last_activity_at = now() where id = p_attempt;
end $$;

create or replace function aml._create_attempt(p_user uuid, p_chapter text, p_mode text, p_n int, p_filters jsonb, p_timed boolean, p_feedback boolean)
returns jsonb language plpgsql as $$
declare
  v_no int; v_seed bigint; v_gen jsonb; v_val jsonb; v_try int; v_tries int := coalesce((aml._cfg('selection')->>'max_generation_retries')::int, 5);
  v_factor numeric := coalesce((select time_factor from aml.student_settings where user_id = p_user), 1);
  ch aml.chapters; v_id uuid; v_log jsonb := '[]'::jsonb;
begin
  select * into ch from aml.chapters where id = p_chapter;
  select coalesce(max(attempt_no), 0) + 1 into v_no from aml.exam_attempts
   where user_id = p_user and coalesce(chapter_id, '-') = coalesce(p_chapter, '-') and mode = p_mode;
  for v_try in 0 .. v_tries - 1 loop
    v_seed := aml._h(0, p_user::text || '/' || coalesce(p_chapter, '-') || '/' || p_mode || '/' || v_no || '/' || v_try);
    v_gen := aml._generate(p_user, coalesce(p_chapter, 'FINAL'), p_mode, v_seed, p_n, p_filters);
    v_val := aml._validate_generation(p_user, coalesce(p_chapter, 'FINAL'), p_mode, p_n, v_gen);
    v_log := v_log || jsonb_build_object('try', v_try, 'validation', v_val);
    exit when (v_val->>'ok')::boolean;
  end loop;
  if not (v_val->>'ok')::boolean then
    insert into aml.engine_errors (user_id, context, detail)
    values (p_user, 'generation_failed', jsonb_build_object('chapter', p_chapter, 'mode', p_mode, 'tries', v_log, 'meta', v_gen->'meta'));
    return jsonb_build_object('error', 'no_valid_exam', 'detail', v_val->'errors');
  end if;

  insert into aml.exam_attempts (user_id, chapter_id, mode, status, attempt_no, seed, total, timed, immediate_feedback, time_factor,
                                 grading_config, generation_meta)
  values (p_user, p_chapter, p_mode, 'not_started', v_no, v_seed, jsonb_array_length(v_gen->'items'), p_timed, p_feedback, v_factor,
          jsonb_build_object('pass_total_pct', coalesce(ch.pass_total_pct, 80), 'pass_chapter_pct', coalesce(ch.pass_chapter_pct, 80),
                             'all_or_nothing', true, 'negative_marking', false, 'equal_weights', true,
                             'grace_ms', coalesce((aml._cfg('timing')->>'grace_ms')::int, 2000),
                             'classification', aml._cfg('classification')),
          (v_gen->'meta') || jsonb_build_object('validation', v_val, 'generation_log', v_log, 'filters', p_filters))
  returning id into v_id;

  insert into aml.exam_attempt_questions (attempt_id, position, question_id, version, option_order, is_current_chapter, selection_category, time_limit_s)
  select v_id, (x.ord - 1)::int, x.item->>'qid', (x.item->>'version')::int,
         aml._option_order(v_seed, qv.question_id, qv.qtype, qv.content, qv.correct),
         (x.item->>'is_current')::boolean, x.item->>'category', ceil(qv.time_limit_s * v_factor)::int
  from jsonb_array_elements(v_gen->'items') with ordinality x(item, ord)
  join aml.question_versions qv on qv.question_id = x.item->>'qid' and qv.version = (x.item->>'version')::int;

  return aml._state(v_id);
end $$;

-- ------------------------------------------------------------------ finalisation with post-exam QA (R-POSTQA)
create or replace function aml._classify(p_correct int, p_total int, p_passed boolean, p_mode text) returns text language plpgsql stable as $$
declare c jsonb := aml._cfg('classification'); band text;
begin
  if p_total = 0 then return 'Insuficiente'; end if;
  band := case when p_correct * 100 < (c->>'insuficiente')::int * p_total then 'Insuficiente'
               when p_correct * 100 < (c->>'necesita_repasar')::int * p_total then 'Necesita repasar'
               when p_correct * 100 < (c->>'aprobado')::int * p_total then 'Aprobado'
               else 'Dominio avanzado' end;
  -- an exam that misses a pass condition can never be labelled as passed
  if p_mode = 'exam' and not p_passed and band in ('Aprobado', 'Dominio avanzado') then band := 'Necesita repasar'; end if;
  return band;
end $$;

create or replace function aml._finalize(p_attempt uuid) returns jsonb language plpgsql as $$
declare
  a aml.exam_attempts; r record; g record; problems text[] := '{}';
  n int; n_correct int := 0; n_incorrect int := 0; n_timeout int := 0; cur_t int := 0; cur_c int := 0; prev_t int := 0; prev_c int := 0;
  v_passed boolean := false; v_class text; v_total_ms bigint := 0; v_before bigint; v_after bigint; v_next text; ch aml.chapters;
  checks jsonb := '[]'::jsonb; v_grace interval := aml._grace(); v_ok boolean;
begin
  select * into a from aml.exam_attempts where id = p_attempt;
  select * into ch from aml.chapters where id = a.chapter_id;

  -- structural checks
  select count(*) into n from aml.exam_attempt_questions where attempt_id = p_attempt;
  if n <> a.total then problems := problems || format('row count %s <> total %s', n, a.total); end if;
  if (select count(distinct position) from aml.exam_attempt_questions where attempt_id = p_attempt) <> n
     or (select min(position) from aml.exam_attempt_questions where attempt_id = p_attempt) <> 0
     or (select max(position) from aml.exam_attempt_questions where attempt_id = p_attempt) <> n - 1 then
    problems := problems || 'positions not contiguous'::text; end if;
  if (select count(distinct question_id) from aml.exam_attempt_questions where attempt_id = p_attempt) <> n then
    problems := problems || 'duplicate question in attempt'::text; end if;
  checks := checks || jsonb_build_object('check', 'structure', 'ok', cardinality(problems) = 0);

  -- regrade every question against the version frozen at start; ids are stable so option shuffling cannot shift keys
  for r in select q.*, qv.qtype, qv.correct, qv.content from aml.exam_attempt_questions q
           join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
           where q.attempt_id = p_attempt order by q.position loop
    v_ok := false;
    if r.state = 'answered' then
      if not aml._answer_valid(r.qtype, r.content, r.answer) then problems := problems || format('pos %s: answer references unknown option ids', r.position); end if;
      select * into g from aml._grade(r.qtype, r.correct, r.answer);
      if g.is_correct is distinct from r.is_correct then problems := problems || format('pos %s: stored grade differs from regrade', r.position); end if;
      if a.timed and r.deadline_at is not null and r.answered_at > r.deadline_at + v_grace then problems := problems || format('pos %s: late answer accepted', r.position); end if;
      if r.answered_at is null or r.revealed_at is null then problems := problems || format('pos %s: missing timestamps', r.position); end if;
      v_ok := coalesce(g.is_correct, false);
      if v_ok then n_correct := n_correct + 1; else n_incorrect := n_incorrect + 1; end if;
    elsif r.state = 'timed_out' then
      if r.answer is not null or r.is_correct then problems := problems || format('pos %s: timed-out question has an answer', r.position); end if;
      n_timeout := n_timeout + 1;
    else
      problems := problems || format('pos %s: unfinished (%s)', r.position, r.state);
    end if;
    if r.is_current_chapter then cur_t := cur_t + 1; cur_c := cur_c + v_ok::int;
    else prev_t := prev_t + 1; prev_c := prev_c + v_ok::int; end if;
    v_total_ms := v_total_ms + coalesce(r.time_taken_ms, 0);
  end loop;
  if n_correct + n_incorrect + n_timeout <> n then problems := problems || 'totals do not add up'::text; end if;
  checks := checks || jsonb_build_object('check', 'regrade', 'ok', cardinality(problems) = 0, 'correct', n_correct, 'incorrect', n_incorrect, 'timed_out', n_timeout);

  if cardinality(problems) > 0 then
    update aml.exam_attempts set status = 'needs_review', last_activity_at = now() where id = p_attempt;
    insert into aml.engine_errors (user_id, context, detail) values (a.user_id, 'post_exam_verification_failed',
      jsonb_build_object('attempt', p_attempt, 'problems', to_jsonb(problems)));
    return jsonb_build_object('error', 'needs_review', 'problems', to_jsonb(problems));
  end if;

  -- persist the regraded values (identical by construction, verified above)
  -- pass rule: integer comparison, both conditions mandatory, never rounded up
  if a.mode = 'exam' then
    v_passed := n_correct * 100 >= (a.grading_config->>'pass_total_pct')::int * n
            and (cur_t = 0 or cur_c * 100 >= (a.grading_config->>'pass_chapter_pct')::int * cur_t);
  end if;
  v_class := aml._classify(n_correct, n, v_passed, a.mode);
  checks := checks || jsonb_build_object('check', 'pass_rule', 'passed', v_passed, 'total_rule', format('%s*100 >= %s*%s', n_correct, a.grading_config->>'pass_total_pct', n),
                                         'chapter_rule', format('%s*100 >= %s*%s', cur_c, a.grading_config->>'pass_chapter_pct', cur_t));

  -- mastery / history (exam answers are applied atomically here; practice answers were applied as they happened)
  if a.mode = 'exam' then
    select coalesce(sum(exposures), 0) into v_before from aml.student_question_history
     where user_id = a.user_id and question_id in (select question_id from aml.exam_attempt_questions where attempt_id = p_attempt);
    for r in select * from aml.exam_attempt_questions where attempt_id = p_attempt order by position loop
      perform aml._record_answer(a.user_id, r.question_id, r.version, aml._outcome(r.state, r.is_correct), r.time_taken_ms,
                                 coalesce(r.answered_at, r.deadline_at));
    end loop;
    select coalesce(sum(exposures), 0) into v_after from aml.student_question_history
     where user_id = a.user_id and question_id in (select question_id from aml.exam_attempt_questions where attempt_id = p_attempt);
    if v_after - v_before <> n then raise exception 'AML_INTERNAL' using hint = 'mastery update mismatch'; end if;
    checks := checks || jsonb_build_object('check', 'mastery_updates', 'ok', true, 'exposures_added', v_after - v_before);
  end if;

  insert into aml.exam_results (attempt_id, user_id, chapter_id, mode, total, correct, incorrect, timed_out, current_total, current_correct,
                                previous_total, previous_correct, pct, current_pct, previous_pct, passed, classification, total_time_ms, verification)
  values (p_attempt, a.user_id, a.chapter_id, a.mode, n, n_correct, n_incorrect, n_timeout, cur_t, cur_c, prev_t, prev_c,
          round(100.0 * n_correct / n, 3), case when cur_t > 0 then round(100.0 * cur_c / cur_t, 3) end,
          case when prev_t > 0 then round(100.0 * prev_c / prev_t, 3) end, v_passed, v_class, v_total_ms,
          jsonb_build_object('checks', checks, 'verified_at', now()));

  update aml.exam_attempts set status = case when a.mode <> 'exam' then 'completed' when v_passed then 'passed' else 'failed' end,
         completed_at = now(), last_activity_at = now() where id = p_attempt;

  if a.mode = 'exam' then
    insert into aml.student_progress as p (user_id, chapter_id, unlocked_at, passed_at, best_pct, best_attempt_id, last_pct, last_attempt_at, exam_attempts)
    values (a.user_id, a.chapter_id, coalesce(a.started_at, a.created_at), case when v_passed then now() end,
            round(100.0 * n_correct / n, 3), p_attempt, round(100.0 * n_correct / n, 3), now(), 1)
    on conflict (user_id, chapter_id) do update set
      passed_at = coalesce(p.passed_at, excluded.passed_at),            -- never revoked
      best_pct = greatest(coalesce(p.best_pct, 0), excluded.best_pct),
      best_attempt_id = case when excluded.best_pct > coalesce(p.best_pct, -1) then p_attempt else p.best_attempt_id end,
      last_pct = excluded.last_pct, last_attempt_at = now(), exam_attempts = p.exam_attempts + 1,
      unlocked_at = coalesce(p.unlocked_at, excluded.unlocked_at);
    if v_passed then
      select id into v_next from aml.chapters where ord = ch.ord + 1;
      if v_next is not null and (v_next <> 'FINAL' or 'FINAL' = any(aml._unlocked(a.user_id))) then
        insert into aml.student_progress as p (user_id, chapter_id, unlocked_at) values (a.user_id, v_next, now())
        on conflict (user_id, chapter_id) do update set unlocked_at = coalesce(p.unlocked_at, now());
      end if;
      if v_next is not null and v_next <> 'FINAL' and not (v_next = any(aml._unlocked(a.user_id))) then
        raise exception 'AML_INTERNAL' using hint = 'unlock verification failed';
      end if;
      checks := checks || jsonb_build_object('check', 'unlock', 'ok', true, 'next', v_next);
      update aml.exam_results set verification = jsonb_set(verification, '{checks}', checks) where attempt_id = p_attempt;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'attempt_id', p_attempt);
end $$;
