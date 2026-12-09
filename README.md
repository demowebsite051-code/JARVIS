# JARVIS AI — Review Investigation Platform

Internal tool for managing Google review policy-violation investigation and human-controlled reporting for client agencies.

**Status as of this commit: design + preparatory backend artifacts only. No application is running. No database is connected. No AI calls have been made.** See the honest breakdown below before assuming anything here is live.

## What this repository currently contains

### `design/` — visual design mockup (reference only, does not run)
Eight pages (Dashboard, Bulk Import, All Cases, Case Investigation Detail, AI Analysis, Report Management, History & Logs, Settings) built in Claude's Design-canvas tool, in the Slate & Indigo visual language. These `.dc.html` files are a proprietary preview format tied to that tool (they reference a `./support.js` runtime that only exists inside Claude's artifact viewer) — **they will not render if opened directly in a browser or served by a normal web server.** They exist here as a visual/structural reference for rebuilding the real frontend, not as working code.

Live, viewable version of the same design: **https://claude.ai/artifact/UGrLWB96nsomny2xtr4ns9**

Every page in it uses realistic sample data, clearly marked with a "Demonstration data — not live results" pill. No button, filter, table, or form in it is wired to any logic.

### `db/schema.sql` — database schema (not yet applied anywhere)
PostgreSQL/Supabase schema covering: `businesses`, `import_batches`, `review_cases`, `url_validation_results`, `duplicate_records`, `policy_references`, `ai_analysis_records`, `human_approval_decisions`, `manual_reporting_records`, `status_history`, `activity_logs`. Includes unique-URL dedup constraints, audit trails, and RLS enabled (write policies intentionally left for server-side/service-role code). Has never been run against a real database — there is no Supabase project connected yet.

### `policy/google_maps_policy_reference.json` — sourced policy reference
Google's actual, current Maps user-generated-content policy categories, fetched directly from `https://support.google.com/contributionpolicy/answer/7400114` and checked on 2026-12-09. Real excerpts, not invented categories. Versioned so it can be updated without touching analysis code.

### `analysis/investigate.ts` — review investigation engine (written, never executed)
The core prompt and calling logic for Claude-based review investigation: category-by-category analysis, verbatim-quote enforcement, direct-evidence-vs-speculation separation, the four honest classifications, report-draft suppression for non-violations, retry/backoff/timeout handling. **Has not been run once** — there is no `ANTHROPIC_API_KEY` configured anywhere, and this requires a billed Anthropic API key, which is separate from a Claude Pro/Max subscription.

### `.env.example`
Names the three required environment variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`). No real values are, or will be, committed here.

## What does not exist yet
- No actual application (no Next.js/React project, no server, no routes, no build).
- No Supabase project connected.
- No Bulk Import, Cases, or Dashboard pages backed by a real database.
- No AI analysis has ever actually run.
- No human-approval workflow wired to persistent storage.

## Hard rules this project follows throughout
- Google report submission, login, and status-checking are always manual, human actions — never automated, scraped, or scripted.
- No guarantee of review removal is ever stated or implied anywhere in the product.
- The AI investigation must produce "Insufficient Evidence" or "No Apparent Violation" when that's the honest answer — never a forced or fabricated violation.
