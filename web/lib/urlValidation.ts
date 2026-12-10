// Pure, deterministic URL validation for Bulk Import. No network calls are
// made here — ever. "Looks like a Google review" is a URL-shape heuristic
// only, exactly as db/schema.sql documents it: never proof the review
// actually exists or is accessible. Resolving shortened links would mean
// making an automated request toward Google's infrastructure, which this
// project treats as covered by the "never scrape or poll Google" rule —
// so shortened links are rejected, not followed.

export type ValidationResult = {
  isValidFormat: boolean;
  looksLikeGoogleReview: boolean;
  normalizedUrl: string | null;
  rejectionReason: string | null;
};

const GOOGLE_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
  "search.google.com",
]);

const SHORTENER_HOSTS = new Set(["goo.gl", "maps.app.goo.gl", "g.page"]);

// Query params that don't change which review a link points to.
const IGNORED_PARAM_PREFIXES = ["utm_"];
const IGNORED_PARAMS = new Set(["hl", "gl", "entry", "shorturl"]);

export function validateReviewUrl(rawUrl: string): ValidationResult {
  const trimmed = (rawUrl ?? "").trim();

  if (!trimmed) {
    return {
      isValidFormat: false,
      looksLikeGoogleReview: false,
      normalizedUrl: null,
      rejectionReason: "Empty line",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      isValidFormat: false,
      looksLikeGoogleReview: false,
      normalizedUrl: null,
      rejectionReason: "Not a valid URL",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      isValidFormat: false,
      looksLikeGoogleReview: false,
      normalizedUrl: null,
      rejectionReason: "URL must use http or https",
    };
  }

  const host = parsed.hostname.toLowerCase();

  if (SHORTENER_HOSTS.has(host)) {
    return {
      isValidFormat: false,
      looksLikeGoogleReview: false,
      normalizedUrl: null,
      rejectionReason:
        "Shortened links aren't supported — JARVIS never automatically follows a link to resolve it. Paste the full expanded Google review URL instead.",
    };
  }

  if (!GOOGLE_HOSTS.has(host)) {
    return {
      isValidFormat: true,
      looksLikeGoogleReview: false,
      normalizedUrl: normalizeUrl(parsed),
      rejectionReason: "Not a Google review URL",
    };
  }

  const path = parsed.pathname.toLowerCase();
  const hasPlaceholderReviewSignal =
    path.includes("/reviews") ||
    (path.includes("/maps/") && path.includes("/review")) ||
    parsed.searchParams.has("placeid") ||
    parsed.searchParams.has("reviewid");

  // A bare place-search link (e.g. maps.google.com/?q=...) with no review-
  // specific path/query signal isn't a link to a specific review.
  if (!hasPlaceholderReviewSignal) {
    return {
      isValidFormat: true,
      looksLikeGoogleReview: false,
      normalizedUrl: normalizeUrl(parsed),
      rejectionReason: "Not a review-specific link (place search only)",
    };
  }

  return {
    isValidFormat: true,
    looksLikeGoogleReview: true,
    normalizedUrl: normalizeUrl(parsed),
    rejectionReason: null,
  };
}

function normalizeUrl(parsed: URL): string {
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.replace(/\/+$/, "") || "/";

  const keptParams: [string, string][] = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (IGNORED_PARAMS.has(lowerKey)) continue;
    if (IGNORED_PARAM_PREFIXES.some((p) => lowerKey.startsWith(p))) continue;
    keptParams.push([lowerKey, value]);
  }
  keptParams.sort(([a], [b]) => a.localeCompare(b));

  const query = keptParams.length
    ? "?" + keptParams.map(([k, v]) => `${k}=${v}`).join("&")
    : "";

  return `${host}${path}${query}`;
}
