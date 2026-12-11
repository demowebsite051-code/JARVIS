# JARVIS — Reporting & Investigation Feasibility Assessment

Sourced 2026-12-11. This is an assessment, not a build — no architecture, schema, or migration changes were made while writing it. Every claim about a Google API or policy below is sourced; where I couldn't confirm something from Google's own pages, that's stated rather than guessed.

**Status labels used throughout:** `VERIFIED` (confirmed from Google's own current docs), `POSSIBLE-UNTESTED` (the capability is real but nothing has actually been run against it yet), `NEEDS GOOGLE APPROVAL`, `NEEDS CLIENT AUTHORIZATION`, `NOT SUPPORTED` (no official mechanism found), `FUTURE` (could change, isn't true today).

## 0. Database/architecture check (requested, Section 8)

Checked directly against the live Supabase project (read-only queries, nothing changed):

| Pending migration | Status |
|---|---|
| `find_existing_normalized_urls` RPC function | **NOT applied** (404) |
| `review_cases.content_access_source` column | **NOT applied** (column does not exist) |
| `report_submission_targets` table | **NOT applied** (404) |

Nothing is broken by this — the import pipeline already falls back gracefully when the RPC is missing, and no code yet reads/writes the other two. No migration was applied in this session; that's your call per your instruction.

The AI investigation engine (`analysis/investigate.ts`) already exists and is more built than it might appear: 21 Google-sourced policy categories, per-category `direct_evidence` / `contextual_indicators` / `alternative_interpretations` / `counterarguments` / `additional_evidence_needed` fields, a hard rule that negative-but-ordinary criticism is never a violation, and — importantly — a **code-level check that rejects the analysis outright if the model's quoted evidence isn't a verbatim substring of the actual review text** (not just a prompt instruction; actually enforced). It has never been executed — no `ANTHROPIC_API_KEY` is set — so nothing about its real-world accuracy is verified yet. It is also currently **single-pass** (one model call does identification + evidence + verification + decision together) with no `confidence_level` field and no second verification pass — both explicit gaps against what you're now asking for in Section 3.

## A. What JARVIS can fully automate today

- Import, URL validation, dedup (in-batch and cross-batch), business matching — `VERIFIED`, tested end-to-end up to 2,000 rows in one batch.
- Running the existing investigation engine against review text JARVIS already has stored — `POSSIBLE-UNTESTED`. The code is written and structurally sound but has never actually called the Anthropic API (no key configured). One credential away from real, verifiable testing.
- Nothing about retrieving review content from Google, or submitting a report to Google, is automatable today — both need the authorizations/approvals in B and C below.

## B. What can be automated with client authorization or specific APIs

**Review-content retrieval — Google Business Profile API** (`accounts.locations.reviews.list`), `NEEDS CLIENT AUTHORIZATION` + `NEEDS GOOGLE APPROVAL`:
- Requires OAuth scope `business.manage`. `VERIFIED`.
- Only returns reviews for a location **the authenticated account verifiably owns or manages** — not an arbitrary review URL a client pastes in. `VERIFIED`. This only works for businesses the client already manages in Google Business Profile.
- Google's Business Profile APIs policy states: *"you cannot pre-fetch, cache, index, or store any content provided through the Business Profile APIs... except for limited amounts of Content."* `VERIFIED` (exact wording), but the actual numeric/time limit for "limited amounts" is **not published anywhere I found** — this needs either a direct question to Google or a conservative, short-retention design until clarified.
- Same policy: *"any automatic or programmatic use of Business Profile by agencies or end-clients requires them to use their own Business Profile project."* `VERIFIED`. This means **no single JARVIS-wide integration** — each client business needs its own Google Cloud project and its own OAuth grant.
- Google's own access process: apply via a contact form, reviewed within **14 days** per Google's FAQ, requires the applicant's email to be an owner/manager on that specific listing. `VERIFIED` (official FAQ).

