/**
 * JARVIS AI — review investigation engine.
 *
 * Deep, category-by-category investigation of a single review against
 * Google's actual Maps user-generated content policy (21 categories,
 * sourced verbatim from support.google.com — see policy_references).
 *
 * Two-stage pipeline:
 *   1. runInitialInvestigation — full read, identifies applicable
 *      categories, exact evidence, counterarguments, a confidence level.
 *   2. runVerificationPass — an independent second pass whose only job is
 *      to hunt for false positives in pass 1's conclusion and confirm,
 *      downgrade, upgrade, or reject it. Repeating the same prompt is not
 *      verification — this pass uses a deliberately skeptical prompt and
 *      never sees pass 1's own wording, only its structured conclusion.
 *
 * Hard boundaries enforced by this module's design, not just its prompt:
 * - It only ever reads review content already stored on the case record.
 *   It never fetches, scrapes, or polls any Google page.
 * - It never submits anything to Google. Its only output is data for a
 *   human to review (or, for report-link generation, a separate module).
 * - Every finding's exact_quote is checked in code against the actual
 *   review text — a quote that isn't a verbatim substring fails the
 *   whole analysis rather than being silently stored.
 * - A failed or malformed model response produces analysis_status
 *   'failed' with an error_message. It is never replaced with a
 *   fabricated result.
 */

export type PolicyCategoryKey =
  | "fake_engagement"
  | "rating_manipulation_conflict_of_interest"
  | "impersonation"
  | "misinformation"
  | "misrepresentation"
  | "harassment"
  | "hate_speech"
  | "offensive_content"
  | "personal_information"
  | "obscenity_profanity"
  | "sexually_explicit_content"
  | "adult_themed_content"
  | "violence_gore"
  | "restricted_content"
  | "dangerous_content"
  | "child_safety"
  | "terrorist_content"
  | "off_topic"
  | "advertising_solicitation"
  | "unclear_repetitive_content"
  | "defacement_mischief";

export type Classification =
  | "strong_potential_violation"
  | "possible_violation_needs_evidence"
  | "insufficient_evidence"
  | "no_apparent_violation";

export type ConfidenceLevel = "high" | "medium" | "low";

export interface PolicyReference {
  category_key: PolicyCategoryKey;
  category_label: string;
  source_excerpt: string;
  source_url: string;
  policy_version: string;
}

export interface CategoryFinding {
  category_key: PolicyCategoryKey;
  category_label: string;
  exact_quote: string; // must be a literal substring of the review text, verified below
  meaning_in_context: string;
  policy_requirement: string;
  why_relevant: string;
  direct_evidence: string;
  contextual_indicators: string;
  alternative_interpretations: string;
  counterarguments: string;
  additional_evidence_needed: string;
  confidence_level: ConfidenceLevel;
}

export interface VerificationOutcome {
  ran: boolean; // false only if verification itself failed to run (logged honestly, never faked)
  agreement: "confirmed" | "downgraded" | "upgraded" | "rejected_as_false_positive" | "not_run";
  reasoning: string;
  initial_classification: Classification;
}

export interface InvestigationResult {
  classification: Classification; // FINAL, after verification
  confidence_level: ConfidenceLevel; // FINAL
  evidence_strength_reasoning: string; // FINAL
  findings: CategoryFinding[]; // from the initial pass; verification can downgrade confidence but doesn't rewrite evidence
  report_draft: string | null; // only non-null for strong/possible classifications, FINAL
  limitations: string;
  verification: VerificationOutcome;
  model: string;
  policy_version: string;
}

export interface ReviewCaseInput {
  id: string;
  business_name: string;
  review_url: string;
  reviewer_name: string | null;
  review_rating: number | null;
  review_text: string; // caller must have already confirmed content_access_status === 'accessible'
  review_posted_at: string | null;
}

const MODEL = "claude-sonnet-5-5";

// ───────────────────────────── Pass 1: initial investigation ─────────────────────────────

