/**
 * JARVIS AI — review investigation engine.
 *
 * This is the central intelligence module described in the product spec:
 * deep, category-by-category investigation of a single review against
 * Google's actual Maps user-generated content policy, producing a
 * structured, evidence-grounded finding set plus (when warranted) a
 * report draft for a human operator to edit and approve.
 *
 * STATUS: written, not yet run. It needs ANTHROPIC_API_KEY (an Anthropic
 * API key with billing enabled — a Claude Pro/Max subscription does NOT
 * provide this) set as a server-side environment variable, and a
 * Supabase connection to read policy_references / write ai_analysis_records.
 * Until both exist, nothing in this file has been executed against the
 * real API, and no test results should be reported as passing.
 *
 * Hard boundaries enforced by this module's design, not just its prompt:
 * - It only ever reads review content that was already stored on the
 *   case record. It does not fetch, scrape, or poll any Google page.
 * - It never submits anything to Google. Its only output is data saved
 *   to ai_analysis_records for a human to review.
 * - A failed or malformed model response produces analysis_status
 *   'failed' with an error_message. It is never silently replaced with
 *   a fabricated result.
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
}

export interface InvestigationResult {
  classification: Classification;
  evidence_strength_reasoning: string;
  findings: CategoryFinding[]; // empty array is valid and expected for "no_apparent_violation"
  report_draft: string | null; // only non-null for strong/possible classifications
  limitations: string;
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

// ───────────────────────────── Prompt construction ─────────────────────────────

function buildSystemPrompt(policies: PolicyReference[]): string {
  const policyBlock = policies
    .map(
      (p) =>
        `• ${p.category_label} (key: ${p.category_key})\n  Google's own wording: "${p.source_excerpt}"\n  Source: ${p.source_url} (checked ${p.policy_version})`
    )
    .join("\n\n");

  return `You are the investigation engine inside JARVIS AI, an internal tool that helps a review-moderation team decide whether a Google review may genuinely violate Google's Maps user-generated content policy, strongly enough to justify a human operator manually filing a report through Google's own reporting form.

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

HARD RULES:
- A negative rating, harsh criticism, or an unfavorable opinion is NEVER, by itself, a policy violation. Do not flag ordinary dissatisfaction.
- Do not assume a review is fake merely because it is negative or because a business might dispute it.
- Never invent facts: no invented customer identities, transactions, dates, prior interactions, or external information not present in the review text or case metadata you were given.
- Never fabricate or stretch evidence to manufacture a violation. If the evidence genuinely is not there, say so.
- Do not stop at the first possible violation — check all applicable categories before concluding.
- Do not default to "insufficient evidence" without having actually worked through the categories above. That classification must be earned by genuine ambiguity, not used as a shortcut.
- Never state or imply a probability that Google will remove the review. You have no way to know Google's decision. Do not produce a "confidence score" framed as a removal likelihood.
- If you write a report_draft, it must be specific to THIS review's actual wording — never generic boilerplate — and must be factual, calm, and professional. Never use threatening language, never try to manipulate or pressure Google's review team, never exaggerate.

CLASSIFICATION — choose exactly one:
- "strong_potential_violation": direct, clearly quoted evidence strongly supports at least one category, with counterarguments considered and found insufficient to outweigh it.
- "possible_violation_needs_evidence": real indicators exist but evidence is partial, ambiguous, or substantially undercut by a plausible counterargument.
- "insufficient_evidence": you examined the review thoroughly against all categories and genuinely cannot determine either way given what's available — explain exactly what is missing.
- "no_apparent_violation": after genuine, full review, nothing in the text supports any category. This is the correct and expected outcome for most ordinary reviews, including harsh ones.

Only produce a non-null report_draft for "strong_potential_violation" or "possible_violation_needs_evidence". For the other two classifications, report_draft must be null.

Respond ONLY by calling the submit_investigation tool. Do not write prose outside the tool call.`;
}

function buildUserPrompt(review: ReviewCaseInput): string {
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

// Strict tool schema — forces structured, validated output instead of free text.
const SUBMIT_TOOL = {
  name: "submit_investigation",
  description: "Submit the completed policy investigation for this review.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["classification", "evidence_strength_reasoning", "findings", "report_draft", "limitations"],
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
          },
        },
      },
      report_draft: { type: ["string", "null"] },
      limitations: { type: "string" },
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
          tools: [SUBMIT_TOOL],
          tool_choice: { type: "tool", name: "submit_investigation" },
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

/**
 * Runs one investigation. Throws on failure — the caller (the queue worker)
 * is responsible for catching this, writing analysis_status='failed' with
 * the error message to ai_analysis_records, and leaving the case visible
 * in the "Failed or Incomplete Analyses" queue for manual re-analysis.
 * This function never returns a fabricated or partial success.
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

  const system = buildSystemPrompt(policies);
  const user = buildUserPrompt(review);
  const raw = await callClaudeWithRetry(system, user);

  // Validate the model didn't invent quotes that aren't actually in the text.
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
    evidence_strength_reasoning: raw.evidence_strength_reasoning,
    findings,
    report_draft: reportDraft,
    limitations: raw.limitations,
    model: MODEL,
    policy_version: policies[0]?.policy_version ?? "unknown",
  };
}