**Report-link generation — Places API (New) `flagContentUri`**, `NEEDS GOOGLE APPROVAL` (billing) + still `Preview`, not GA:
- A link Google generates per review/photo, described by Google as being for *"you and your end-users"* to use to notify Google of inappropriate content. `VERIFIED`. It is a deep link into Google's own report flow — opening it still requires a human action on Google's site. There is no way to automate that click without it becoming unauthorized browser automation against Google's consumer interface, which is explicitly excluded.
- Status: still **Preview**, not General Availability, as of the most recent release notes I could find. `VERIFIED` as of research date — could change (`FUTURE`), including terms, before GA.
- Needs Google Maps Platform billing: Place Details with the reviews field falls under the "Enterprise + Atmosphere" SKU, priced around $20–25 per 1,000 requests after a free tier of ~1,000/month (exact figures from Google's pricing page; verify live before budgeting). `POSSIBLE-UNTESTED` (sourced pricing, not yet tested against a real account).

## C. Every officially supported reporting submission mechanism (what I found, exhaustively)

| Mechanism | Retrieves content? | Identifies exact review? | Prepares report? | **Submits automatically?** | Returns a result? |
|---|---|---|---|---|---|
| `flagContentUri` (Places API) | No (separate field) | Yes, per-review | Generates the correct link | **No — human must click** | No |
| Business Profile manual "flag review" (support.google.com UI) | N/A | Yes, manually | N/A | **No — fully manual** | No |
| Business Profile API `ReviewReply.policyViolation` | No | N/A | N/A | N/A — this reports why **your own reply** was rejected, not a mechanism for flagging someone else's review | N/A |
| Trusted Copyright Removal Program (bulk legal removal) | No | Yes | Bulk text-file upload | Yes, but **copyright infringement only** — not applicable to harassment/fake-engagement/spam/etc. | Yes, for copyright claims |
| Google legal removal webforms | No | Manually | Per-product webform | **No — webform only, no API** | No |
| Trusted Flagger–style partner program | — | — | — | **Not documented for Google Maps/reviews** (this program model is documented for other Google products; I found no evidence it covers Maps reviews) | — |

**Conclusion:** of every mechanism I found, **zero** complete an automated "submit a policy-violation report and get back a tracked result" for a Maps/Business-Profile review. Exactly one (`flagContentUri`) automates everything up to generating the precise, correct link — the final click is where Google's own design, not any limitation on this build, requires a human.

## D. Any additional legitimate method not yet investigated?

Honestly: I searched specifically for a Trusted Flagger program covering Maps, a legal/content-removal API, and the Business Profile API's 2026 changelog through today's date, looking for anything new. I found nothing beyond what's in table C. Two things I can't fully rule out:
- A private, NDA-gated partner API might exist that isn't publicly documented — I have no way to confirm or deny this without being in such a program.
- Google could add a real submission API at any time (`FUTURE`) — this is exactly why `report_submission_targets` was designed as a mechanism-tagged table rather than hard-coding "no automation exists" into the schema.

## E. Processing 500–1,000 (or more) review links efficiently

Import/validation/dedup is proven fast (2,000 rows in ~4 seconds). The real bottleneck for scale is AI investigation itself — one model call per review, each taking several seconds; running 1,000 of those synchronously in a request/response cycle is exactly the wrong design, and exactly why you're right to ask for queue-based background processing. The schema already has the right shape for this (`ai_analysis_status`: `not_started`/`queued`/`in_progress`/`completed`/`failed`) — what's missing is the actual background worker: pull queued cases, process with bounded concurrency, retry failures with backoff, update status per case, never block on the browser staying open. This needs no Google approval — only `ANTHROPIC_API_KEY` — and should be built regardless of how the reporting-automation question resolves.

## F. High-quality classification, reducing false positives

What's already there: 21 real Google-sourced categories, explicit direct-evidence-vs-inference separation, a hard rule against treating ordinary negative reviews as violations, and code-level rejection of any finding whose quote isn't verbatim in the source text. That's a solid base, not a blank slate.

What's missing against your Section 3 requirements: it's single-pass (no independent second look at its own conclusion), has no `confidence_level` field, and has no evaluation dataset or measured accuracy. Concrete, buildable-now additions: a second verification pass with a deliberately skeptical prompt that re-examines the first pass's proposed category against the review text hunting specifically for false positives; a `confidence_level` field on each finding; and a hand-labeled evaluation set (roughly 30–50 cases: clear violations, strong-but-legitimate criticism, ambiguous cases, abusive words used in a non-violating context, multi-category cases) to actually measure category accuracy and false-positive/negative rate rather than assume it. None of this needs Google credentials — only `ANTHROPIC_API_KEY`.

## G. Required APIs, credentials, approvals, subscriptions, costs

| Item | Needed for | Cost/process |
|---|---|---|
| `ANTHROPIC_API_KEY` (billing-enabled) | Any AI investigation at all | Per-token API pricing; not yet estimated precisely (depends on review length and whether a second verification pass is added) |
| Google Cloud project + Business Profile API access request | Automated retrieval from client-managed listings | Free to apply; ~14-day Google review (sourced) |
| Per-client OAuth consent + client's own Business Profile project | Same, per Google's own policy — not a one-time cost | One-time setup per client business |
| Google Maps Platform billing + Places API (Enterprise+Atmosphere SKU) | `flagContentUri` generation / Places-based retrieval | ~$20–25/1,000 requests after a small free tier (verify live pricing before budgeting) |
| Anything for report *submission* itself | — | **No fee exists because no submission API exists to pay for** |

## H. Realistic architecture options

**Option 1 — Client-authorized retrieval + assisted reporting.** Business Profile API retrieval, but only for businesses the client already manages there; AI investigation on that content; auto-generate the `flagContentUri` report link for eligible cases; a human clicks through; outcome recorded afterward. Real automation up to one human click per eligible case. Limited to client-managed businesses; gated on Google approval + per-client OAuth; the "limited amounts" storage ambiguity needs resolving (ask Google, or default to short retention) before relying on it at scale.

**Option 2 — Client-supplied content, no retrieval API.** The client supplies review text/date/reviewer/business directly (your Section 5 explicitly allows this: CSV columns for `review_text`, date, reviewer info). JARVIS does zero content retrieval — just investigation, eligibility, and report-link generation. Works for **any** business, not only client-managed ones; avoids all Business Profile approval/per-client-project overhead and the unresolved storage-limit question (content didn't come from Google's API, so that policy doesn't apply). Depends entirely on the client having lawfully obtained the text themselves; JARVIS should record `content_access_source = 'client_supplied'` and never claim it independently verified the text against Google.

**Option 3 — Hybrid (recommended target).** Use Option 1 where a client manages the business and has granted access; fall back to Option 2 everywhere else. Both converge on the same investigation → eligibility → report-link-generation pipeline, so this isn't two products — it's one pipeline with two legitimate content-intake paths.

## I. What can be built and tested immediately, no external approval needed

- The background/queued AI-investigation worker (item E) — needs only `ANTHROPIC_API_KEY`.
- The multi-stage verification pass, confidence scoring, and evaluation dataset (item F) — same.
- Option 2's client-supplied-content intake end-to-end (extending CSV import with `review_text`/date/reviewer columns) and the investigation/eligibility pipeline running on it — buildable now; only the live `flagContentUri` *call* itself needs Maps Platform billing, not the steps before it.
- Applying the two already-written additive migrations — ready whenever you say go; not applied without that.

## J. Recommended roadmap

1. **No approval needed.** Get `ANTHROPIC_API_KEY` set, build the background investigation worker, add the second verification pass + confidence scoring, build and run the evaluation dataset, and actually measure accuracy — turning the existing untested engine into a verified one.
2. **No approval needed.** Build Option 2 (client-supplied content) end-to-end — this delivers the deep-investigation + evidence + eligibility + report-link product value for any business, without waiting on Google at all.
3. **Your decision.** Once 1–2 are real and verified, decide whether to pursue Business Profile API access (for Option 1, per-client overhead and all) and/or Places API billing (for `flagContentUri` generation) — I'd recommend doing this once a specific pilot client is identified, rather than requesting broad access speculatively.
4. Once those credentials/approvals are actually granted: build and verify the real retrieval/link-generation against that real access — never claim either works before it's been run for real.

This keeps every step either already-safe-to-build or explicitly gated on a decision that's actually yours to make (credentials, billing, per-client authorization) — nothing here was assumed past what Google's own current documentation supports.
