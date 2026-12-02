-- Rollback of 020 (administration input validation, confirmed-error reactivation policy): restores the three functions
-- exactly as defined in 008. No data changes. The frontend tolerates the old definitions (client-side validation stays;
-- server rejections then arrive as CHECK constraint violations, shown as «Algún valor está fuera del rango permitido…»),
-- but a question with a confirmed error can again be reactivated directly.
-- The full rollback (001_down.sql) also covers 020: no new functions are introduced.

begin;
create or replace function public.aml_admin_set_chapter_thresholds(p_chapter text, p_total int, p_chapter_pct int)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  update aml.chapters set pass_total_pct = p_total, pass_chapter_pct = p_chapter_pct where id = p_chapter;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  return jsonb_build_object('ok', true);   -- applies to attempts started afterwards (grading_config is frozen per attempt)
end $$;

create or replace function public.aml_admin_set_student(p_email text, p_time_factor numeric, p_is_test boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v uuid;
begin
  perform aml._admin();
  select id into v from auth.users where lower(email) = lower(p_email);
  if v is null then raise exception 'AML_NOT_FOUND'; end if;
  insert into aml.student_settings (user_id, time_factor, is_test_user) values (v, p_time_factor, p_is_test)
  on conflict (user_id) do update set time_factor = excluded.time_factor, is_test_user = excluded.is_test_user;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.aml_admin_set_question_active(p_question_id text, p_active boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform aml._admin();
  if not p_active and char_length(coalesce(p_reason, '')) < 3 then raise exception 'AML_BAD_REQUEST' using hint = 'Indica el motivo'; end if;
  update aml.questions set active = p_active, disabled_reason = case when p_active then null else p_reason end where id = p_question_id;
  if not found then raise exception 'AML_NOT_FOUND'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.aml_admin_set_chapter_thresholds(text, int, int) from public, anon;
grant execute on function public.aml_admin_set_chapter_thresholds(text, int, int) to authenticated;
revoke all on function public.aml_admin_set_student(text, numeric, boolean) from public, anon;
grant execute on function public.aml_admin_set_student(text, numeric, boolean) to authenticated;
revoke all on function public.aml_admin_set_question_active(text, boolean, text) from public, anon;
grant execute on function public.aml_admin_set_question_active(text, boolean, text) to authenticated;
commit;
