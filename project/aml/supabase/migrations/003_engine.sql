-- AML learning platform — 003 engine (internal functions, not callable by clients)
-- Deterministic: every random-looking choice derives from the attempt seed via md5.

create or replace function aml._cfg(p_key text) returns jsonb
language sql stable as $$ select value from aml.exam_configurations where key = p_key $$;

-- deterministic 60-bit hash of (seed, text)
create or replace function aml._h(p_seed bigint, p_txt text) returns bigint
language sql immutable as $$ select ('x' || substr(md5(p_seed::text || ':' || p_txt), 1, 15))::bit(60)::bigint $$;

create or replace function aml._band(p_difficulty int) returns text
language sql immutable as $$ select case when p_difficulty <= 2 then 'E' when p_difficulty = 3 then 'M' else 'A' end $$;

-- ------------------------------------------------------------------ progression
create or replace function aml._passed(p_user uuid) returns text[]
language sql stable as $$
  select coalesce(array_agg(chapter_id order by c.ord), '{}')
  from aml.student_progress p join aml.chapters c on c.id = p.chapter_id
  where p.user_id = p_user and p.passed_at is not null $$;

-- chapters whose EXAM is unlocked: CH1 always; next of any passed module; FINAL when all 9 modules passed
create or replace function aml._unlocked(p_user uuid) returns text[]
language sql stable as $$
  with passed as (select unnest(aml._passed(p_user)) id)
  select array_agg(c.id order by c.ord) from aml.chapters c
  where c.id = 'CH1'
     or (c.id <> 'FINAL' and exists (select 1 from passed p join aml.chapters pc on pc.id = p.id where pc.ord = c.ord - 1))
     or (c.id = 'FINAL' and (select count(*) from passed p where p.id <> 'FINAL') = 9)
     or exists (select 1 from aml.student_progress sp where sp.user_id = p_user and sp.chapter_id = c.id and sp.unlocked_at is not null) $$;

-- ------------------------------------------------------------------ approved, servable questions
create or replace view aml.servable_questions as
  select qv.*, c.importance, c.related as concept_related
  from aml.questions q
  join aml.question_versions qv on qv.question_id = q.id and qv.version = q.current_version
  join aml.concepts c on c.id = qv.concept_id
  join aml.source_documents sd on sd.id = qv.source_version and sd.active
  where q.active and qv.qa_status = 'APPROVED';
revoke all on aml.servable_questions from public, anon, authenticated;

-- ------------------------------------------------------------------ grading
-- answer formats: single/multi/truefalse {"selected":[ids]}; matching {"pairs":{l:r}}; ordering {"order":[ids]}
create or replace function aml._answer_valid(p_qtype text, p_content jsonb, p_answer jsonb) returns boolean
language plpgsql immutable as $$
declare ids text[]; sel text[]; l text[]; r text[]; k text;
begin
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' then return false; end if;
  if p_qtype in ('single','multi','truefalse') then
    if jsonb_typeof(p_answer->'selected') <> 'array' then return false; end if;
    select array_agg(o->>'id') into ids from jsonb_array_elements(p_content->'options') o;
    select array_agg(x) into sel from jsonb_array_elements_text(p_answer->'selected') x;
    if sel is null then return false; end if;
    if p_qtype in ('single','truefalse') and cardinality(sel) <> 1 then return false; end if;
    if cardinality(sel) <> (select count(distinct x) from unnest(sel) x) then return false; end if;
    return sel <@ ids;
  elsif p_qtype = 'matching' then
    if jsonb_typeof(p_answer->'pairs') <> 'object' then return false; end if;
    select array_agg(o->>'id') into l from jsonb_array_elements(p_content->'left') o;
    select array_agg(o->>'id') into r from jsonb_array_elements(p_content->'right') o;
    for k in select jsonb_object_keys(p_answer->'pairs') loop
      if not (k = any(l)) or not ((p_answer->'pairs'->>k) = any(r)) then return false; end if;
    end loop;
    return true;   -- incomplete matching is allowed (graded incorrect)
  elsif p_qtype = 'ordering' then
    if jsonb_typeof(p_answer->'order') <> 'array' then return false; end if;
    select array_agg(o->>'id') into ids from jsonb_array_elements(p_content->'items') o;
    select array_agg(x) into sel from jsonb_array_elements_text(p_answer->'order') x;
    return sel is not null and cardinality(sel) = cardinality(ids) and sel <@ ids and ids <@ sel;
  end if;
  return false;
end $$;

