-- 014: answer-shape checks must reject a MISSING field (jsonb_typeof(NULL) <> 'x' is NULL, which skipped the check).
-- Found by the final QA audit (I-1): a matching answer without "pairs" was accepted and stored as incorrect; also the
-- cause of the intermittent test_cannot_answer_unrevealed_or_future failure (exam starting with a matching question).

create or replace function aml._answer_valid(p_qtype text, p_content jsonb, p_answer jsonb) returns boolean
language plpgsql immutable as $$
declare ids text[]; sel text[]; l text[]; r text[]; k text;
begin
  if p_answer is null or jsonb_typeof(p_answer) is distinct from 'object' then return false; end if;
  if p_qtype in ('single','multi','truefalse') then
    if jsonb_typeof(p_answer->'selected') is distinct from 'array' then return false; end if;
    select array_agg(o->>'id') into ids from jsonb_array_elements(p_content->'options') o;
    select array_agg(x) into sel from jsonb_array_elements_text(p_answer->'selected') x;
    if sel is null then return false; end if;
    if p_qtype in ('single','truefalse') and cardinality(sel) <> 1 then return false; end if;
    if cardinality(sel) <> (select count(distinct x) from unnest(sel) x) then return false; end if;
    return sel <@ ids;
  elsif p_qtype = 'matching' then
    if jsonb_typeof(p_answer->'pairs') is distinct from 'object' then return false; end if;
    select array_agg(o->>'id') into l from jsonb_array_elements(p_content->'left') o;
    select array_agg(o->>'id') into r from jsonb_array_elements(p_content->'right') o;
    for k in select jsonb_object_keys(p_answer->'pairs') loop
      if not (k = any(l)) or not ((p_answer->'pairs'->>k) = any(r)) then return false; end if;
    end loop;
    return true;   -- incomplete matching is allowed (graded incorrect)
  elsif p_qtype = 'ordering' then
    if jsonb_typeof(p_answer->'order') is distinct from 'array' then return false; end if;
    select array_agg(o->>'id') into ids from jsonb_array_elements(p_content->'items') o;
    select array_agg(x) into sel from jsonb_array_elements_text(p_answer->'order') x;
    return sel is not null and cardinality(sel) = cardinality(ids) and sel <@ ids and ids <@ sel;
  end if;
  return false;
end $$;

