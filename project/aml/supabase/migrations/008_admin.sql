-- AML learning platform — 008 administration (admins listed in aml.admins only)

create or replace function aml._admin() returns uuid language plpgsql stable as $$
declare uid uuid := aml._me();
begin
  if not exists (select 1 from aml.admins where user_id = uid) then raise exception 'AML_FORBIDDEN' using hint = 'Acceso restringido'; end if;
  return uid;
end $$;

create or replace function public.aml_is_admin()
returns boolean language sql security definer set search_path = pg_catalog, pg_temp as
$$ select exists (select 1 from aml.admins where user_id = auth.uid()) $$;

-- Import (idempotent). Payload produced by project/aml/tools/build_import.py from the private bank:
-- {topics:[{id,chapter_id,label}], concepts:[{id,...}], questions:[question_versions columns], validation_records:[...]}
-- Existing (question_id, version) rows are immutable: a different payload for the same version is rejected.
create or replace function public.aml_admin_import(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_t int := 0; v_c int := 0; v_q int := 0; v_skip int := 0; v_r int := 0; conflicts text[] := '{}'; x jsonb; ex aml.question_versions; nv aml.question_versions;
begin
  perform aml._admin();
  insert into aml.topics (id, chapter_id, label)
  select t->>'id', t->>'chapter_id', t->>'label' from jsonb_array_elements(coalesce(p_payload->'topics', '[]')) t
  on conflict (id) do update set label = excluded.label;
  get diagnostics v_t = row_count;

  insert into aml.concepts (id, chapter_id, section_id, article, subsection, topic_id, rule, pdf_pages, importance, related)
  select c->>'id', c->>'chapter_id', c->>'section_id', c->>'article', c->>'subsection', c->>'topic_id', c->>'rule',
         array(select (jsonb_array_elements_text(c->'pdf_pages'))::int), (c->>'importance')::int,
         array(select jsonb_array_elements_text(coalesce(c->'related', '[]')))
  from jsonb_array_elements(coalesce(p_payload->'concepts', '[]')) c
  on conflict (id) do update set rule = excluded.rule, pdf_pages = excluded.pdf_pages, importance = excluded.importance,
     related = excluded.related, topic_id = excluded.topic_id, article = excluded.article, subsection = excluded.subsection;
  get diagnostics v_c = row_count;

  for x in select value from jsonb_array_elements(coalesce(p_payload->'questions', '[]')) loop
    nv := jsonb_populate_record(null::aml.question_versions, x);
    insert into aml.question_families (id, concept_id) values (nv.family_id, nv.concept_id) on conflict do nothing;
    insert into aml.questions (id, chapter_id, current_version) values (nv.question_id, nv.chapter_id, nv.version) on conflict do nothing;
    select * into ex from aml.question_versions where question_id = nv.question_id and version = nv.version;
    if found then
      if (ex.stem, ex.scenario, ex.content, ex.correct, ex.explanation, ex.option_explanations, ex.qtype, ex.difficulty)
         is distinct from (nv.stem, nv.scenario, nv.content, nv.correct, nv.explanation, nv.option_explanations, nv.qtype, nv.difficulty) then
        conflicts := conflicts || (nv.question_id || ' v' || nv.version);
      elsif ex.qa_status is distinct from nv.qa_status or ex.exclusive_with is distinct from coalesce(nv.exclusive_with, '{}') then
        -- QA status and exam-assembly exclusions may change; legal content of a version may not
        update aml.question_versions set qa_status = nv.qa_status, qa_date = nv.qa_date, qa_reviewer = nv.qa_reviewer,
               exclusive_with = coalesce(nv.exclusive_with, '{}'), updated_at = now()
        where question_id = nv.question_id and version = nv.version;
        v_q := v_q + 1;
      else v_skip := v_skip + 1; end if;
    else
      nv.created_at := coalesce(nv.created_at, now()); nv.updated_at := coalesce(nv.updated_at, now());
      nv.exclusive_with := coalesce(nv.exclusive_with, '{}'); nv.extra_topic_ids := coalesce(nv.extra_topic_ids, '{}');
      nv.extra_concept_ids := coalesce(nv.extra_concept_ids, '{}'); nv.option_explanations := coalesce(nv.option_explanations, '{}');
      nv.cross_chapter := coalesce(nv.cross_chapter, false);
      insert into aml.question_versions select nv.*;
      v_q := v_q + 1;
    end if;
  end loop;

  -- current version = newest APPROVED version (or newest version if none approved: then it is simply not servable)
  update aml.questions q set current_version = s.v from (
    select question_id, coalesce(max(version) filter (where qa_status = 'APPROVED'), max(version)) v
    from aml.question_versions group by question_id) s
  where s.question_id = q.id and q.current_version is distinct from s.v;

  insert into aml.question_validation_records (question_id, version, review_round, status, independent_answer, matches_proposed, issues, reviewer, reviewed_at)
  select r->>'question_id', (r->>'version')::int, (r->>'review_round')::int, r->>'status', r->'independent_answer',
         (r->>'matches_proposed')::boolean, coalesce(r->'issues', '[]'), r->>'reviewer', (r->>'reviewed_at')::date
  from jsonb_array_elements(coalesce(p_payload->'validation_records', '[]')) r
  where exists (select 1 from aml.question_versions v where v.question_id = r->>'question_id' and v.version = (r->>'version')::int)
    and not exists (select 1 from aml.question_validation_records e where e.question_id = r->>'question_id'
                    and e.version = (r->>'version')::int and e.review_round = (r->>'review_round')::int and e.reviewer = r->>'reviewer');
  get diagnostics v_r = row_count;

  return jsonb_build_object('topics', v_t, 'concepts', v_c, 'questions_written', v_q, 'unchanged', v_skip,
                            'validation_records', v_r, 'conflicts', to_jsonb(conflicts));
end $$;

create or replace function public.aml_admin_overview()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return jsonb_build_object(
    'coverage', (select jsonb_agg(x order by x->>'ord') from (select jsonb_build_object('chapter_id', c.id, 'ord', lpad(c.ord::text, 2, '0'), 'title', c.title,
        'servable', (select count(*) from aml.servable_questions s where s.chapter_id = c.id),
        'by_status', (select jsonb_object_agg(st, n) from (select qv.qa_status st, count(*) n from aml.questions q
                      join aml.question_versions qv on qv.question_id = q.id and qv.version = q.current_version where q.chapter_id = c.id group by 1) s),
        'disabled', (select count(*) from aml.questions q where q.chapter_id = c.id and not q.active),
        'by_difficulty', (select jsonb_object_agg(difficulty, n) from (select difficulty, count(*) n from aml.servable_questions s where s.chapter_id = c.id group by 1) s),
        'by_kind', (select jsonb_object_agg(kind, n) from (select kind, count(*) n from aml.servable_questions s where s.chapter_id = c.id group by 1) s),
        'by_type', (select jsonb_object_agg(qtype, n) from (select qtype, count(*) n from aml.servable_questions s where s.chapter_id = c.id group by 1) s),
        'concepts', (select count(*) from aml.concepts k where k.chapter_id = c.id),
        'concepts_covered', (select count(distinct concept_id) from aml.servable_questions s where s.chapter_id = c.id),
        'articles_covered', (select jsonb_agg(distinct article) from aml.servable_questions s where s.chapter_id = c.id)) x
      from aml.chapters c where c.id <> 'FINAL') s),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'question_id', r.question_id, 'version', r.version, 'reason', r.reason,
                 'status', r.status, 'admin_note', r.admin_note, 'created_at', r.created_at, 'stem', qv.stem) order by r.created_at desc)
               from aml.question_reports r join aml.question_versions qv on qv.question_id = r.question_id and qv.version = r.version
               where r.status in ('open','in_review')), '[]'::jsonb),
    'errors', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'context', e.context, 'detail', e.detail, 'created_at', e.created_at) order by e.created_at desc)
               from (select * from aml.engine_errors order by created_at desc limit 50) e), '[]'::jsonb),
    'question_stats', coalesce((select jsonb_agg(x) from (select jsonb_build_object('question_id', h.question_id, 'answers', sum(h.exposures),
                 'accuracy', round(100.0 * sum(h.correct) / nullif(sum(h.exposures), 0), 1), 'timeouts', sum(h.timeouts)) x
               from aml.student_question_history h join aml.student_settings st on st.user_id = h.user_id and not st.is_test_user
               group by h.question_id having sum(h.exposures) >= 3 order by sum(h.correct)::numeric / sum(h.exposures) limit 40) s), '[]'::jsonb),
    'config', (select jsonb_object_agg(key, value) from aml.exam_configurations),
    'chapters_config', (select jsonb_agg(to_jsonb(c) order by c.ord) from aml.chapters c),
    'students', (select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'email', u.email, 'time_factor', s.time_factor, 'is_test_user', s.is_test_user))
                 from aml.student_settings s join auth.users u on u.id = s.user_id));
