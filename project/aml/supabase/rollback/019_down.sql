-- Rollback of 019 (practice availability, OPQA-B1): drops the new functions and restores aml_start_practice exactly as
-- defined in 006 (re-introduces the misleading "no_valid_exam" + engine_errors row for an empty «Repasar mis errores»).
-- No data changes. The frontend tolerates the missing RPC (falls back to the start button), so it can stay deployed.
-- The full rollback (001_down.sql) also covers 019: the new public.aml_* function matches its loop.

begin;
drop function if exists public.aml_practice_availability(text, jsonb);
drop function if exists aml._practice_pool(uuid, text, jsonb);

create or replace function public.aml_start_practice(p_mode text, p_filters jsonb default '{}'::jsonb, p_n int default null,
                                                     p_timed boolean default false, p_feedback boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare uid uuid := aml._me(); o record; v_n int; v_max int := coalesce((aml._cfg('practice')->>'max_questions')::int, 40);
  v_ch text;
begin
  if p_mode not in ('review','mistakes','practice') then raise exception 'AML_BAD_REQUEST'; end if;
  if jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) <> 'object' then raise exception 'AML_BAD_REQUEST'; end if;
  perform aml._ensure_student(uid);
  perform pg_advisory_xact_lock(aml._h(0, 'practice/' || uid::text));
  for o in select id from aml.exam_attempts where user_id = uid and mode = p_mode and status in ('not_started','in_progress','paused') for update loop
    perform aml._abandon(o.id);
  end loop;
  v_n := least(v_max, greatest(1, coalesce(p_n, (aml._cfg('practice')->>'default_questions')::int, 12)));
  if p_filters ? 'chapters' and jsonb_array_length(p_filters->'chapters') = 1 then v_ch := p_filters->'chapters'->>0; end if;
  return aml._create_attempt(uid, v_ch, p_mode, v_n, coalesce(p_filters, '{}'::jsonb), p_timed, p_mode <> 'practice' or p_feedback);
end $$;

revoke all on function public.aml_start_practice(text, jsonb, int, boolean, boolean) from public, anon;
grant execute on function public.aml_start_practice(text, jsonb, int, boolean, boolean) to authenticated;
commit;
