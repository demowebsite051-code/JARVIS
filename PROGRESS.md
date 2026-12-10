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

## Done (continued, Bulk Import backend)

- [x] URL validation — pure, no network calls to Google (shape-only heuristic, per schema's own documented intent). Rejects: malformed URLs, non-Google domains, Google place-search-only links, and shortened links (`goo.gl` etc. — rejected rather than resolved, since resolving means an automated request toward Google). Verified against 10 test cases including every sample row from the Import page mockup.
- [x] URL normalization + duplicate detection — both within a single batch and against everything already in the database. Verified: a repeated URL in one paste is caught as an in-batch duplicate; resubmitting an already-imported URL in a later batch is caught as a cross-batch duplicate, correctly linked to the original case via `duplicate_records.existing_case_id`.
- [x] Business matching — exact (case-insensitive) name + client agency match, or creates a new business. No fuzzy matching (would risk merging distinct businesses).
- [x] Paste import endpoint — `POST /api/import/paste`. Business name is required (no link-detection exists or was invented).
- [x] CSV import endpoint — `POST /api/import/csv`, validates `review_url`/`business_name` columns, 10,000-row cap.
- [x] Full pipeline tested end-to-end against the real database — real inserts into `businesses`, `review_cases`, `import_batches`, `url_validation_results`, `duplicate_records`, `activity_logs`, verified by direct query, then fully deleted afterward (database confirmed empty again).
- [x] `.xlsx`/Excel upload — **intentionally not implemented yet.** The standard `xlsx` npm package has an unpatched high-severity vulnerability (prototype pollution / ReDoS) with no fix on the npm registry; shipping it to parse untrusted uploads wasn't acceptable without discussing the alternative (SheetJS's own patched CDN build, or a different library) with you first. CSV is fully working as an interim path.

## In progress

- [ ] Wire the real Bulk Import UI (paste + CSV upload) into the existing Import.dc.html design, calling these two endpoints instead of showing sample data.
- [ ] Decide on Excel support approach (see note above).

## Not started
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
