-- 016: mastery statistics by SECTION (in addition to chapter / article / topic / concept).
--
-- Section labels: in the Ley 10/2010 only Chapter II is divided into sections (verified in the source PDF:
-- p. 10 "Sección 1.ª Medidas normales de diligencia debida" (arts. 3–8), p. 15 "Sección 2.ª Medidas simplificadas de
-- diligencia debida" (arts. 9–10), p. 16 "Sección 3.ª Medidas reforzadas de diligencia debida" (arts. 11–16)).
-- concepts.section_id / question_versions.section_id (CH2-S1..S3, from LEGAL_KNOWLEDGE_MAP.json) reference them.
-- Aggregation follows MASTERY_MODEL.md: average over EVALUATED concepts, reported with "evaluated / total".
-- Rollback: project/aml/supabase/rollback/015_017_down.sql

create table if not exists aml.sections (
  id            text primary key,                 -- CH2-S1
  chapter_id    text not null references aml.chapters(id),
  ord           int  not null,
  label         text not null,
  article_range text not null,
  pdf_page      int  not null,
  unique (chapter_id, ord)
);
alter table aml.sections enable row level security;
revoke all on aml.sections from public, anon, authenticated;

insert into aml.sections (id, chapter_id, ord, label, article_range, pdf_page) values
 ('CH2-S1', 'CH2', 1, 'Sección 1.ª Medidas normales de diligencia debida',     'Arts. 3–8',   10),
 ('CH2-S2', 'CH2', 2, 'Sección 2.ª Medidas simplificadas de diligencia debida', 'Arts. 9–10',  15),
 ('CH2-S3', 'CH2', 3, 'Sección 3.ª Medidas reforzadas de diligencia debida',   'Arts. 11–16', 16)
on conflict (id) do nothing;

-- Per-section aggregate for one student. Same concept universe as the dashboard (concepts with servable questions);
-- mastery evaluated at now(); answers counted like the dashboard's "answered" set (finished exams + practice).
create or replace function aml._section_stats(p_user uuid) returns jsonb language sql stable as $$
  with cm as (
    select c.id, c.section_id, sm.exposures, sm.next_review_at,
           aml._mastery_value(sm.ewma, cardinality(sm.distinct_correct_questions), sm.max_difficulty_correct, sm.last_correct_at,
                              sm.sr_stage, sm.exposures, now()) mastery
    from aml.concepts c
    left join aml.student_concept_mastery sm on sm.concept_id = c.id and sm.user_id = p_user
    where c.section_id is not null and exists (select 1 from aml.servable_questions s where s.concept_id = c.id)),
  answered as (
    select qv.section_id, q.is_correct
    from aml.exam_attempt_questions q join aml.exam_attempts a on a.id = q.attempt_id
    join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
    where a.user_id = p_user and q.state in ('answered','timed_out') and qv.section_id is not null
      and (a.mode <> 'exam' or a.status in ('passed','failed','completed','abandoned')))
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'chapter_id', s.chapter_id, 'ord', s.ord, 'label', s.label, 'article_range', s.article_range, 'pdf_page', s.pdf_page,
      'mastery', (select round(avg(mastery), 1) from cm where cm.section_id = s.id and cm.exposures > 0),
      'concepts_total', (select count(*) from cm where cm.section_id = s.id),
      'concepts_evaluated', (select count(*) from cm where cm.section_id = s.id and cm.exposures > 0),
      'concepts_mastered', (select count(*) from cm where cm.section_id = s.id and cm.mastery >= 80),
      'due', (select count(*) from cm where cm.section_id = s.id and cm.next_review_at <= now()),
      'answered', (select count(*) from answered x where x.section_id = s.id),
      'correct', (select count(*) from answered x where x.section_id = s.id and x.is_correct))
    order by c.ord, s.ord), '[]'::jsonb)
  from aml.sections s join aml.chapters c on c.id = s.chapter_id $$;

