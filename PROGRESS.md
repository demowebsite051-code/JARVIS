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

- [ ] **Needs your action:** run the new SQL in `db/schema.sql` in the Supabase SQL Editor (safe to paste the whole file again — every statement is `if not exists`/`create or replace`). Two things are pending there:
  1. The large-batch fix's RPC function (`find_existing_normalized_urls`) — import works today without it via a fallback, this just removes the fallback's lower ceiling on batch size.
  2. The additive reporting-architecture pieces from this update (`review_cases.content_access_source`, the new `report_submission_targets` table) — nothing depends on these yet, they're here so the next stage's code has somewhere real to write to.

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

- No guaranteed-removal language anywhere in the product.
- AI classification must earn "Insufficient Evidence" / "No Apparent Violation" honestly — never forced or skipped for convenience.
- No invented credentials, no fake "connected" status — every integration claim here is backed by an actual verified test.
- No CAPTCHA bypass, no unauthorized browser automation against Google's consumer UI, no fake/coordinated reports, no account spoofing, no scraping or access Google hasn't authorized, no methods designed to evade Google's restrictions.
- **Superseded, kept here for history only:** this file previously said "never automate submitting a report to Google, no exceptions — manual, human-only." That is no longer the product rule. The current rule (below) is: automate everything legitimately possible through Google's own authorized mechanisms; fall back to a human only at the exact step Google's own design requires one.

## Product vision (current, confirmed)

Automatic review scanning → full AI investigation → genuine policy identification → evidence extraction → eligibility decision → **automatic reporting through officially supported methods** → result tracking. Manual submission is the fallback for cases with no supported automated mechanism, not the primary design.

## Full feasibility assessment

A complete, structured feasibility assessment (what can be automated today, what needs client/Google authorization, every reporting mechanism found with sources, architecture options, costs, and a recommended roadmap) lives in `docs/reporting-feasibility-assessment.md`. The summary below is kept for history; the doc is the current reference.

Re-confirmed 2026-12-11, read-only, against the live Supabase project: the RPC function, `content_access_source` column, and `report_submission_targets` table below are **still not applied**. No migration was applied this session either — that stays your call.

## Reporting-automation capability research (sourced 2026-12-10, not assumed)

Before designing the architecture, I checked what Google currently, actually offers — because "automate wherever an official mechanism exists" only means something once that mechanism is identified precisely.

**Submitting a policy-violation report — no automatable mechanism exists today.**
- No Google API accepts "this review violates policy, please remove it" and returns a tracked submission result. I looked for one specifically and found none.
- The closest thing is `flagContentUri` on the Places API (New) `Review` object: *"a link, including a unique content identifier, that lets users notify Google of inappropriate content."* Google's own framing is that **you and your end-users** use this link — it is a deep link into Google's own report-content flow, not a submission endpoint. Opening it still requires a human to act on Google's site. There is no way to "click" it programmatically without it being unauthorized automation against Google's consumer interface — which you've explicitly excluded.
- Google Business Profile's review-flagging ("Report inappropriate reviews on your Business Profile," support.google.com/business/answer/4596773) is UI-only; the Business Profile API has no corresponding endpoint. (The API's `ReviewReply.policyViolation` field only reports why *your own reply* to a review was rejected — unrelated to reporting someone else's review.)
- **Conclusion:** the furthest reporting can be automated today is generating the exact, correct Google report-link for each eligible case and handing it to a human to click. That handoff point is not a gap in this build — it is where Google's own documented design currently stops.

**Retrieving review content — two real paths, both narrower than "any review by URL."**
- **Google Business Profile API** (`accounts.locations.reviews.list`) — real, documented, requires OAuth scope `business.manage`. It only returns reviews for locations the authenticated Google account **verifiably owns or manages** — not an arbitrary review URL a client pastes in. Google's own Business Profile APIs policy page also says: *"you cannot pre-fetch, cache, index, or store any content provided through the Business Profile APIs... except for limited amounts of Content,"* and separately: *"any automatic or programmatic use of Business Profile by agencies or end-clients requires them to use their own Business Profile project."* So this path only works per-client, per-business-they-manage, with its own Google Cloud project and OAuth consent — not one JARVIS-wide integration — and even then, "limited amounts" means we cannot assume unrestricted long-term storage of full review text without checking this further.
- **Google Maps Platform Places API (New)** — Place Details can return up to 5 "most relevant" reviews per place (not a specific review by URL/ID). Its policy explicitly lists reviews among content that **must not** be cached or stored by the developer's backend, with only `place_id` and (for ≤30 days) lat/lng as exceptions. This means Places API reviews can be shown live in a UI, but **cannot legally be written into `review_cases.review_text` for later AI analysis or audit trail** — that would be the kind of storage Google's own policy forbids.
- **Conclusion:** automated review-content retrieval is only legitimately available for businesses the client already manages in Google Business Profile, and only subject to a storage limit I haven't yet gotten Google to define precisely ("limited amounts"). It is not a general solution for "any Google review URL the client pastes in." Fully automated AI investigation of review *content* can only run where this condition is met; everything else stays correctly marked `content_access_status = 'unavailable'` (a column that already exists in the schema) rather than guessing at the text.

**What this means for the architecture:** the pipeline should automate every step it genuinely can — eligibility decision and generating the precise report-link — and should not pretend the final click or unrestricted content retrieval are automatable when Google's own documentation says they aren't. If Google later publishes a true submission API or loosens these terms, the schema below is built so that change slots in without a redesign.

## Schema impact of the above (additive only — nothing deleted or altered)

Per your instruction not to touch existing tables without explaining impact first: **no existing table, column, or constraint is modified or removed.** `manual_reporting_records`, `review_cases.reporting_status`, and everything else from before stays exactly as it was — it remains the correct place to record what actually happened once a human completes the one step Google requires a human for, however the link that human clicked got there.

Two new, purely additive pieces (in `db/schema.sql`, pending the same SQL-Editor step as the other pending migration):
- `review_cases.content_access_source` (new nullable column) — records *which* authorized source retrieved the content when `content_access_status = 'accessible'` (`business_profile_api`, or null for not-yet-attempted/unavailable). Needed because "retrieved legitimately" now has more than one possible source, each with different legal limits.
- `report_submission_targets` (new table) — one row per case where eligibility was decided: records the mechanism found (`places_flag_content_uri`, `business_profile_manual_flag`, or `no_supported_mechanism`), the exact generated Google report URL if one exists, and a status (`awaiting_human_action`, `human_action_recorded`, `not_applicable`). This is the "automatic reporting, up to the point Google requires a human" record; `manual_reporting_records` still tracks what the human actually did and what Google's outcome was.

## Not started yet, and why

Actually wiring Business Profile API retrieval or Places API `flagContentUri` generation requires things only you can authorize: a Google Cloud project with Business Profile API access (Google gates this behind an approval request), billing-enabled Places API credentials, and — critically — **each client business's own OAuth consent and, per Google's policy above, its own Business Profile API project**, since JARVIS can't use one blanket integration across clients. That's a real credential/billing/authorization decision, not a technical one I can safely assume my way through, so I'm stopping here to ask rather than building against APIs I have no real credentials to test against (which would risk claiming something works when it hasn't been verified). Once you have (or want me to help you request) Business Profile API access for a specific pilot client business, I'll build and verify the retrieval + link-generation pipeline against it for real.
