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

## Done (continued)

- [x] `db/schema.sql` applied to the live Supabase project — all 11 tables confirmed to exist via direct REST query.
- [x] Fixed a real permissions gap found during testing: new tables weren't auto-granted to `service_role` (Postgres error 42501); fixed with explicit `grant` + `alter default privileges` statements, re-verified all 11 tables return HTTP 200.
- [x] Service-role ("admin") Supabase client added — `web/utils/supabase/admin.ts`, server-only, bypasses RLS for backend writes.
- [x] Full round-trip verified through the actual Next.js app (not just curl): a temporary route inserted a row into `businesses`, read it back, and deleted it — confirmed clean afterward (table empty again). Insert → read → delete all succeeded with no errors.
- [x] Confirmed anon key is correctly blocked from reading tables directly (RLS enabled, no public policies yet — intentional; all app data access goes through server-side code with the service-role key).

## In progress

- [ ] Bulk Import backend — starting now.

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