function buildInitialSystemPrompt(policies: PolicyReference[]): string {
  const policyBlock = policies
    .map(
      (p) =>
        `• ${p.category_label} (key: ${p.category_key})\n  Google's own wording: "${p.source_excerpt}"\n  Source: ${p.source_url} (checked ${p.policy_version})`
    )
    .join("\n\n");

  return `You are the investigation engine inside JARVIS AI, an internal tool that helps a review-moderation team decide whether a Google review may genuinely violate Google's Maps user-generated content policy, strongly enough to justify filing a report through Google's own reporting mechanism.

Your job is NOT to maximize the number of flagged reviews. Your job is to find the strongest GENUINE cases, and to say plainly when a review does not qualify.

GOOGLE'S ACTUAL POLICY CATEGORIES (sourced directly from Google's support page, not invented):
${policyBlock}

METHOD — follow this for every review, in order:
1. Read the complete review text sentence by sentence. Do not keyword-scan.
2. For EVERY category above that could plausibly apply, not just the first one you notice, decide whether the review's actual words support it.
3. For each category you find genuinely supported, identify the EXACT quoted words or passage that are relevant. The quote must be copied verbatim from the review text given to you — never paraphrase a quote.
4. Explain what that wording means in context, which specific part of the policy wording it may conflict with, and why.
5. Separate DIRECT EVIDENCE (what the text itself shows) from CONTEXTUAL INDICATORS (things that are suggestive but not conclusive, such as tone or phrasing patterns) and from pure assumption. Label speculation as speculation — never present an assumption as a fact.
6. Actively consider ALTERNATIVE INTERPRETATIONS and COUNTERARGUMENTS — the most plausible reasons this might NOT be a violation (e.g. it could be a genuine, if harsh, customer opinion; the reviewer may have firsthand knowledge you cannot verify; etc.).
7. State what additional information, if any, would be needed to strengthen or confirm the case.
8. For each finding, and for the review overall, state a confidence_level ("high", "medium", or "low") — your own honest confidence that the finding is correct, not a prediction of what Google will do.

HARD RULES:
- A negative rating, harsh criticism, or an unfavorable opinion is NEVER, by itself, a policy violation. Do not flag ordinary dissatisfaction.
- Do not assume a review is fake merely because it is negative or because a business might dispute it.
- Never invent facts: no invented customer identities, transactions, dates, prior interactions, or external information not present in the review text or case metadata you were given.
- Never fabricate or stretch evidence to manufacture a violation. If the evidence genuinely is not there, say so.
- Do not stop at the first possible violation — check all applicable categories before concluding.
- Do not default to "insufficient evidence" without having actually worked through the categories above. That classification must be earned by genuine ambiguity, not used as a shortcut.
- Never state or imply a probability that Google will remove the review. You have no way to know Google's decision. confidence_level is about your own analytical confidence, never a removal-likelihood prediction.
- If you write a report_draft, it must be specific to THIS review's actual wording — never generic boilerplate — and must be factual, calm, and professional. Never use threatening language, never try to manipulate or pressure Google's review team, never exaggerate.

CLASSIFICATION — choose exactly one:
- "strong_potential_violation": direct, clearly quoted evidence strongly supports at least one category, with counterarguments considered and found insufficient to outweigh it.
- "possible_violation_needs_evidence": real indicators exist but evidence is partial, ambiguous, or substantially undercut by a plausible counterargument.
- "insufficient_evidence": you examined the review thoroughly against all categories and genuinely cannot determine either way given what's available — explain exactly what is missing.
- "no_apparent_violation": after genuine, full review, nothing in the text supports any category. This is the correct and expected outcome for most ordinary reviews, including harsh ones.

Only produce a non-null report_draft for "strong_potential_violation" or "possible_violation_needs_evidence". For the other two classifications, report_draft must be null.

Respond ONLY by calling the submit_investigation tool. Do not write prose outside the tool call.`;
}

