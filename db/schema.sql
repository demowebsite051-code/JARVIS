-- JARVIS AI — core schema (Supabase / PostgreSQL)
-- Applied to the live Supabase project. Statements below added after that
-- initial apply are additive-only (new tables/columns/functions) — rerun
-- just the new parts in the SQL Editor; `create table if not exists` /
-- `create or replace function` make the whole file safe to paste again.

create extension if not exists "pgcrypto";

-- ───────────────────────────── Businesses ─────────────────────────────
create table if not exists businesses (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  client_agency   text,                 -- which client agency this business belongs to
  google_maps_url text,                 -- business listing URL, if known (reference only, never auto-fetched)
  created_at      timestamptz not null default now()
);

-- ───────────────────────────── Import batches ─────────────────────────────
create table if not exists import_batches (
  id               uuid primary key default gen_random_uuid(),
  source_type      text not null check (source_type in ('paste', 'csv', 'xlsx')),
  submitted_by     text not null,       -- operator identity
  client_agency    text,
  total_rows       integer not null default 0,
  valid_count      integer not null default 0,
  invalid_count    integer not null default 0,
  duplicate_count  integer not null default 0,
  status           text not null default 'processing'
                     check (status in ('processing', 'completed', 'failed')),
  error_message    text,
  created_at       timestamptz not null default now(),
  completed_at     timestamptz
);

-- ───────────────────────────── Review cases ─────────────────────────────
-- One row per unique review URL. Uniqueness on normalized_url prevents
-- accidental duplicate case creation on re-import.
create table if not exists review_cases (
  id                     uuid primary key default gen_random_uuid(),
  batch_id               uuid references import_batches(id),
  business_id            uuid references businesses(id),

  original_submitted_url text not null,   -- exactly as the client/operator submitted it
  normalized_url         text not null,   -- canonicalized for dedupe matching
  looks_like_google_review boolean,       -- URL-shape heuristic only — never asserted as proof content exists

  reviewer_name          text,
  review_rating          integer check (review_rating between 1 and 5),
  review_text            text,            -- only populated if content was actually, legitimately accessible
  review_posted_at       date,
  content_access_status  text not null default 'not_attempted'
                            check (content_access_status in ('accessible', 'unavailable', 'not_attempted')),

  import_status          text not null default 'imported'
                            check (import_status in ('imported', 'invalid', 'duplicate')),
  ai_analysis_status      text not null default 'not_started'
                            check (ai_analysis_status in ('not_started','queued','in_progress','completed','failed')),
  human_approval_status   text not null default 'not_applicable'
                            check (human_approval_status in
                              ('not_applicable','awaiting_approval','approved','rejected','on_hold')),
  reporting_status        text not null default 'not_submitted'
                            check (reporting_status in
                              ('not_submitted','manually_submitted','decision_pending',
                               'confirmed_removed','rejected_not_removed',
                               'further_action_required','appeal_submitted','other')),

  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  unique (normalized_url)
);

create index if not exists idx_review_cases_batch on review_cases(batch_id);
create index if not exists idx_review_cases_business on review_cases(business_id);
create index if not exists idx_review_cases_ai_status on review_cases(ai_analysis_status);
create index if not exists idx_review_cases_approval on review_cases(human_approval_status);
create index if not exists idx_review_cases_reporting on review_cases(reporting_status);

-- Bulk-import duplicate check. A GET request with .in('normalized_url', [...])
-- puts every candidate URL in the request URL/headers, which large batches
-- blow past the gateway's header-size limit. This takes the same list as a
-- POST body instead, so the import pipeline scales to large batches.
create or replace function find_existing_normalized_urls(urls text[])
returns table (id uuid, normalized_url text) as $$
  select id, normalized_url from review_cases where normalized_url = any(urls);
$$ language sql stable;

