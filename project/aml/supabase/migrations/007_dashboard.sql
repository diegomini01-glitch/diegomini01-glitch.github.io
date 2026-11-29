-- AML learning platform — 007 dashboard, catalog, history (read models; no answer keys)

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

-- filter options for free practice (only unlocked material, no answers)
create or replace function public.aml_catalog()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); v_unlocked text[];
begin
  perform aml._ensure_student(uid);
  v_unlocked := aml._unlocked(uid);
  return jsonb_build_object('chapters', (select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'unlocked', c.id = any(v_unlocked),
      'articles', (select jsonb_agg(distinct s.article) from aml.servable_questions s where s.chapter_id = c.id),
      'topics', (select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'questions', (select count(*) from aml.servable_questions s where s.topic_id = t.id)) order by t.label)
                 from aml.topics t where t.chapter_id = c.id and exists (select 1 from aml.servable_questions s where s.topic_id = t.id)),
      'questions', (select count(*) from aml.servable_questions s where s.chapter_id = c.id)) order by c.ord)
    from aml.chapters c where c.id <> 'FINAL'));
end $$;

create or replace function public.aml_results_history(p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me();
begin
  return coalesce((select jsonb_agg(x) from (select jsonb_build_object('attempt_id', r.attempt_id, 'chapter_id', r.chapter_id, 'chapter_title', c.title,
           'mode', r.mode, 'pct', r.pct, 'current_pct', r.current_pct, 'passed', r.passed, 'classification', r.classification,
           'total', r.total, 'correct', r.correct, 'incorrect', r.incorrect, 'timed_out', r.timed_out, 'date', r.created_at,
           'total_time_ms', r.total_time_ms) x
         from aml.exam_results r left join aml.chapters c on c.id = r.chapter_id
         where r.user_id = uid order by r.created_at desc limit least(greatest(p_limit, 1), 500)) s), '[]'::jsonb);
end $$;

-- study summary for printing after the final exam (or any time)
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
    'recommendations', aml._recommendations(uid, null));
end $$;
