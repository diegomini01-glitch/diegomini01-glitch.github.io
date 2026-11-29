-- AML learning platform — full rollback. Removes ONLY what the migrations created:
-- every public.aml_* function and the private schema "aml" (including all study data).
-- Back up first if student data must be kept:  pg_dump --schema=aml ...
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'aml\_%' loop
    execute format('drop function %s', f.sig);
  end loop;
end $$;
drop schema if exists aml cascade;
