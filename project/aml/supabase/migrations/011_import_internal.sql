-- AML learning platform — 011 import logic as an internal function.
-- aml._import can only be executed by the database owner (deployment via the Supabase Management API / SQL editor);
-- the browser admin page keeps using public.aml_admin_import, which checks the admin role first.

create or replace function aml._import(p_payload jsonb)
returns jsonb language plpgsql as $$
declare v_t int := 0; v_c int := 0; v_q int := 0; v_skip int := 0; v_r int := 0; conflicts text[] := '{}'; x jsonb; ex aml.question_versions; nv aml.question_versions;
begin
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

create or replace function public.aml_admin_import(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return aml._import(p_payload);
end $$;

revoke all on function aml._import(jsonb) from public, anon, authenticated;
revoke all on function public.aml_admin_import(jsonb) from public, anon;
grant execute on function public.aml_admin_import(jsonb) to authenticated;