-- returns (is_correct, partial 0..1). Exam score uses is_correct only (all-or-nothing).
create or replace function aml._grade(p_qtype text, p_correct jsonb, p_answer jsonb, out is_correct boolean, out partial numeric)
language plpgsql immutable as $$
declare cor text[]; sel text[]; hits int; wrong int; n int; k text; good int := 0; i int;
begin
  is_correct := false; partial := 0;
  if p_answer is null then return; end if;
  if p_qtype in ('single','multi','truefalse') then
    select array_agg(x order by x) into cor from jsonb_array_elements_text(p_correct) x;
    select array_agg(x order by x) into sel from jsonb_array_elements_text(p_answer->'selected') x;
    if sel is null then return; end if;
    is_correct := cor = sel;
    hits := (select count(*) from unnest(sel) s where s = any(cor));
    wrong := cardinality(sel) - hits;
    partial := greatest(0, (hits - wrong)::numeric / cardinality(cor));
  elsif p_qtype = 'matching' then
    n := (select count(*) from jsonb_object_keys(p_correct->'pairs'));
    for k in select jsonb_object_keys(p_correct->'pairs') loop
      if (p_answer->'pairs'->>k) is not distinct from (p_correct->'pairs'->>k) then good := good + 1; end if;
    end loop;
    is_correct := good = n and (select count(*) from jsonb_object_keys(coalesce(p_answer->'pairs','{}'))) = n;
    partial := good::numeric / n;
  elsif p_qtype = 'ordering' then
    n := jsonb_array_length(p_correct->'order');
    for i in 0..n-1 loop
      if (p_answer->'order'->>i) = (p_correct->'order'->>i) then good := good + 1; end if;
    end loop;
    is_correct := good = n;
    partial := good::numeric / n;
  end if;
  partial := round(partial, 4);
end $$;

-- ------------------------------------------------------------------ mastery (documented in project/aml/MASTERY_MODEL.md)
-- mastery = 100 * ewma * (0.60 + 0.25*V + 0.15*D) * (0.70 + 0.30*R)
--   ewma: recency-weighted accuracy, e <- e + 0.35*(outcome - e), starts at 0
--   V: variety = min(1, distinct questions answered correctly / 3)
--   D: depth   = min(1, highest difficulty answered correctly / 4)
--   R: retention = exp(-days since last correct / (2 * current review interval)); 0 if never correct
-- NULL when the concept has never been evaluated.
create or replace function aml._mastery_value(p_ewma numeric, p_distinct int, p_maxdiff int, p_last_correct timestamptz,
                                              p_stage int, p_exposures int, p_now timestamptz) returns numeric
language sql immutable as $$
  select case when coalesce(p_exposures, 0) = 0 then null else
    round(least(100, greatest(0,
      100 * p_ewma
          * (0.60 + 0.25 * least(1, p_distinct / 3.0) + 0.15 * least(1, p_maxdiff / 4.0))
          * (0.70 + 0.30 * case when p_last_correct is null or p_stage < 0 then 0
                                 else exp(- greatest(0, extract(epoch from (p_now - p_last_correct)) / 86400.0)
                                          / (2.0 * (array[1,3,7,14,30])[least(p_stage, 4) + 1])) end)
    ))::numeric, 2) end $$;

create or replace function aml._record_answer(p_user uuid, p_qid text, p_version int, p_outcome text, p_time_ms int, p_at timestamptz)
returns void language plpgsql as $$
declare v_concept text; v_diff int; ok boolean := p_outcome = 'correct'; m aml.student_concept_mastery; ladder int[] := array[1,3,7,14,30];
begin
  select concept_id, difficulty into v_concept, v_diff from aml.question_versions where question_id = p_qid and version = p_version;

  insert into aml.student_question_history as h (user_id, question_id, exposures, correct, incorrect, timeouts, consec_correct, consec_incorrect,
         total_time_ms, first_seen_at, last_seen_at, last_correct_at, last_result)
  values (p_user, p_qid, 1, ok::int, (p_outcome = 'incorrect')::int, (p_outcome = 'timeout')::int, ok::int, (not ok)::int,
          coalesce(p_time_ms, 0), p_at, p_at, case when ok then p_at end, p_outcome)
  on conflict (user_id, question_id) do update set
    exposures = h.exposures + 1, correct = h.correct + ok::int,
    incorrect = h.incorrect + (p_outcome = 'incorrect')::int, timeouts = h.timeouts + (p_outcome = 'timeout')::int,
    consec_correct = case when ok then h.consec_correct + 1 else 0 end,
    consec_incorrect = case when ok then 0 else h.consec_incorrect + 1 end,
    total_time_ms = h.total_time_ms + coalesce(p_time_ms, 0), last_seen_at = p_at,
    last_correct_at = case when ok then p_at else h.last_correct_at end, last_result = p_outcome;

  insert into aml.student_concept_mastery (user_id, concept_id) values (p_user, v_concept) on conflict do nothing;
  select * into m from aml.student_concept_mastery where user_id = p_user and concept_id = v_concept for update;

  m.exposures := m.exposures + 1;
  m.total_time_ms := m.total_time_ms + coalesce(p_time_ms, 0);
  m.last_seen_at := p_at;
  m.ewma := round(m.ewma + 0.35 * ((case when ok then 1 else 0 end) - m.ewma), 5);
  if ok then
    m.correct := m.correct + 1; m.consec_correct := m.consec_correct + 1; m.consec_incorrect := 0;
    if m.last_correct_question is distinct from p_qid then m.sr_stage := least(m.sr_stage + 1, 4); end if;  -- same question again: no promotion
    m.sr_stage := greatest(m.sr_stage, 0);
    m.next_review_at := p_at + make_interval(days => ladder[m.sr_stage + 1]);
    m.last_correct_at := p_at; m.last_correct_question := p_qid;
    if not (p_qid = any(m.distinct_correct_questions)) then m.distinct_correct_questions := m.distinct_correct_questions || p_qid; end if;
    m.max_difficulty_correct := greatest(m.max_difficulty_correct, v_diff);
  else
    if p_outcome = 'timeout' then m.timeouts := m.timeouts + 1; else m.incorrect := m.incorrect + 1; end if;
    m.consec_incorrect := m.consec_incorrect + 1; m.consec_correct := 0;
    m.sr_stage := case when m.sr_stage >= 0 then 0 else -1 end;  -- back to the shortest interval
    m.next_review_at := p_at;                                       -- due immediately: prioritised
  end if;
  m.mastery := aml._mastery_value(m.ewma, cardinality(m.distinct_correct_questions), m.max_difficulty_correct,
                                  m.last_correct_at, m.sr_stage, m.exposures, p_at);
  update aml.student_concept_mastery set
    exposures = m.exposures, correct = m.correct, incorrect = m.incorrect, timeouts = m.timeouts,
    consec_correct = m.consec_correct, consec_incorrect = m.consec_incorrect, total_time_ms = m.total_time_ms,
    ewma = m.ewma, distinct_correct_questions = m.distinct_correct_questions, max_difficulty_correct = m.max_difficulty_correct,
    last_seen_at = m.last_seen_at, last_correct_at = m.last_correct_at, last_correct_question = m.last_correct_question,
    sr_stage = m.sr_stage, next_review_at = m.next_review_at, mastery = m.mastery
  where user_id = p_user and concept_id = v_concept;
