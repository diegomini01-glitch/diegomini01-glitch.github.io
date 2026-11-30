-- 013: result page links point to the page of the topic's own rule (the primary concept's page), not to the first page of
-- any cross-reference; 'weakest concepts' lists only concepts the student has actually failed at least once
-- (one correct answer gives a low-evidence mastery of about 25 %, which is not weakness). Found by the exam-testing-agent runs.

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

create or replace function aml._recommendations(p_user uuid, p_attempt uuid) returns jsonb language sql stable as $$
  with unlocked as (select unnest(aml._unlocked(p_user)) id),
  wrong as (
    select qv.chapter_id, qv.article, min(cp.pdf_pages[1]) page, max(cp.pdf_pages[cardinality(cp.pdf_pages)]) page_to, count(*) n,
           string_agg(distinct tp.label, ' · ') topics
    from aml.exam_attempt_questions q join aml.question_versions qv on qv.question_id = q.question_id and qv.version = q.version
    join aml.topics tp on tp.id = qv.topic_id join aml.concepts cp on cp.id = qv.concept_id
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
                         'pdf_page', pdf_pages[1], 'mastery', mastery) x from m where mastery < 60 and fails >= 1 order by mastery, id limit 6) s), '[]'::jsonb),
    'recurring_mistakes', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'article', article, 'rule', rule,
                         'pdf_page', pdf_pages[1], 'fails', fails) x from m where fails >= 2 and consec_correct = 0 order by fails desc, id limit 6) s), '[]'::jsonb),
    'improving', coalesce((select jsonb_agg(x) from (select jsonb_build_object('concept_id', id, 'article', article, 'rule', rule, 'mastery', mastery) x
                         from m where fails >= 1 and consec_correct >= 2 order by mastery desc, id limit 6) s), '[]'::jsonb),
    'not_evaluated', (select count(*) from aml.concepts c join unlocked u on u.id = c.chapter_id
                       where not exists (select 1 from aml.student_concept_mastery sm where sm.user_id = p_user and sm.concept_id = c.id)
                         and exists (select 1 from aml.servable_questions s where s.concept_id = c.id))) $$;

