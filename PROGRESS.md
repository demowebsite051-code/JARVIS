# JARVIS AI — Progress Tracker

Honest, running record of what's actually done vs. pending. Updated as milestones complete — not a roadmap, a status log.

## Done

- [x] Visual design — all 8 pages (Dashboard, Bulk Import, All Cases, Case Detail, AI Analysis, Report Management, History, Settings), Slate & Indigo theme, polished typography/colors/status badges. Lives in `design/` (reference only) and as a live Claude artifact.
- [x] Database schema written — `db/schema.sql`, 11 tables, dedup constraints, audit trail, RLS enabled. Not yet applied (next milestone).
- [x] Google Maps policy reference sourced — `policy/google_maps_policy_reference.json`, real excerpts from `support.google.com`, checked 2026-12-09.
- [x] AI investigation engine written — `analysis/investigate.ts`. Never executed (needs `ANTHROPIC_API_KEY`).
- [x] Next.js app scaffolded — `web/`, TypeScript + App Router.
- [x] Supabase SSR client/server/proxy wiring — `web/utils/supabase/*`, `web/proxy.ts`. Verified working.
- [x] Supabase connection verified for real — network reachable, both anon and service-role keys authenticate against the live project (confirmed via direct REST calls, not assumed).
- [x] Repo pushed to GitHub — `https://github.com/demowebsite051-code/JARVIS` (still public; user can switch to private in repo Settings).

## In progress

- [ ] **Apply `db/schema.sql` to the live Supabase project** — written, reviewed, not yet run. Next immediate step.
- [ ] Verify tables exist after applying (via REST API query).
- [ ] Confirm the Next.js app can read/write against the real schema.

## Not started

- [ ] Bulk Import backend: CSV/Excel upload, paste input, URL validation, duplicate detection, DB storage, progress/error handling.
- [ ] All Cases backend (search/filter/sort/pagination against real data).
- [ ] AI Analysis pipeline wired to `analysis/investigate.ts` (needs `ANTHROPIC_API_KEY`).
- [ ] Human approval workflow wired to persistent storage.
- [ ] Report Management / manual reporting-status tracking wired to real data.
- [ ] Dashboard stats replaced with live queries (currently still sample data in the design mockup).
- [ ] History & Activity Logs wired to real `activity_logs`/`status_history` tables.
- [ ] Repo visibility set to private (blocked on this session's side — proxy refuses repo-settings writes; user needs to do this in GitHub Settings → Danger Zone).

## Hard rules still in force (unchanged throughout)

- No automated Google login, submission, scraping, or status-polling — ever. Manual, human-only.
- No guaranteed-removal language anywhere in the product.
- AI classification must earn "Insufficient Evidence" / "No Apparent Violation" honestly — never forced or skipped for convenience.
- No invented credentials, no fake "connected" status — every integration claim here is backed by an actual verified test.
