-- AML learning platform — 001 schema
-- Additive only. Creates the private schema "aml". Nothing outside "aml" and the
-- public.aml_* functions (later migrations) is touched.
-- Rollback: project/aml/supabase/rollback/001_down.sql

create schema if not exists aml;
revoke all on schema aml from public;
-- The browser never reads aml.* directly: every table has RLS enabled and NO policies,
-- and anon/authenticated get no table privileges. Access is only via SECURITY DEFINER
-- functions public.aml_* that check auth.uid().

-- ---------------------------------------------------------------- reference data
create table aml.source_documents (
  id            text primary key,                -- 'BOE-A-2010-6737@2026-11-25'
  title         text not null,
  version_label text not null,
  sha256        text not null,
  pages         int  not null,
  file_path     text not null,
  active        boolean not null default false,
  created_at    timestamptz not null default now()
);

create table aml.chapters (
  id              text primary key,               -- CH1..CH8, COMP, FINAL
  ord             int  not null unique,
  title           text not null,
  article_range   text not null,
  pdf_page_start  int  not null,
  pdf_page_end    int  not null,
  exam_questions  int  not null check (exam_questions > 0),
  current_share   numeric(4,3) not null check (current_share between 0 and 1),
  stage           text not null,                  -- I-II | III-V | VI-VIII | COMP | FINAL
  pass_total_pct  int  not null default 80 check (pass_total_pct between 1 and 100),
  pass_chapter_pct int not null default 80 check (pass_chapter_pct between 1 and 100)
);

create table aml.topics (
  id          text primary key,                   -- chapter-scoped: CH2:titular_real
  chapter_id  text not null references aml.chapters(id),
  label       text not null
);

create table aml.concepts (
  id          text primary key,                   -- C02-A04-03
  chapter_id  text not null references aml.chapters(id),
  section_id  text,
  article     text not null,
  subsection  text,
  topic_id    text not null references aml.topics(id),
  rule        text not null,
  pdf_pages   int[] not null,
  importance  int not null check (importance between 1 and 3),
  related     text[] not null default '{}'
);
create index on aml.concepts(chapter_id);

create table aml.question_families (
  id          text primary key,                   -- F-<concept_id>
  concept_id  text not null references aml.concepts(id)
);

create table aml.questions (
  id               text primary key,              -- permanent: Q-CH2-0001
  chapter_id       text not null references aml.chapters(id),
  current_version  int  not null,
  active           boolean not null default true, -- admin can disable without deleting
  disabled_reason  text,
  created_at       timestamptz not null default now()
);

create table aml.question_versions (
  question_id        text not null references aml.questions(id),
  version            int  not null,
  source_version     text not null references aml.source_documents(id),
  chapter_id         text not null references aml.chapters(id),
  section_id         text,
  article            text not null,
  subsection         text,
  pdf_pages          int[] not null,
  topic_id           text not null references aml.topics(id),
  extra_topic_ids    text[] not null default '{}',
  concept_id         text not null references aml.concepts(id),
  extra_concept_ids  text[] not null default '{}',
  family_id          text not null references aml.question_families(id),
  qtype              text not null check (qtype in ('single','multi','truefalse','matching','ordering')),
  kind               text not null check (kind in ('theory','practice')),
  difficulty         int  not null check (difficulty between 1 and 5),
  cross_chapter      boolean not null default false,
  required_chapters  text[] not null,
  time_category      text not null,
  time_limit_s       int  not null check (time_limit_s between 10 and 300),
  scenario           text,
  stem               text not null,
  content            jsonb not null,   -- public parts: {"options":[..]} | {"left":[..],"right":[..]} | {"items":[..]}
  correct            jsonb not null,   -- SECRET
  explanation        text not null,    -- SECRET until finalized
  option_explanations jsonb not null default '{}'::jsonb,  -- SECRET until finalized
  source_excerpt     text not null,
  qa_status          text not null check (qa_status in ('PENDING','APPROVED','REQUIRES_REVISION','REJECTED')),
  qa_date            date,
  qa_reviewer        text,
  replaces           text,
  exclusive_with     text[] not null default '{}',  -- questions that must never share an exam with this one (answer leakage)
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  primary key (question_id, version)
);
create index on aml.question_versions(chapter_id, qa_status);
create index on aml.question_versions(family_id);
create index on aml.question_versions(concept_id);

create table aml.question_validation_records (
  id                 bigserial primary key,
  question_id        text not null,
  version            int  not null,
  review_round       int  not null,
  status             text not null check (status in ('APPROVED','REQUIRES_REVISION','REJECTED')),
  independent_answer jsonb,
  matches_proposed   boolean,
  issues             jsonb not null default '[]'::jsonb,
  reviewer           text not null,
  reviewed_at        date not null,
  foreign key (question_id, version) references aml.question_versions(question_id, version)
);
create index on aml.question_validation_records(question_id, version);

create table aml.exam_configurations (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table aml.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------------------------------------------------------------- student data
create table aml.student_settings (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  time_factor  numeric(3,2) not null default 1.00 check (time_factor between 1.00 and 3.00), -- timing accommodation
  is_test_user boolean not null default false,
  created_at   timestamptz not null default now()
);

create table aml.exam_attempts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  chapter_id      text references aml.chapters(id),              -- NULL only for multi-chapter practice
  mode            text not null check (mode in ('exam','review','mistakes','practice')),
  status          text not null check (status in ('not_started','in_progress','paused','completed','passed','failed','abandoned','needs_review')),
  attempt_no      int  not null,                  -- per user+chapter+mode
  seed            bigint not null,
  total           int  not null,
  current_index   int  not null default 0,        -- 0-based position of the next/active question
  timed           boolean not null default true,
  immediate_feedback boolean not null default false,
  time_factor     numeric(3,2) not null default 1.00,
  grading_config  jsonb not null,
  generation_meta jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  last_activity_at timestamptz not null default now(),
  completed_at    timestamptz,
  check (mode <> 'exam' or chapter_id is not null)
);
create unique index exam_attempts_no on aml.exam_attempts(user_id, coalesce(chapter_id, '-'), mode, attempt_no);
-- at most one open formal exam per user (any chapter): prevents parallel exams corrupting progression
create unique index exam_attempts_one_open_exam on aml.exam_attempts(user_id)
  where mode = 'exam' and status in ('not_started','in_progress','paused');
