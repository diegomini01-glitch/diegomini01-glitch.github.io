-- AML learning platform — 010 access allowlist (Google sign-in is open at the Auth level; data access is not).
-- Only verified e-mail addresses listed here can use any aml_* function. Roles: student | admin.

create table if not exists aml.allowed_users (
  email      text primary key check (email = lower(email)),
  role       text not null default 'student' check (role in ('student', 'admin')),
  note       text,
  created_at timestamptz not null default now()
);
alter table aml.allowed_users enable row level security;
revoke all on aml.allowed_users from public, anon, authenticated;

-- Signed-in user, verified e-mail, present in the allowlist — otherwise no access at all.
create or replace function aml._me() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid(); ok boolean;
begin
  if u is null then raise exception 'AML_AUTH' using hint = 'Sesión no válida'; end if;
  select exists (select 1 from auth.users au join aml.allowed_users a on a.email = lower(au.email)
                 where au.id = u and au.email_confirmed_at is not null) into ok;
  if not ok then raise exception 'AML_NOT_ALLOWED' using hint = 'Esta cuenta no tiene acceso'; end if;
  return u;
end $$;

create or replace function aml._admin() returns uuid language plpgsql stable as $$
declare uid uuid := aml._me();
begin
  if not exists (select 1 from auth.users au join aml.allowed_users a on a.email = lower(au.email)
                 where au.id = uid and a.role = 'admin') then
    raise exception 'AML_FORBIDDEN' using hint = 'Acceso restringido';
  end if;
  return uid;
end $$;

create or replace function public.aml_is_admin()
returns boolean language sql security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from auth.users au join aml.allowed_users a on a.email = lower(au.email)
                 where au.id = auth.uid() and a.role = 'admin' and au.email_confirmed_at is not null) $$;

-- lets the frontend show a clear "no access" screen instead of failing on every call
create or replace function public.aml_whoami()
returns jsonb language sql security definer set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('allowed', a.email is not null and au.email_confirmed_at is not null, 'role', a.role, 'email', au.email)
  from auth.users au left join aml.allowed_users a on a.email = lower(au.email) where au.id = auth.uid() $$;

create or replace function public.aml_admin_allow_email(p_email text, p_role text default 'student', p_allow boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare me uuid := aml._admin();
begin
  if p_allow then
    insert into aml.allowed_users (email, role) values (lower(trim(p_email)), p_role)
    on conflict (email) do update set role = excluded.role;
  else
    if lower(trim(p_email)) = (select lower(email) from auth.users where id = me) then
      raise exception 'AML_BAD_REQUEST' using hint = 'No puedes retirarte el acceso a ti mismo';
    end if;
    delete from aml.allowed_users where email = lower(trim(p_email));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_admin_allowed()
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  return coalesce((select jsonb_agg(jsonb_build_object('email', email, 'role', role, 'created_at', created_at) order by role, email) from aml.allowed_users), '[]'::jsonb);
end $$;

-- legacy table from 001 is no longer used for authorisation (kept for reversibility)
comment on table aml.admins is 'Deprecated by aml.allowed_users (role = admin) in 010.';

-- re-apply privileges for the new functions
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
