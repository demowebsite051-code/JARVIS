/**
 * JARVIS AI — AI provider abstraction.
 *
 * investigate.ts needs to call a model with a forced tool call and get back
 * structured JSON. This module is the only place that knows HOW that call
 * happens, so the rest of the pipeline never has to care whether a real
 * model answered or not.
 *
 * Two implementations:
 * - AnthropicProvider: the real thing. Used automatically once
 *   ANTHROPIC_API_KEY is configured. Behavior (retry/backoff/timeout/error
 *   handling) is unchanged from the original inline implementation.
 * - MockProvider: used automatically whenever no API key is configured, so
 *   the rest of the pipeline (queue claim, DB writes, Cases/Case Detail
 *   rendering) can be exercised end-to-end without requiring API credits.
 *   It never fabricates a violation — it always returns a deterministic,
 *   loudly-labeled "no_apparent_violation" placeholder, so a mock result
 *   can never be mistaken for, or misused as, a real policy finding.
 *
 * getAiProvider() is the single switch point: callers never check
 * ANTHROPIC_API_KEY themselves.
 */

export interface AiProvider {
  /** Stored verbatim in ai_analysis_records.model — must make real vs test
   *  results distinguishable at the data layer, not just in the UI. */
  readonly name: string;
  readonly isTestMode: boolean;
  callTool(
    systemPrompt: string,
    userPrompt: string,
    tool: Record<string, unknown>,
    maxAttempts?: number
  ): Promise<any>;
}

export class AnalysisError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

const ANTHROPIC_MODEL = "claude-sonnet-5-5";

export class AnthropicProvider implements AiProvider {
  readonly name = ANTHROPIC_MODEL;
  readonly isTestMode = false;

  constructor(private apiKey: string) {}

  async callTool(
    systemPrompt: string,
    userPrompt: string,
    tool: Record<string, unknown>,
    maxAttempts = 4
  ): Promise<any> {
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
            "x-api-key": this.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: ANTHROPIC_MODEL,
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
}

/** Distinct from any real model name on purpose — never a plausible value
 *  for a genuine Anthropic model string, so a downstream bug that forgets
 *  to check isTestMode would still show an obviously-wrong model name. */
export const MOCK_MODEL_LABEL = "mock-test-provider-v1 (TEST MODE — no real AI was called)";

export class MockProvider implements AiProvider {
  readonly name = MOCK_MODEL_LABEL;
  readonly isTestMode = true;

  async callTool(_systemPrompt: string, _userPrompt: string, tool: Record<string, unknown>): Promise<any> {
    const toolName = (tool as any).name;

    if (toolName === "submit_investigation") {
      return {
        classification: "no_apparent_violation",
        confidence_level: "low",
        evidence_strength_reasoning:
          "TEST MODE: no real AI model was called. This is a placeholder result from JARVIS's mock AI provider, used only to exercise the queue/storage/UI pipeline while no ANTHROPIC_API_KEY is configured. It is not a real policy investigation of this review and must never be treated as one.",
        findings: [],
        report_draft: null,
        limitations:
          "TEST MODE — mock provider. No real analysis was performed on this review's actual content. Configure ANTHROPIC_API_KEY and re-run the queue to get a genuine investigation.",
      };
    }

    if (toolName === "submit_verification") {
      return {
        agreement: "confirmed",
        final_classification: "no_apparent_violation",
        final_confidence_level: "low",
        reasoning: "TEST MODE — mock provider. No real verification pass was performed.",
      };
    }

    throw new AnalysisError(`Mock AI provider has no canned response for tool "${toolName}".`, false);
  }
}

/**
 * The single switch point between real and mock AI. ANTHROPIC_API_KEY unset
 * or empty => mock, automatically, so the pipeline can always be exercised
 * without requiring API credits; any non-empty key => the real Anthropic
 * provider. No other code should read ANTHROPIC_API_KEY directly.
 */
export function getAiProvider(): AiProvider {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey && apiKey.trim().length > 0) {
    return new AnthropicProvider(apiKey);
  }
  return new MockProvider();
}