-- dashboard: identical to 007 plus "sections"
create or replace function public.aml_dashboard()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); v_unlocked text[]; v jsonb;
begin
  perform aml._ensure_student(uid);
  v_unlocked := aml._unlocked(uid);
  with cm as (
    select c.id, c.chapter_id, c.article, c.rule, c.pdf_pages, c.topic_id, sm.exposures, sm.next_review_at,
           aml._mastery_value(sm.ewma, cardinality(sm.distinct_correct_questions), sm.max_difficulty_correct, sm.last_correct_at,
                              sm.sr_stage, sm.exposures, now()) mastery
    from aml.concepts c
    left join aml.student_concept_mastery sm on sm.concept_id = c.id and sm.user_id = uid
    where exists (select 1 from aml.servable_questions s where s.concept_id = c.id)),
  answered as (
    select q.*, qv.difficulty, qv.qtype, qv.kind, qv.chapter_id q_chapter, qv.topic_id, a.mode, a.completed_at
    from aml.exam_attempt_questions q join aml.exam_attempts a on a.id = q.attempt_id
    join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
    where a.user_id = uid and q.state in ('answered','timed_out')
      and (a.mode <> 'exam' or a.status in ('passed','failed','completed','abandoned')))
  select jsonb_build_object(
    'server_now', now(),
    'source', (select jsonb_build_object('title', title, 'version', version_label, 'file', file_path) from aml.source_documents where active limit 1),
    'chapters', (select jsonb_agg(jsonb_build_object(
        'id', c.id, 'ord', c.ord, 'title', c.title, 'article_range', c.article_range, 'pdf_page_start', c.pdf_page_start,
        'exam_questions', c.exam_questions, 'pass_total_pct', c.pass_total_pct,
        'unlocked', c.id = any(v_unlocked), 'passed_at', p.passed_at, 'best_pct', p.best_pct, 'last_pct', p.last_pct,
        'attempts', coalesce(p.exam_attempts, 0),
        'prerequisite', (select jsonb_build_object('id', pc.id, 'title', pc.title) from aml.chapters pc where pc.ord = c.ord - 1),
        'open_attempt', (select id from aml.exam_attempts o where o.user_id = uid and o.mode = 'exam' and o.chapter_id = c.id
                         and o.status in ('not_started','in_progress','paused') limit 1),
        'mastery', (select round(avg(mastery), 1) from cm where cm.chapter_id = c.id and cm.exposures > 0),
        'concepts_total', (select count(*) from cm where cm.chapter_id = c.id),
        'concepts_evaluated', (select count(*) from cm where cm.chapter_id = c.id and cm.exposures > 0),
        'due', (select count(*) from cm where cm.chapter_id = c.id and cm.next_review_at <= now()),
        'status', case
          when not (c.id = any(v_unlocked)) then 'Bloqueado'
          when p.passed_at is not null and exists (select 1 from cm where cm.chapter_id = c.id and cm.next_review_at <= now()) then 'Pendiente de repaso'
          when p.passed_at is not null then 'Aprobado'
          when exists (select 1 from aml.exam_attempts o where o.user_id = uid and o.mode = 'exam' and o.chapter_id = c.id
                       and o.status in ('not_started','in_progress','paused')) or coalesce(p.exam_attempts, 0) > 0 then 'En progreso'
          else 'Disponible' end) order by c.ord)
      from aml.chapters c left join aml.student_progress p on p.user_id = uid and p.chapter_id = c.id),
    'sections', aml._section_stats(uid),
    'overall', jsonb_build_object(
        'modules_total', 9,
        'modules_passed', (select count(*) from aml.student_progress where user_id = uid and passed_at is not null and chapter_id <> 'FINAL'),
        'final_passed', exists (select 1 from aml.student_progress where user_id = uid and chapter_id = 'FINAL' and passed_at is not null),
        'avg_exam_pct', (select round(avg(pct), 1) from aml.exam_results where user_id = uid and mode = 'exam'),
        'questions_answered', (select count(*) from answered),
        'accuracy_pct', (select round(100.0 * count(*) filter (where is_correct) / nullif(count(*), 0), 1) from answered),
        'concepts_mastered', (select count(*) from cm where mastery >= 80),
        'concepts_to_review', (select count(*) from cm where cm.exposures > 0 and (mastery < 60 or next_review_at <= now())),
        'concepts_total', (select count(*) from cm),
        'bank_seen', (select count(*) from aml.student_question_history where user_id = uid),
        'bank_total', (select count(*) from aml.servable_questions)),
    'open_attempt', (select aml._state(o.id) from aml.exam_attempts o where o.user_id = uid and o.mode = 'exam'
                     and o.status in ('not_started','in_progress','paused') limit 1),
    'open_practice', (select jsonb_agg(jsonb_build_object('id', o.id, 'mode', o.mode, 'total', o.total, 'current_index', o.current_index))
                      from aml.exam_attempts o where o.user_id = uid and o.mode <> 'exam' and o.status in ('not_started','in_progress','paused')),
    'due_reviews', jsonb_build_object(
        'count', (select count(*) from cm where cm.next_review_at <= now() and cm.chapter_id = any(v_unlocked)),
        'items', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'chapter_id', chapter_id, 'article', article,
                  'rule', rule, 'pdf_page', pdf_pages[1], 'mastery', mastery, 'due_since', next_review_at) x
                  from cm where cm.next_review_at <= now() and cm.chapter_id = any(v_unlocked)
                  order by cm.next_review_at, cm.mastery nulls first limit 8) s), '[]'::jsonb)),
    'recent', coalesce((select jsonb_agg(x) from (select jsonb_build_object('attempt_id', r.attempt_id, 'chapter_id', r.chapter_id,
                  'chapter_title', c.title, 'mode', r.mode, 'pct', r.pct, 'passed', r.passed, 'classification', r.classification,
                  'date', r.created_at, 'total', r.total, 'correct', r.correct) x
                from aml.exam_results r left join aml.chapters c on c.id = r.chapter_id where r.user_id = uid
                order by r.created_at desc limit 8) s), '[]'::jsonb),
    'trends', jsonb_build_object(
        'exam_scores', coalesce((select jsonb_agg(jsonb_build_object('date', r.created_at, 'chapter_id', r.chapter_id, 'pct', r.pct,
                         'passed', r.passed, 'avg_time_ms', r.total_time_ms / nullif(r.total, 0), 'timed_out', r.timed_out, 'total', r.total)
                         order by r.created_at) from aml.exam_results r where r.user_id = uid and r.mode = 'exam'), '[]'::jsonb),
        'by_difficulty', coalesce((select jsonb_agg(jsonb_build_object('difficulty', difficulty, 'total', n, 'correct', k) order by difficulty)
                         from (select difficulty, count(*) n, count(*) filter (where is_correct) k from answered group by difficulty) s), '[]'::jsonb),
        'by_type', coalesce((select jsonb_agg(jsonb_build_object('type', qtype, 'total', n, 'correct', k) order by qtype)
                         from (select qtype, count(*) n, count(*) filter (where is_correct) k from answered group by qtype) s), '[]'::jsonb),
        'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'total', n, 'correct', k) order by kind)
                         from (select kind, count(*) n, count(*) filter (where is_correct) k from answered group by kind) s), '[]'::jsonb),
        'by_topic', coalesce((select jsonb_agg(jsonb_build_object('topic_id', topic_id, 'label', label, 'chapter_id', q_chapter, 'total', n, 'correct', k)
                         order by q_chapter, k::numeric / n)
                         from (select a.topic_id, t.label, a.q_chapter, count(*) n, count(*) filter (where a.is_correct) k
                               from answered a join aml.topics t on t.id = a.topic_id group by a.topic_id, t.label, a.q_chapter) s), '[]'::jsonb))
  ) into v;
  return v;
end $$;

-- study summary: identical to 007 plus "by_section_mastery"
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
    'final', (select to_jsonb(r) - 'verification' - 'user_id' from aml.exam_results r where r.user_id = uid and r.chapter_id = 'FINAL' and r.mode = 'exam'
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
