-- AML learning platform — full rollback. Removes ONLY what the migrations created:
-- every public.aml_* function and the private schema "aml" (including all study data).
-- Back up first if student data must be kept:  pg_dump --schema=aml ...
-- Covers 001–019: the tables/columns/triggers added by 015–017 (aml.sections, exam_attempt_questions.id_map/closed_at/
-- original_outcome, exam_results.original/corrected_at, the new result_corrections columns) live inside "aml" and the new
-- public.aml_admin_* functions match the loop below. To undo ONLY 015–017 and keep the data: rollback/015_017_down.sql.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'aml\_%' loop
    execute format('drop function %s', f.sig);
  end loop;
end $$;
drop schema if exists aml cascade;
