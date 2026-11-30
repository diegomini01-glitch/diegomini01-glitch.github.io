-- AML learning platform — partial rollback of migrations 015, 016 and 017 (keeps all study data of 001–014).
-- Run this file, then RE-APPLY the previous definitions, in this order (all are create-or-replace and idempotent;
-- 010/011/013/014 must follow 005–008 because they supersede some of their functions):
--   005_attempts.sql, 006_api.sql, 007_dashboard.sql, 008_admin.sql, 010_allowlist.sql, 011_import_internal.sql,
--   013_result_links_weakest.sql, 014_answer_shape.sql, 009_grants.sql
-- Verified: the resulting function definitions are identical to a database built from 001–014 only.
-- Notes:
--   * Answers stored after 015 already use the REAL option ids, so nothing needs translating back.
--   * Corrections applied with 017 stay applied (is_correct, exam_results, progress, mastery); only their extra audit
--     columns are removed. Export them first if they must be kept:  select * from aml.result_corrections;
--   * The full rollback (001_down.sql) drops the whole "aml" schema and therefore also everything created here.

begin;

-- 017
drop function if exists public.aml_admin_correct_result(uuid, text, text, bigint);
drop function if exists public.aml_admin_correction_candidates();
drop function if exists public.aml_admin_affected_attempts(text, bigint, text);
drop function if exists public.aml_admin_correction_history(uuid, text);
drop function if exists aml._correct_result(uuid, uuid, text, text, bigint);
drop function if exists aml._unlock_after_pass(uuid, text);
drop function if exists aml._replay_concept(uuid, text);
drop function if exists aml._replay_question(uuid, text);
drop function if exists aml._mastery_fp(aml.student_concept_mastery);
drop function if exists aml._history_fp(aml.student_question_history);
drop function if exists aml._answer_events(uuid);
drop trigger if exists exam_attempt_questions_closed on aml.exam_attempt_questions;
drop function if exists aml._tg_attempt_question_closed();
drop index if exists aml.result_corrections_once;
alter table aml.result_corrections drop column if exists position, drop column if exists report_id,
  drop column if exists original_question, drop column if exists corrected_question, drop column if exists progress_before,
  drop column if exists progress_after, drop column if exists unlocked, drop column if exists mastery;
alter table aml.exam_results drop column if exists original, drop column if exists corrected_at;
alter table aml.exam_attempt_questions drop column if exists original_outcome, drop column if exists closed_at;

-- 016
drop function if exists aml._section_stats(uuid);
drop table if exists aml.sections;

-- 015
drop trigger if exists exam_attempt_questions_id_map on aml.exam_attempt_questions;
drop function if exists aml._tg_attempt_question_id_map();
drop function if exists aml._public_question(text, int, jsonb, jsonb);
drop function if exists aml._correction(text, int, jsonb);
drop function if exists aml._answer_map(text, jsonb, jsonb, boolean);
drop function if exists aml._tok_list(jsonb, text, jsonb);
drop function if exists aml._tok(jsonb, text, text);
drop function if exists aml._untok(jsonb, text, text);
drop function if exists aml._new_id_map(jsonb);
-- drafts saved after 015 are stored with real ids, as before; id_map is simply dropped
alter table aml.exam_attempt_questions drop column if exists id_map;

commit;
