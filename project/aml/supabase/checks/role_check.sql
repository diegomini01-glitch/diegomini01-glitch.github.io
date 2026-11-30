-- Live role/access check (student, non-allowlisted account). Everything runs in one transaction and is ROLLED BACK.
-- Run via the Supabase SQL editor or Management API. Expected: no line ends in "ALLOWED (BAD)".
begin;
-- throwaway student, only inside this transaction (rolled back at the end)
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000c0de', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'rolecheck-student@example.invalid', now(), now(), now());
insert into aml.allowed_users (email, role) values ('rolecheck-student@example.invalid', 'student');
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000bad0', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'rolecheck-stranger@example.invalid', now(), now(), now());
create temp table _rc (k text, v text) on commit drop;
grant all on _rc to authenticated;
set local role authenticated;
-- student
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c0de","role":"authenticated"}', true);
insert into _rc select 'student whoami', public.aml_whoami()::text;
insert into _rc select 'student is_admin', public.aml_is_admin()::text;
insert into _rc select 'student dashboard chapters', jsonb_array_length(public.aml_dashboard()->'chapters')::text;
do $$ begin perform public.aml_admin_overview(); insert into _rc values ('student admin_overview', 'ALLOWED (BAD)');
     exception when others then insert into _rc values ('student admin_overview', sqlerrm); end $$;
do $$ begin perform public.aml_admin_allow_email('x@example.invalid', 'admin', true); insert into _rc values ('student grant admin', 'ALLOWED (BAD)');
     exception when others then insert into _rc values ('student grant admin', sqlerrm); end $$;
do $$ begin perform public.aml_start_exam('CH2', false); insert into _rc values ('student start locked CH2', 'ALLOWED (BAD)');
     exception when others then insert into _rc values ('student start locked CH2', sqlerrm); end $$;
insert into _rc select 'student start CH1 total', (public.aml_start_exam('CH1', false)->>'total');
do $$ begin perform 1 from aml.question_versions limit 1; insert into _rc values ('student read answer table', 'ALLOWED (BAD)');
     exception when others then insert into _rc values ('student read answer table', sqlerrm); end $$;
-- stranger (signed in with Google but not allowlisted)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000bad0","role":"authenticated"}', true);
insert into _rc select 'stranger whoami', public.aml_whoami()::text;
do $$ begin perform public.aml_dashboard(); insert into _rc values ('stranger dashboard', 'ALLOWED (BAD)');
     exception when others then insert into _rc values ('stranger dashboard', sqlerrm); end $$;
reset role;
select k, v from _rc;
rollback;