end $$;

-- ------------------------------------------------------------------ option order (deterministic shuffle)
create or replace function aml._option_order(p_seed bigint, p_qid text, p_qtype text, p_content jsonb, p_correct jsonb) returns jsonb
language plpgsql immutable as $$
declare arr jsonb; key text;
begin
  if p_qtype = 'truefalse' then return '["v","f"]'::jsonb; end if;
  key := case p_qtype when 'matching' then 'right' when 'ordering' then 'items' else 'options' end;
  select jsonb_agg(o->>'id' order by aml._h(p_seed, p_qid || '/' || (o->>'id'))) into arr from jsonb_array_elements(p_content->key) o;
  if p_qtype = 'ordering' and arr = p_correct->'order' then   -- never show an ordering already solved: rotate by one
    arr := (arr - 0) || jsonb_build_array(arr->0);
  end if;
  return arr;
end $$;

-- ------------------------------------------------------------------ public payload (never contains answers)
create or replace function aml._public_question(p_qid text, p_version int, p_order jsonb) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'type', qv.qtype, 'kind', qv.kind, 'difficulty', qv.difficulty, 'stem', qv.stem, 'scenario', qv.scenario,
    'chapter_id', qv.chapter_id,
    'options', case when qv.qtype in ('single','multi','truefalse') then
       (select jsonb_agg((select o from jsonb_array_elements(qv.content->'options') o where o->>'id' = oid.v) order by oid.n)
          from jsonb_array_elements_text(p_order) with ordinality oid(v, n)) end,
    'left', case when qv.qtype = 'matching' then qv.content->'left' end,
    'right', case when qv.qtype = 'matching' then
       (select jsonb_agg((select o from jsonb_array_elements(qv.content->'right') o where o->>'id' = oid.v) order by oid.n)
          from jsonb_array_elements_text(p_order) with ordinality oid(v, n)) end,
    'items', case when qv.qtype = 'ordering' then
       (select jsonb_agg((select o from jsonb_array_elements(qv.content->'items') o where o->>'id' = oid.v) order by oid.n)
          from jsonb_array_elements_text(p_order) with ordinality oid(v, n)) end)
  from aml.question_versions qv where qv.question_id = p_qid and qv.version = p_version $$;

-- full correction payload (only after finalisation, or per question in immediate-feedback practice)
create or replace function aml._correction(p_qid text, p_version int) returns jsonb
language sql stable as $$
  select jsonb_build_object('correct', qv.correct, 'explanation', qv.explanation, 'option_explanations', qv.option_explanations,
    'article', qv.article, 'subsection', qv.subsection, 'pdf_pages', to_jsonb(qv.pdf_pages), 'source_excerpt', qv.source_excerpt,
    'topic_id', qv.topic_id, 'topic_label', t.label, 'concept_id', qv.concept_id, 'section_id', qv.section_id)
  from aml.question_versions qv join aml.topics t on t.id = qv.topic_id
  where qv.question_id = p_qid and qv.version = p_version $$;