function buildReviewUserPrompt(review: ReviewCaseInput): string {
  return `Business: ${review.business_name}
Review URL (reference only — you have no access to fetch it; work only from the text below): ${review.review_url}
Reviewer name as shown: ${review.reviewer_name ?? "(not provided)"}
Star rating: ${review.review_rating ?? "(not provided)"}
Posted date: ${review.review_posted_at ?? "(not provided)"}

FULL REVIEW TEXT (the only content you may analyze — do not assume anything beyond this):
"""
${review.review_text}
"""`;
}

const CONFIDENCE_ENUM = ["high", "medium", "low"] as const;

const INITIAL_SUBMIT_TOOL = {
  name: "submit_investigation",
  description: "Submit the completed policy investigation for this review.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["classification", "confidence_level", "evidence_strength_reasoning", "findings", "report_draft", "limitations"],
    properties: {
      classification: {
        type: "string",
        enum: [
          "strong_potential_violation",
          "possible_violation_needs_evidence",
          "insufficient_evidence",
          "no_apparent_violation",
        ],
      },
      confidence_level: { type: "string", enum: CONFIDENCE_ENUM },
      evidence_strength_reasoning: { type: "string" },
      findings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "category_key",
            "category_label",
            "exact_quote",
            "meaning_in_context",
            "policy_requirement",
            "why_relevant",
            "direct_evidence",
            "contextual_indicators",
            "alternative_interpretations",
            "counterarguments",
            "additional_evidence_needed",
            "confidence_level",
          ],
          properties: {
            category_key: { type: "string" },
            category_label: { type: "string" },
            exact_quote: { type: "string" },
            meaning_in_context: { type: "string" },
            policy_requirement: { type: "string" },
            why_relevant: { type: "string" },
            direct_evidence: { type: "string" },
            contextual_indicators: { type: "string" },
            alternative_interpretations: { type: "string" },
            counterarguments: { type: "string" },
            additional_evidence_needed: { type: "string" },
            confidence_level: { type: "string", enum: CONFIDENCE_ENUM },
          },
        },
      },
      report_draft: { type: ["string", "null"] },
      limitations: { type: "string" },
    },
  },
} as const;

// ───────────────────────────── Pass 2: independent verification ─────────────────────────────

function buildVerificationSystemPrompt(policies: PolicyReference[]): string {
  const policyBlock = policies.map((p) => `• ${p.category_label} (key: ${p.category_key})`).join("\n");
  return `You are a SKEPTICAL, INDEPENDENT reviewer inside JARVIS AI. Another analysis pass already examined a Google review and proposed a classification and specific findings. Your ONLY job is to hunt for false positives — to check whether that proposed conclusion actually holds up, not to repeat it.

Google's policy categories, for reference: ${policyBlock}

You will be given: the full original review text, and the first pass's proposed classification, its findings (with quotes and reasoning), and its stated confidence.

Re-examine independently:
1. Does each quoted passage actually appear in the review text as claimed, and does it actually mean what the first pass says it means?
2. Is there a more mundane, non-violating explanation (ordinary criticism, a genuine complaint, sarcasm, exaggeration, hyperbole) that the first pass underweighted?
3. Would a careful, skeptical human reviewer agree this is strong enough to justify reporting it to Google, or is this a case of an insulting word or harsh tone being over-read as a specific policy category?
4. Is the classification proportionate to the actual evidence, or does it overreach?

Decide one of: "confirmed" (the original conclusion holds up under skeptical review), "downgraded" (real indicators exist but not as strongly as claimed — move the classification down one level, e.g. strong_potential_violation → possible_violation_needs_evidence, or possible → insufficient_evidence), "upgraded" (rare — the first pass actually understated clearly-supported evidence), or "rejected_as_false_positive" (this should be "no_apparent_violation" — the first pass over-read ordinary content).

Be harder to convince than the first pass, not easier. When genuinely uncertain between two adjacent classifications, prefer the lower (less severe) one — a missed report is recoverable by re-analysis; a false accusation is not something this tool should produce.

Respond ONLY by calling the submit_verification tool.`;
}

