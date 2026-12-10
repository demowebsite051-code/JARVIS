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

## Done (continued, real Import UI + Excel + large-batch fix)

- [x] Real Bulk Import UI — `web/app/import/page.tsx`. Replaces 100% of the design mockup's sample data with live state: paste flow and CSV/XLSX upload flow both call the real backend endpoints, show real validation/duplicate/business-creation counts, real per-row invalid-URL samples, real byte-level upload progress (via `XMLHttpRequest`, not faked). "Last Import" card shows "No import has been run yet this session" until a real import completes — no fabricated history. Verified via actual Playwright browser automation (not just curl): screenshots taken, zero console errors.
- [x] `.xlsx`/Excel upload — **implemented.** Resolution to the earlier open item: switched to `node-xlsx` (actively maintained, last published 2026-11, zero dependencies). It bundles SheetJS Community Edition 0.20.3 directly rather than depending on the `xlsx` npm package — SheetJS stopped publishing patches to npm and now only ships patched builds via their own CDN, which is exactly why the plain `xlsx` package has "no fix available" there. 0.20.3 is newer than both CVE fix versions (prototype pollution fixed in 0.19.3, ReDoS fixed in 0.20.2), and `npm audit` confirms 0 vulnerabilities. Verified end-to-end: real `.xlsx` file built and uploaded through the real endpoint, correct rows parsed and imported, corrupted/wrong-extension files rejected with a clean 400 rather than a crash.
- [x] **Found and fixed a real scale bug** (surfaced by testing a 2,000-row CSV, per your Task C instruction to test large batches): the duplicate-check step built a Postgres `.in('normalized_url', [...])` filter as a URL query string; at ~280+ real review URLs in one chunk, the resulting URL (quoting/encoding included) passed ~17KB and the Supabase gateway refused it ("Request headers too large"). Root cause confirmed by direct testing (binary search found the real threshold is between 250 and 280 items for URLs of this shape), not assumed. Fix: added a Postgres function (`find_existing_normalized_urls`, in `db/schema.sql`) and call it via `.rpc()` instead of `.in()`, since an RPC call sends the URL list as a POST body rather than a query string, removing the length ceiling entirely. **This one additive SQL statement still needs to be run in the Supabase SQL Editor** (same pattern as the original schema — I have no way to run DDL myself, only REST reads/writes) — it's the single lines at the bottom of `db/schema.sql`'s `review_cases` section, new since this session. Until it's applied, the code auto-falls-back to the old chunked `.in()` approach (chunk size 100, verified safe) so nothing is broken in the meantime — re-tested the full 2,000-row batch against that fallback and it passed (2,000/2,000 imported, verified in the database, then cleaned up).
- [x] Edge-case testing (Task C) — empty CSV, empty paste, CSV missing required columns, non-CSV/non-XLSX file upload, corrupted `.xlsx`, old-format `.xls`, missing `submittedBy`, missing `businessName`, in-batch duplicates, cross-batch/DB duplicates, multiple businesses, multiple client agencies, 2,000-row large batch — all return correct results, all test data cleaned up afterward, all tables confirmed empty again.

## In progress

- [ ] **Needs your action:** run this in the Supabase SQL Editor to apply the large-batch fix's migration (also at the bottom of the `review_cases` section in `db/schema.sql`):
  ```sql
  create or replace function find_existing_normalized_urls(urls text[])
  returns table (id uuid, normalized_url text) as $$
    select id, normalized_url from review_cases where normalized_url = any(urls);
  $$ language sql stable;
  ```
  Import works today without this (via the fallback above) — this just removes the fallback's lower ceiling on how large a single batch can safely be.

## Not started
- [ ] All Cases backend (search/filter/sort/pagination against real data).
- [ ] AI Analysis pipeline wired to `analysis/investigate.ts` (needs `ANTHROPIC_API_KEY`).
- [ ] Human approval workflow wired to persistent storage.
- [ ] Report Management / manual reporting-status tracking wired to real data.
- [ ] Dashboard stats replaced with live queries (currently still sample data in the design mockup).
- [ ] History & Activity Logs wired to real `activity_logs`/`status_history` tables.
- [ ] Repo visibility set to private (blocked on this session's side — proxy refuses repo-settings writes; user needs to do this in GitHub Settings → Danger Zone).
- [ ] **Next development stage (review retrieval + AI investigation pipeline)** — not started this session; see the open product-direction question below before this goes further.

## Hard rules still in force (unchanged throughout)

- No automated Google login, submission, scraping, or status-polling — ever. Manual, human-only.
- No guaranteed-removal language anywhere in the product.
- AI classification must earn "Insufficient Evidence" / "No Apparent Violation" honestly — never forced or skipped for convenience.
- No invented credentials, no fake "connected" status — every integration claim here is backed by an actual verified test.

## Open question — needs your decision before the next stage

Your original instructions (early in this project) said: *"Never automate submitting a report to Google, never automate logging into any Google account, never scrape or poll Google's pages with scripts or bots. The actual report submission and status-checking is always done manually by a human, inside Google's own website" — no exceptions.* I confirmed I'd follow that throughout, and have.

Your most recent instructions describe the intended end-to-end workflow as including: *"Automatically submits eligible reports wherever an official authorized method exists."*

These two instructions are in tension, and I haven't silently picked one. I've continued with everything in this session that's safe under either reading (real Bulk Import UI, Excel support, the large-batch fix, edge-case testing). I have **not** started building any automated Google-submission capability, and won't, until you tell me explicitly whether the "no exceptions" rule still stands, or whether you're intentionally relaxing it for cases where Google itself offers a real, authorized API (as opposed to scripting their consumer web UI, which the original rule was clearly about). This is exactly the kind of "major architecture decision" / "external action affecting Google reporting accounts" your own autonomous-work rules say I should stop and ask about rather than assume.