-- Records which authorized source retrieved review content, when
-- content_access_status = 'accessible'. Added once more than one legitimate
-- retrieval source existed (each with its own usage/storage limits under
-- Google's terms) — see PROGRESS.md, "Reporting-automation capability research".
alter table review_cases add column if not exists content_access_source text;
alter table review_cases drop constraint if exists review_cases_content_access_source_check;
alter table review_cases add constraint review_cases_content_access_source_check
  check (content_access_source is null or content_access_source in ('business_profile_api'));

-- ───────────────────────────── URL validation results ─────────────────────────────
create table if not exists url_validation_results (
  id                      uuid primary key default gen_random_uuid(),
  case_id                 uuid references review_cases(id),
  batch_id                uuid references import_batches(id),
  submitted_url           text not null,
  is_valid_format         boolean not null,
  looks_like_google_review boolean not null,
  rejection_reason        text,            -- populated when invalid: specific, human-readable reason
  validated_at            timestamptz not null default now()
);

-- ───────────────────────────── Duplicate records ─────────────────────────────
create table if not exists duplicate_records (
  id                uuid primary key default gen_random_uuid(),
  submitted_url     text not null,
  batch_id          uuid references import_batches(id),
  existing_case_id  uuid references review_cases(id),  -- the case already in the system
  detected_at       timestamptz not null default now()
);

-- ───────────────────────────── Policy reference (versioned) ─────────────────────────────
-- Stores Google's actual, sourced policy categories, so references can be
-- updated when Google changes its policies without touching code.
create table if not exists policy_references (
  id              uuid primary key default gen_random_uuid(),
  category_key    text not null,         -- stable machine key, e.g. 'fake_engagement'
  category_label  text not null,         -- Google's own label, e.g. 'Fake Engagement'
  source_url      text not null,
  source_excerpt  text not null,         -- short verbatim/near-verbatim excerpt, not a paraphrase
  policy_version  text not null,         -- e.g. '2026-12-09' (date checked)
  date_checked    date not null,
  is_current      boolean not null default true,
  created_at      timestamptz not null default now()
);

create index if not exists idx_policy_refs_current on policy_references(category_key, is_current);

-- ───────────────────────────── AI analysis records ─────────────────────────────
create table if not exists ai_analysis_records (
  id                     uuid primary key default gen_random_uuid(),
  case_id                uuid not null references review_cases(id),
  model                  text not null,          -- e.g. 'claude-sonnet-5-5'
  policy_version         text not null,          -- policy_references.policy_version used for this run
  classification         text not null
                            check (classification in
                              ('strong_potential_violation','possible_violation_needs_evidence',
                               'insufficient_evidence','no_apparent_violation')),
  evidence_strength_reasoning text not null,      -- why this classification, in plain language
  findings               jsonb not null,          -- array of per-category findings (quotes, reasoning, counterarguments, etc.)
  report_draft           text,                    -- only populated for strong/possible classifications
  limitations            text not null,           -- stated limitations of this specific analysis
  analysis_status        text not null default 'completed'
                            check (analysis_status in ('completed','failed')),
  error_message          text,
  superseded             boolean not null default false,  -- true once a newer re-analysis exists
  analyzed_at            timestamptz not null default now()
);

create index if not exists idx_ai_analysis_case on ai_analysis_records(case_id, superseded);

-- ───────────────────────────── Human approval decisions ─────────────────────────────
create table if not exists human_approval_decisions (
  id                   uuid primary key default gen_random_uuid(),
  case_id              uuid not null references review_cases(id),
  analysis_id          uuid references ai_analysis_records(id),
  decision             text not null
                          check (decision in ('approved','rejected','hold','request_reanalysis')),
  operator_id          text not null,
  operator_notes       text,
  edited_report_draft  text,               -- operator's edited version of the AI's draft, if changed
  decided_at           timestamptz not null default now()
);

create index if not exists idx_approval_case on human_approval_decisions(case_id);

-- ───────────────────────────── Manual reporting records ─────────────────────────────
-- Everything here is entered by a human. Nothing here is ever written by
-- automated Google submission or scraping — that does not exist in this system.
create table if not exists manual_reporting_records (
  id                  uuid primary key default gen_random_uuid(),
  case_id             uuid not null references review_cases(id),
  reporting_status    text not null
                         check (reporting_status in
                           ('not_submitted','manually_submitted','decision_pending',
                            'confirmed_removed','rejected_not_removed',
                            'further_action_required','appeal_submitted','other')),
  submitted_at        timestamptz,          -- when the operator manually filed it on Google
  verified_at          timestamptz,          -- when the operator manually verified the outcome
  verified_by          text,
  verification_notes   text,
  evidence_reference   text,                 -- e.g. uploaded screenshot path / confirmation reference, operator-entered
  recorded_at          timestamptz not null default now()
);

create index if not exists idx_reporting_case on manual_reporting_records(case_id);

-- ───────────────────────────── Report submission targets ─────────────────────────────
-- The automated half of reporting: for each case that reaches an eligibility
-- decision, records which Google-documented mechanism (if any) applies, and
-- the exact report link JARVIS generated for it. No row here means a report
-- was submitted — Google's own flagContentUri/review-flagging mechanisms are
-- links a human must still act on; manual_reporting_records is where that
-- human action and its outcome get recorded. See PROGRESS.md for why no
-- stronger automation currently exists.
create table if not exists report_submission_targets (
  id                uuid primary key default gen_random_uuid(),
  case_id           uuid not null references review_cases(id),
  analysis_id       uuid references ai_analysis_records(id),
  mechanism         text not null
                      check (mechanism in
                        ('places_flag_content_uri','business_profile_manual_flag','no_supported_mechanism')),
  generated_url     text,              -- the exact Google-provided report link, if one was generated
  status            text not null default 'awaiting_human_action'
                      check (status in ('awaiting_human_action','human_action_recorded','not_applicable')),
  notes             text,
  created_at        timestamptz not null default now()
);

create index if not exists idx_report_targets_case on report_submission_targets(case_id);

-- ───────────────────────────── Status history (audit trail) ─────────────────────────────
create table if not exists status_history (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references review_cases(id),
  field_changed text not null,       -- e.g. 'human_approval_status', 'reporting_status'
  old_value     text,
  new_value     text not null,
  changed_by    text not null,       -- operator identity, or 'system' for AI-driven changes
  changed_at    timestamptz not null default now()
);

create index if not exists idx_status_history_case on status_history(case_id, changed_at desc);

-- ───────────────────────────── Activity logs ─────────────────────────────
create table if not exists activity_logs (
  id          uuid primary key default gen_random_uuid(),
  event_type  text not null
                check (event_type in ('import','analysis','human_decision','manual_submission','status_update')),
  case_id     uuid references review_cases(id),
  batch_id    uuid references import_batches(id),
  actor       text not null,         -- operator identity or 'system'
  description text not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_activity_logs_created on activity_logs(created_at desc);

-- ───────────────────────────── Row-level security ─────────────────────────────
-- Enable RLS on every table; only server-side code using the service-role
-- key (never shipped to the browser) may write. Authenticated staff may read.
-- Exact policies depend on your auth setup (Supabase Auth roles) — adjust
-- the `authenticated` checks below once operator accounts exist.
alter table businesses enable row level security;
alter table import_batches enable row level security;
alter table review_cases enable row level security;
alter table url_validation_results enable row level security;
alter table duplicate_records enable row level security;
alter table policy_references enable row level security;
alter table ai_analysis_records enable row level security;
alter table human_approval_decisions enable row level security;
alter table manual_reporting_records enable row level security;
alter table report_submission_targets enable row level security;
alter table status_history enable row level security;
alter table activity_logs enable row level security;

-- Example read policy (repeat per table, or generalize once roles are defined):
-- create policy "staff can read review_cases" on review_cases
--   for select using (auth.role() = 'authenticated');
-- Writes are expected to go through server-side API routes using the
-- service-role key, which bypasses RLS by design — so no public write
-- policies are defined here.
