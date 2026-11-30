-- AML learning platform — 009 privileges. Run last (and again after adding functions).
-- Internal aml.* functions: nobody but the owner. Public aml_* functions: signed-in users only.

revoke all on all functions in schema aml from public, anon, authenticated;
revoke all on all tables in schema aml from public, anon, authenticated;
revoke all on all sequences in schema aml from public, anon, authenticated;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'aml\_%' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