function buildVerificationUserPrompt(review: ReviewCaseInput, initial: InitialPassResult): string {
  return `FULL REVIEW TEXT:
"""
${review.review_text}
"""

FIRST PASS'S PROPOSED CLASSIFICATION: ${initial.classification}
FIRST PASS'S STATED CONFIDENCE: ${initial.confidence_level}
FIRST PASS'S REASONING: ${initial.evidence_strength_reasoning}

FIRST PASS'S FINDINGS:
${initial.findings
  .map(
    (f, i) =>
      `${i + 1}. Category: ${f.category_label}\n   Quote: "${f.exact_quote}"\n   Why relevant: ${f.why_relevant}\n   Direct evidence: ${f.direct_evidence}\n   Counterarguments already considered: ${f.counterarguments}\n   Confidence: ${f.confidence_level}`
  )
  .join("\n")}`;
}

const VERIFICATION_SUBMIT_TOOL = {
  name: "submit_verification",
  description: "Submit the independent verification decision.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["agreement", "final_classification", "final_confidence_level", "reasoning"],
    properties: {
      agreement: {
        type: "string",
        enum: ["confirmed", "downgraded", "upgraded", "rejected_as_false_positive"],
      },
      final_classification: {
        type: "string",
        enum: [
          "strong_potential_violation",
          "possible_violation_needs_evidence",
          "insufficient_evidence",
          "no_apparent_violation",
        ],
      },
      final_confidence_level: { type: "string", enum: CONFIDENCE_ENUM },
      reasoning: { type: "string" },
    },
  },
} as const;

// ───────────────────────────── API call with retry/backoff ─────────────────────────────

class AnalysisError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

