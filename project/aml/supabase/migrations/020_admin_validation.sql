-- AML learning platform — 020 administration input validation and confirmed-error policy (operational audit 2026-12-02).
-- Create or replace only (additive); no data changes. Rollback: supabase/rollback/020_down.sql.
--   * B-08 aml_admin_set_chapter_thresholds: both thresholds must be integers between 1 and 100 (the table CHECK range);
--     anything else raises AML_BAD_THRESHOLD (Spanish message in the UI) instead of a raw constraint violation.
--   * B-09 aml_admin_set_student: the time factor must be between 1.00 and 3.00 (the student_settings CHECK range) and is
--     rounded to two decimals like the column; anything else raises AML_BAD_TIME_FACTOR. is_test defaults to false when null.
--   * B-21 aml_admin_set_question_active: a question disabled by a confirmed student report («Error confirmado») cannot be
--     reactivated while its current version is the version the error was confirmed on. It can be reactivated once a corrected,
--     re-validated version has been imported (DEPLOYMENT.md §4, the confirm dialog text and the correction workflow of 017).
--     Raises AML_CONFIRMED_ERROR. Deactivation and reactivation of questions without a confirmed error are unchanged.

create or replace function public.aml_admin_set_chapter_thresholds(p_chapter text, p_total int, p_chapter_pct int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  if p_total is null or p_chapter_pct is null or p_total not between 1 and 100 or p_chapter_pct not between 1 and 100 then
    raise exception 'AML_BAD_THRESHOLD' using hint = 'Los umbrales deben ser enteros entre 1 y 100.';
  end if;
  update aml.chapters set pass_total_pct = p_total, pass_chapter_pct = p_chapter_pct where id = p_chapter;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  return jsonb_build_object('ok', true);   -- applies to attempts started afterwards (grading_config is frozen per attempt)
end $$;

create or replace function public.aml_admin_set_student(p_email text, p_time_factor numeric, p_is_test boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v uuid; f numeric(3,2);
begin
  perform aml._admin();
  if p_time_factor is null or round(p_time_factor, 2) not between 1.00 and 3.00 then
    raise exception 'AML_BAD_TIME_FACTOR' using hint = 'El factor de tiempo debe estar entre 1,00 y 3,00.';
  end if;
  f := round(p_time_factor, 2);
  select id into v from auth.users where lower(email) = lower(p_email);
  if v is null then raise exception 'AML_NOT_FOUND'; end if;
  insert into aml.student_settings (user_id, time_factor, is_test_user) values (v, f, coalesce(p_is_test, false))
  on conflict (user_id) do update set time_factor = excluded.time_factor, is_test_user = excluded.is_test_user;
  return jsonb_build_object('ok', true, 'time_factor', f);
end $$;

create or replace function public.aml_admin_set_question_active(p_question_id text, p_active boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare q aml.questions;
begin
  perform aml._admin();
  if p_active is null then raise exception 'AML_BAD_REQUEST'; end if;
  if not p_active and char_length(coalesce(p_reason, '')) < 3 then raise exception 'AML_BAD_REQUEST' using hint = 'Indica el motivo'; end if;
  select * into q from aml.questions where id = p_question_id for update;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  -- a confirmed error keeps the question out of circulation until a corrected version replaces the faulty one
  if p_active and exists (select 1 from aml.question_reports r
                          where r.question_id = q.id and r.status = 'confirmed_error' and r.version >= q.current_version) then
    raise exception 'AML_CONFIRMED_ERROR' using hint = 'Importa una versión corregida y revalidada antes de reactivarla.';
  end if;
  update aml.questions set active = p_active, disabled_reason = case when p_active then null else p_reason end where id = q.id;
  return jsonb_build_object('ok', true, 'active', p_active);
end $$;

-- ------------------------------------------------------------------ privileges (same pattern as 009/010/016/019)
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