create index on aml.exam_attempts(user_id, chapter_id, mode, created_at desc);

create table aml.exam_attempt_questions (
  attempt_id      uuid not null references aml.exam_attempts(id) on delete cascade,
  position        int  not null,                  -- 0-based
  question_id     text not null,
  version         int  not null,
  option_order    jsonb not null,                 -- display order of option/right/item ids
  is_current_chapter boolean not null,
  selection_category text not null,               -- new | failed_concept | reinforce | previous | fallback_*
  time_limit_s    int  not null,                  -- already multiplied by time_factor (frozen at start)
  state           text not null default 'unseen' check (state in ('unseen','revealed','answered','timed_out')),
  revealed_at     timestamptz,
  deadline_at     timestamptz,
  answered_at     timestamptz,
  answer          jsonb,
  draft           jsonb,
  submit_request_id text,
  is_correct      boolean,
  partial_score   numeric(5,4),
  time_taken_ms   int,
  primary key (attempt_id, position),
  unique (attempt_id, question_id),
  foreign key (question_id, version) references aml.question_versions(question_id, version)
);

create table aml.exam_results (
  attempt_id        uuid primary key references aml.exam_attempts(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,
  chapter_id        text references aml.chapters(id),
  mode              text not null,
  total             int not null,
  correct           int not null,
  incorrect         int not null,
  timed_out         int not null,
  current_total     int not null,
  current_correct   int not null,
  previous_total    int not null,
  previous_correct  int not null,
  pct               numeric(6,3) not null,        -- display only; decisions use integer counts
  current_pct       numeric(6,3),
  previous_pct      numeric(6,3),
  passed            boolean not null,
  classification    text not null,
  total_time_ms     bigint not null,
  verification      jsonb not null,
  created_at        timestamptz not null default now()
);
create index on aml.exam_results(user_id, chapter_id, created_at desc);

create table aml.student_progress (
  user_id         uuid not null references auth.users(id) on delete cascade,
  chapter_id      text not null references aml.chapters(id),
  unlocked_at     timestamptz,
  passed_at       timestamptz,                    -- first pass; never cleared
  best_pct        numeric(6,3),
  best_attempt_id uuid,
  last_pct        numeric(6,3),
  last_attempt_at timestamptz,
  exam_attempts   int not null default 0,
  primary key (user_id, chapter_id)
);

create table aml.student_question_history (
  user_id       uuid not null references auth.users(id) on delete cascade,
  question_id   text not null references aml.questions(id),
  exposures     int not null default 0,
  correct       int not null default 0,
  incorrect     int not null default 0,
  timeouts      int not null default 0,
  consec_correct int not null default 0,
  consec_incorrect int not null default 0,
  total_time_ms bigint not null default 0,
  first_seen_at timestamptz,
  last_seen_at  timestamptz,
  last_correct_at timestamptz,
  last_result   text,                             -- correct | incorrect | timeout
  primary key (user_id, question_id)
);

create table aml.student_concept_mastery (
  user_id        uuid not null references auth.users(id) on delete cascade,
  concept_id     text not null references aml.concepts(id),
  exposures      int not null default 0,
  correct        int not null default 0,
  incorrect      int not null default 0,
  timeouts       int not null default 0,
  consec_correct int not null default 0,
  consec_incorrect int not null default 0,
  total_time_ms  bigint not null default 0,
  ewma           numeric(6,5) not null default 0, -- recency-weighted accuracy (alpha 0.35)
  distinct_correct_questions text[] not null default '{}',
  max_difficulty_correct int not null default 0,
  last_seen_at   timestamptz,
  last_correct_at timestamptz,
  last_correct_question text,
  sr_stage       int not null default -1,         -- -1 never correct; 0..4 -> 1,3,7,14,30 days
  next_review_at timestamptz,
  mastery        numeric(5,2),                    -- 0..100 at last update (NULL = never evaluated)
  primary key (user_id, concept_id)
);
create index on aml.student_concept_mastery(user_id, next_review_at);

create table aml.question_reports (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  version     int not null,
  attempt_id  uuid references aml.exam_attempts(id) on delete set null,
  reason      text not null check (char_length(reason) between 5 and 2000),
  status      text not null default 'open' check (status in ('open','in_review','confirmed_error','dismissed')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  foreign key (question_id, version) references aml.question_versions(question_id, version)
);

create table aml.result_corrections (               -- explicit, audited corrections of past results
  id          bigserial primary key,
  attempt_id  uuid not null references aml.exam_attempts(id),
  question_id text not null,
  reason      text not null,
  before      jsonb not null,
  after       jsonb not null,
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create table aml.engine_errors (
  id         bigserial primary key,
  user_id    uuid,
  context    text not null,
  detail     jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- lock everything down
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'aml' loop
    execute format('alter table aml.%I enable row level security', t.tablename);
    execute format('revoke all on aml.%I from public, anon, authenticated', t.tablename);
  end loop;
end $$;