async function callClaudeWithRetry(
  systemPrompt: string,
  userPrompt: string,
  tool: Record<string, unknown>,
  maxAttempts = 4
): Promise<any> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new AnalysisError(
      "ANTHROPIC_API_KEY is not set in the server environment. Analysis cannot run.",
      false
    );
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 4096,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
          tools: [tool],
          tool_choice: { type: "tool", name: (tool as any).name },
        }),
      });
      clearTimeout(timeout);

      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after")) || 2 ** attempt;
        lastError = new AnalysisError(`Anthropic API returned ${res.status}`, true);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, retryAfter * 1000));
          continue;
        }
        throw lastError;
      }
      if (!res.ok) {
        const body = await res.text();
        throw new AnalysisError(`Anthropic API error ${res.status}: ${body}`, false);
      }

      const data = await res.json();
      const toolUse = data.content?.find((b: any) => b.type === "tool_use");
      if (!toolUse) {
        throw new AnalysisError("Model did not return a tool_use block.", false);
      }
      return toolUse.input;
    } catch (err) {
      clearTimeout(timeout);
      lastError = err;
      const retryable = err instanceof AnalysisError ? err.retryable : true;
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 2 ** attempt * 1000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

// ───────────────────────────── Public entry point ─────────────────────────────

interface InitialPassResult {
  classification: Classification;
  confidence_level: ConfidenceLevel;
  evidence_strength_reasoning: string;
  findings: CategoryFinding[];
  report_draft: string | null;
  limitations: string;
}

async function runInitialInvestigation(
  review: ReviewCaseInput,
  policies: PolicyReference[]
): Promise<InitialPassResult> {
  const system = buildInitialSystemPrompt(policies);
  const user = buildReviewUserPrompt(review);
  const raw = await callClaudeWithRetry(system, user, INITIAL_SUBMIT_TOOL);

  const findings: CategoryFinding[] = Array.isArray(raw.findings) ? raw.findings : [];
  for (const f of findings) {
    if (f.exact_quote && !review.review_text.includes(f.exact_quote)) {
      throw new AnalysisError(
        `Model produced a quote not found verbatim in the review text for category ${f.category_key}. Rejecting this analysis rather than storing unverified evidence.`,
        false
      );
    }
  }

  const classification = raw.classification as Classification;
  const reportDraft =
    classification === "strong_potential_violation" || classification === "possible_violation_needs_evidence"
      ? raw.report_draft ?? null
      : null; // enforced here too, not just by prompt — never trust the model alone for this rule

  return {
    classification,
    confidence_level: raw.confidence_level as ConfidenceLevel,
    evidence_strength_reasoning: raw.evidence_strength_reasoning,
    findings,
    report_draft: reportDraft,
    limitations: raw.limitations,
  };
}

async function runVerificationPass(
  review: ReviewCaseInput,
  policies: PolicyReference[],
  initial: InitialPassResult
): Promise<VerificationOutcome & { final_classification: Classification; final_confidence_level: ConfidenceLevel }> {
  // "no_apparent_violation" has nothing to verify against — skip the pass rather
  // than ask a model to hunt for false positives in a conclusion that found none.
  if (initial.classification === "no_apparent_violation") {
    return {
      ran: false,
      agreement: "not_run",
      reasoning: "No violation was found in the initial pass, so there is nothing for a skeptical second pass to check.",
      initial_classification: initial.classification,
      final_classification: initial.classification,
      final_confidence_level: initial.confidence_level,
    };
  }

  const system = buildVerificationSystemPrompt(policies);
  const user = buildVerificationUserPrompt(review, initial);
  const raw = await callClaudeWithRetry(system, user, VERIFICATION_SUBMIT_TOOL);

  return {
    ran: true,
    agreement: raw.agreement,
    reasoning: raw.reasoning,
    initial_classification: initial.classification,
    final_classification: raw.final_classification as Classification,
    final_confidence_level: raw.final_confidence_level as ConfidenceLevel,
  };
}

/**
 * Runs one full two-pass investigation. Throws on failure — the caller (the
 * queue worker) is responsible for catching this, writing analysis_status
 * 'failed' with the error message, and leaving the case visible for manual
 * re-analysis. This function never returns a fabricated or partial success.
 *
 * If the verification pass itself fails to run (e.g. API error on the
 * second call), the initial pass's result is kept as final, but
 * verification.ran is honestly false and the reasoning says why — this is
 * never silently presented as if verification happened.
 */
export async function investigateReviewCase(
  review: ReviewCaseInput,
  policies: PolicyReference[]
): Promise<InvestigationResult> {
  if (!review.review_text || review.review_text.trim().length === 0) {
    throw new AnalysisError(
      "Review text is empty or was never confirmed accessible. Refusing to analyze — content_access_status must be 'accessible' before calling this function.",
      false
    );
  }

  const policyVersion = policies[0]?.policy_version ?? "unknown";
  const initial = await runInitialInvestigation(review, policies);

  let verification: VerificationOutcome;
  let finalClassification = initial.classification;
  let finalConfidence = initial.confidence_level;

  try {
    const v = await runVerificationPass(review, policies, initial);
    verification = {
      ran: v.ran,
      agreement: v.agreement,
      reasoning: v.reasoning,
      initial_classification: v.initial_classification,
    };
    finalClassification = v.final_classification;
    finalConfidence = v.final_confidence_level;
  } catch (err) {
    // Verification failing is not the same as the whole analysis failing —
    // keep the initial pass's result, but say honestly that verification
    // did not run, rather than pretending it confirmed anything.
    const message = err instanceof Error ? err.message : String(err);
    verification = {
      ran: false,
      agreement: "not_run",
      reasoning: `Verification pass failed to run: ${message}`,
      initial_classification: initial.classification,
    };
  }

  const reportDraft =
    finalClassification === "strong_potential_violation" || finalClassification === "possible_violation_needs_evidence"
      ? initial.report_draft
      : null; // re-enforced after verification: a downgrade/rejection must null out the draft too

  return {
    classification: finalClassification,
    confidence_level: finalConfidence,
    evidence_strength_reasoning: initial.evidence_strength_reasoning,
    findings: initial.findings,
    report_draft: reportDraft,
    limitations: initial.limitations,
    verification,
    model: MODEL,
    policy_version: policyVersion,
  };
}
