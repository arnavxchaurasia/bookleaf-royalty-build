export type BookStatusKind = "published" | "in_production";

export interface ParsedBookStatus {
  readonly kind: BookStatusKind;
  readonly recognized: boolean;
}

const IN_PRODUCTION_TOKENS = new Set([
  "production",
  "upcoming",
  "draft",
]);

const IN_PRODUCTION_PREFIXES = ["in_production", "in_progress"];

const PUBLISHED_TOKENS = new Set([
  "published",
  "live",
  "active",
  "released",
]);

/**
 * Parses raw book status using whole-word / stage token matching so words like
 * "Reproduction" or "Inactive" do not misfire. Unrecognized values default to
 * "published" with recognized: false.
 */
export function parseBookStatus(raw: string | undefined): ParsedBookStatus {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return { kind: "published", recognized: false };
  }

  const lower = trimmed.toLowerCase();
  const normalized = lower.replace(/[\s-]+/g, "_");
  const words = lower.split(/[^a-z0-9]+/).filter(Boolean);

  if (
    IN_PRODUCTION_PREFIXES.some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix}_`)
    ) ||
    words.some((w) => IN_PRODUCTION_TOKENS.has(w))
  ) {
    return { kind: "in_production", recognized: true };
  }

  if (words.some((w) => PUBLISHED_TOKENS.has(w))) {
    return { kind: "published", recognized: true };
  }

  return { kind: "published", recognized: false };
}