end $$;

create or replace function public.aml_admin_set_question_active(p_question_id text, p_active boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  if not p_active and char_length(coalesce(p_reason, '')) < 3 then raise exception 'AML_BAD_REQUEST' using hint = 'Indica el motivo'; end if;
  update aml.questions set active = p_active, disabled_reason = case when p_active then null else p_reason end where id = p_question_id;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_admin_update_report(p_report bigint, p_status text, p_note text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  update aml.question_reports set status = p_status, admin_note = p_note where id = p_report;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  -- a confirmed error takes the question out of circulation until a corrected, re-validated version is imported
  if p_status = 'confirmed_error' then
    update aml.questions set active = false, disabled_reason = 'Error confirmado (informe ' || p_report || ')'
    where id = (select question_id from aml.question_reports where id = p_report);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_admin_set_config(p_key text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  if not exists (select 1 from aml.exam_configurations where key = p_key) then raise exception 'AML_NOT_FOUND'; end if;
  update aml.exam_configurations set value = p_value, updated_at = now() where key = p_key;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_admin_set_chapter_thresholds(p_chapter text, p_total int, p_chapter_pct int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  update aml.chapters set pass_total_pct = p_total, pass_chapter_pct = p_chapter_pct where id = p_chapter;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  return jsonb_build_object('ok', true);   -- applies to attempts started afterwards (grading_config is frozen per attempt)
end $$;

create or replace function public.aml_admin_set_student(p_email text, p_time_factor numeric, p_is_test boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v uuid;
begin
  perform aml._admin();
  select id into v from auth.users where lower(email) = lower(p_email);
  if v is null then raise exception 'AML_NOT_FOUND'; end if;
  insert into aml.student_settings (user_id, time_factor, is_test_user) values (v, p_time_factor, p_is_test)
  on conflict (user_id) do update set time_factor = excluded.time_factor, is_test_user = excluded.is_test_user;
  return jsonb_build_object('ok', true);
end $$;

-- Explicit, audited correction of a past exam after a confirmed question error:
-- counts the question as correct for that attempt, recomputes the result and (never revoking) progress.
create or replace function public.aml_admin_credit_question(p_attempt uuid, p_question_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._admin(); r aml.exam_results; q aml.exam_attempt_questions; a aml.exam_attempts; n_c int; c_c int; v_pass boolean; v_next text;
begin
  if char_length(coalesce(p_reason, '')) < 10 then raise exception 'AML_BAD_REQUEST' using hint = 'Documenta el motivo'; end if;
  select * into a from aml.exam_attempts where id = p_attempt for update;
  select * into r from aml.exam_results where attempt_id = p_attempt;
  select * into q from aml.exam_attempt_questions where attempt_id = p_attempt and question_id = p_question_id;
  if r.attempt_id is null or q.attempt_id is null then raise exception 'AML_NOT_FOUND'; end if;
  if q.is_correct then return jsonb_build_object('ok', true, 'unchanged', true); end if;
  update aml.exam_attempt_questions set is_correct = true where attempt_id = p_attempt and question_id = p_question_id;
  n_c := r.correct + 1; c_c := r.current_correct + q.is_current_chapter::int;
  v_pass := a.mode = 'exam' and n_c * 100 >= (a.grading_config->>'pass_total_pct')::int * r.total
            and (r.current_total = 0 or c_c * 100 >= (a.grading_config->>'pass_chapter_pct')::int * r.current_total);
  insert into aml.result_corrections (attempt_id, question_id, reason, before, after, created_by)
  values (p_attempt, p_question_id, p_reason, to_jsonb(r) - 'verification',
          jsonb_build_object('correct', n_c, 'current_correct', c_c, 'passed', r.passed or v_pass), uid);
  update aml.exam_results set correct = n_c, incorrect = incorrect - (q.state = 'answered')::int, timed_out = timed_out - (q.state = 'timed_out')::int,
         current_correct = c_c, previous_correct = previous_correct + (not q.is_current_chapter)::int,
         pct = round(100.0 * n_c / total, 3),
         current_pct = case when current_total > 0 then round(100.0 * c_c / current_total, 3) end,
         passed = r.passed or v_pass, classification = aml._classify(n_c, total, r.passed or v_pass, a.mode),
         verification = verification || jsonb_build_object('corrected', true)
  where attempt_id = p_attempt;
  if a.mode = 'exam' then
    update aml.student_progress set best_pct = greatest(best_pct, round(100.0 * n_c / r.total, 3)),
           passed_at = coalesce(passed_at, case when v_pass then now() end)
    where user_id = a.user_id and chapter_id = a.chapter_id;
    if v_pass and not r.passed then
      update aml.exam_attempts set status = 'passed' where id = p_attempt;
      select id into v_next from aml.chapters where ord = (select ord from aml.chapters where id = a.chapter_id) + 1;
      if v_next is not null then
        insert into aml.student_progress as p (user_id, chapter_id, unlocked_at) values (a.user_id, v_next, now())
        on conflict (user_id, chapter_id) do update set unlocked_at = coalesce(p.unlocked_at, now());
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'passed', r.passed or v_pass);
end $$;

create or replace function public.aml_admin_export_qa()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return jsonb_build_object('generated_at', now(),
    'questions', (select jsonb_agg(jsonb_build_object('question_id', qv.question_id, 'version', qv.version, 'chapter_id', qv.chapter_id,
                  'article', qv.article, 'qa_status', qv.qa_status, 'qa_date', qv.qa_date, 'active', q.active, 'current', q.current_version = qv.version)
                  order by qv.question_id, qv.version) from aml.question_versions qv join aml.questions q on q.id = qv.question_id),
    'validation_records', (select jsonb_agg(to_jsonb(r) order by r.question_id, r.version, r.review_round) from aml.question_validation_records r),
    'reports', (select jsonb_agg(to_jsonb(r) - 'user_id') from aml.question_reports r),
    'corrections', (select jsonb_agg(to_jsonb(c)) from aml.result_corrections c));
end $$;
