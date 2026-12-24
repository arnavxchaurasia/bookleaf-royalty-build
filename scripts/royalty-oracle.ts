import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// <N8N_MATH_START>
export type StatusBadge = "GREEN" | "YELLOW" | "RED" | "NA";
export type AuthorPayoutStatus = "fully_paid" | "pending" | "overdue";

export interface RoyaltyConfig {
  overdue_days: number;
  payout_cycle: string;
  settlement_window_days: number;
  min_payout_threshold: number;
}

export const DEFAULT_CONFIG: RoyaltyConfig = {
  overdue_days: 90,
  payout_cycle: "quarterly",
  settlement_window_days: 45,
  min_payout_threshold: 1000,
};

export const BOOK_STATUS_MAP = {
  in_production: ["in production", "in_production", "production", "in_progress", "upcoming", "draft"],
  published: ["published", "live", "active", "released"],
} as const;

export interface AuthorInput {
  author_key: string;
  name: string;
  city?: string;
  email?: string;
}

export interface BookInput {
  book_key: string;
  author_key: string;
  title: string;
  status: string; // e.g. "Published & Live" | "In Production - Cover Design"
  publication_date?: string | null;
  copies_sold?: number;
  royalty_earned?: number;
  royalty_paid?: number;
  royalty_pending?: number;
  last_payout_date?: string | null;
}

export interface PayoutInput {
  payout_key?: string;
  book_key?: string;
  author_key?: string;
  amount: number;
  payout_date: string;
}

export interface RoyaltyRecordInput {
  record_key?: string;
  book_key: string;
  period?: string;
  copies_sold: number;
  royalty_amount: number;
}

export interface ComputedBook {
  book_key: string;
  author_key: string;
  title: string;
  raw_status: string;
  status: "in_production" | "published";
  copies_sold: number;
  royalty_earned: number;
  royalty_paid: number;
  royalty_pending: number;
  last_payout_date: string | null;
  badge: StatusBadge;
  anomaly: string | null;
}

export interface ComputedAuthor {
  author_key: string;
  name: string;
  total_earned: number;
  total_paid: number;
  total_pending: number;
  payout_status: AuthorPayoutStatus;
  next_payout_sentence: string;
  books: ComputedBook[];
  anomalies: string[];
}

function parseUtcDateMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatIsoDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function diffDays(laterUtcMs: number, earlierUtcMs: number): number {
  return Math.floor((laterUtcMs - earlierUtcMs) / 86_400_000);
}

export function nextQuarterEndAfter(todayUtcMs: number): number {
  const d = new Date(todayUtcMs);
  const year = d.getUTCFullYear();
  const candidates = [
    Date.UTC(year, 2, 31), // Mar 31
    Date.UTC(year, 5, 30), // Jun 30
    Date.UTC(year, 8, 30), // Sep 30
    Date.UTC(year, 11, 31), // Dec 31
    Date.UTC(year + 1, 2, 31),
  ];
  for (const c of candidates) {
    if (c > todayUtcMs) return c;
  }
  return candidates[candidates.length - 1];
}

export function buildNextPayoutSentence(
  totalPending: number,
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): string {
  if (totalPending <= 0) return "";
  if (totalPending < config.min_payout_threshold) {
    const thresholdStr = config.min_payout_threshold.toLocaleString("en-IN");
    return `Your pending royalties of ₹${totalPending} are below BookLeaf's ₹${thresholdStr} minimum payout threshold and will roll over to the next ${config.payout_cycle} cycle.`;
  }
  const todayUtcMs =
    typeof today === "string"
      ? parseUtcDateMs(today)
      : Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (todayUtcMs === null) {
    throw new Error(`Invalid today date: ${String(today)}`);
  }
  const quarterEndMs = nextQuarterEndAfter(todayUtcMs);
  const expectedPayoutMs = quarterEndMs + config.settlement_window_days * 86_400_000;
  const expectedDateStr = formatIsoDate(expectedPayoutMs);
  return `Your pending royalties of ₹${totalPending} are scheduled for the next ${config.payout_cycle} cycle — expected on or around ${expectedDateStr}.`;
}

export function normalizeBookStatus(rawStatus: string | undefined): {
  status: "in_production" | "published";
  unrecognized: string | null;
} {
  const raw = String(rawStatus ?? "").trim();
  const lower = raw.toLowerCase();
  const normalized = lower.replace(/[\s-]+/g, "_");

  if (
    BOOK_STATUS_MAP.in_production.some(
      (token) => lower.includes(token) || normalized.includes(token)
    )
  ) {
    return { status: "in_production", unrecognized: null };
  }
  if (
    BOOK_STATUS_MAP.published.some(
      (token) => lower.includes(token) || normalized === token
    )
  ) {
    return { status: "published", unrecognized: null };
  }
  return {
    status: "published",
    unrecognized: raw || "(empty)",
  };
}

export function computeBookRoyalty(
  book: BookInput,
  payouts: PayoutInput[],
  royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedBook {
  const raw_status = String(book.status ?? "").trim();
  const { status, unrecognized } = normalizeBookStatus(book.status);
  const anomaliesList: string[] = [];
  if (unrecognized !== null) {
    anomaliesList.push(
      `Unrecognized book status "${unrecognized}" on "${book.title}" (${book.book_key}); treated as published`
    );
  }

  if (status === "in_production") {
    return {
      book_key: book.book_key,
      author_key: book.author_key,
      title: book.title,
      raw_status,
      status: "in_production",
      copies_sold: 0,
      royalty_earned: 0,
      royalty_paid: 0,
      royalty_pending: 0,
      last_payout_date: null,
      badge: "NA",
      anomaly: anomaliesList.length > 0 ? anomaliesList.join("; ") : null,
    };
  }

  const bookRecords = royaltyRecords.filter((r) => r.book_key === book.book_key);
  const bookPayouts = payouts.filter((p) => p.book_key === book.book_key);

  const copies_sold =
    book.copies_sold !== undefined
      ? Number(book.copies_sold)
      : bookRecords.reduce((sum, r) => sum + Number(r.copies_sold || 0), 0);

  const royalty_earned =
    book.royalty_earned !== undefined
      ? Number(book.royalty_earned)
      : bookRecords.reduce((sum, r) => sum + Number(r.royalty_amount || 0), 0);

  const royalty_paid =
    book.royalty_paid !== undefined
      ? Number(book.royalty_paid)
      : bookPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  let royalty_pending = royalty_earned - royalty_paid;
  if (royalty_pending < 0) {
    anomaliesList.push(
      `Over-payment on "${book.title}" (${book.book_key}): earned=${royalty_earned}, paid=${royalty_paid}`
    );
    royalty_pending = 0;
  }

  if (
    book.royalty_pending !== undefined &&
    Math.abs(royalty_pending - Number(book.royalty_pending)) > 0.01
  ) {
    anomaliesList.push(
      `Pending mismatch on "${book.title}" (${book.book_key}): computed=${royalty_pending}, data=${book.royalty_pending}`
    );
  }

  let lastPayoutMs: number | null = parseUtcDateMs(book.last_payout_date);
  if (lastPayoutMs === null) {
    for (const p of bookPayouts) {
      const ms = parseUtcDateMs(p.payout_date);
      if (ms !== null && (lastPayoutMs === null || ms > lastPayoutMs)) {
        lastPayoutMs = ms;
      }
    }
  }

  const todayUtcMs =
    typeof today === "string"
      ? parseUtcDateMs(today)
      : Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (todayUtcMs === null) {
    throw new Error(`Invalid today date: ${String(today)}`);
  }

  let badge: StatusBadge = "GREEN";
  if (royalty_pending > 0) {
    const refMs =
      lastPayoutMs !== null ? lastPayoutMs : parseUtcDateMs(book.publication_date);
    const daysSince = refMs !== null ? diffDays(todayUtcMs, refMs) : 0;
    badge = daysSince > config.overdue_days ? "RED" : "YELLOW";
  }

  return {
    book_key: book.book_key,
    author_key: book.author_key,
    title: book.title,
    raw_status,
    status: "published",
    copies_sold,
    royalty_earned,
    royalty_paid,
    royalty_pending,
    last_payout_date: lastPayoutMs !== null ? formatIsoDate(lastPayoutMs) : null,
    badge,
    anomaly: anomaliesList.length > 0 ? anomaliesList.join("; ") : null,
  };
}

export function computeAuthorRoyalty(
  author: AuthorInput,
  books: BookInput[],
  payouts: PayoutInput[],
  royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedAuthor {
  const authorBooks = books.filter((b) => b.author_key === author.author_key);
  const computedBooks = authorBooks.map((b) =>
    computeBookRoyalty(b, payouts, royaltyRecords, today, config)
  );

  const total_earned = computedBooks.reduce((s, b) => s + b.royalty_earned, 0);
  const total_paid = computedBooks.reduce((s, b) => s + b.royalty_paid, 0);
  const total_pending = computedBooks.reduce((s, b) => s + b.royalty_pending, 0);

  let payout_status: AuthorPayoutStatus = "fully_paid";
  if (computedBooks.some((b) => b.badge === "RED")) {
    payout_status = "overdue";
  } else if (total_pending > 0) {
    payout_status = "pending";
  }

  const next_payout_sentence = buildNextPayoutSentence(total_pending, today, config);
  const anomalies = computedBooks
    .map((b) => b.anomaly)
    .filter((a): a is string => a !== null);

  return {
    author_key: author.author_key,
    name: author.name,
    total_earned,
    total_paid,
    total_pending,
    payout_status,
    next_payout_sentence,
    books: computedBooks,
    anomalies,
  };
}
// <N8N_MATH_END>

export function computeAllRoyalties(
  authors: AuthorInput[],
  books: BookInput[],
  payouts: PayoutInput[],
  royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedAuthor[] {
  return authors.map((a) =>
    computeAuthorRoyalty(a, books, payouts, royaltyRecords, today, config)
  );
}

// --- Simple RFC-4180 CSV parser for transformed CSVs ---
function parseCsv(content: string): Record<string, string>[] {
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && content[i + 1] === "\n") i++;
      if (current.length > 0) lines.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.length > 0) lines.push(current);
  if (lines.length < 2) return [];

  const splitRow = (row: string): string[] => {
    const cells: string[] = [];
    let cell = "";
    let q = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        if (q && row[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (ch === "," && !q) {
        cells.push(cell);
        cell = "";
      } else {
        cell += ch;
      }
    }
    cells.push(cell);
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    return obj;
  });
}

function loadFromTransformedDir(dirPath: string): {
  authors: AuthorInput[];
  books: BookInput[];
  payouts: PayoutInput[];
  royaltyRecords: RoyaltyRecordInput[];
} {
  const readCsvIfExists = (file: string) => {
    const full = path.join(dirPath, file);
    if (!fs.existsSync(full)) return [];
    return parseCsv(fs.readFileSync(full, "utf8"));
  };

  const authors: AuthorInput[] = readCsvIfExists("authors.csv").map((r) => ({
    author_key: r.author_key,
    name: r.name,
    city: r.city,
    email: r.email,
  }));

  const books: BookInput[] = readCsvIfExists("books.csv").map((r) => ({
    book_key: r.book_key,
    author_key: r.author_key,
    title: r.title,
    status: r.status || "",
    publication_date: r.publication_date || null,
    copies_sold: Number(r.copies_sold || 0),
    royalty_earned: Number(r.royalty_earned || 0),
    royalty_paid: Number(r.royalty_paid || 0),
    royalty_pending: r.royalty_pending !== undefined && r.royalty_pending !== "" ? Number(r.royalty_pending) : undefined,
    last_payout_date: r.last_payout_date || null,
  }));

  // D1: Math reads Book fields only; payouts.csv is a Bubble UI projection and is never summed here.
  return { authors, books, payouts: [], royaltyRecords: [] };
}

function runCli() {
  const args = process.argv.slice(2);
  const inputPath = args.find((a) => !a.startsWith("--"));
  if (!inputPath) {
    console.error(
      "Usage: tsx scripts/royalty-oracle.ts <transformed-dir> [--today=YYYY-MM-DD] [--json-only]"
    );
    process.exit(1);
  }

  const todayArg = args.find((a) => a.startsWith("--today="));
  const today = todayArg ? todayArg.slice("--today=".length) : new Date().toISOString().slice(0, 10);
  const jsonOnly = args.includes("--json-only");

  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    console.error(`Expected transformed CSV directory at: ${resolved}`);
    process.exit(1);
  }

  const { authors, books, payouts, royaltyRecords } = loadFromTransformedDir(resolved);
  const results = computeAllRoyalties(authors, books, payouts, royaltyRecords, today, DEFAULT_CONFIG);

  if (!jsonOnly) {
    console.log(`\n=== BookLeaf Royalty Oracle (today=${today}) ===\n`);
    console.table(
      results.map((a) => ({
        author_key: a.author_key,
        name: a.name,
        earned: a.total_earned,
        paid: a.total_paid,
        pending: a.total_pending,
        status: a.payout_status,
        books: a.books.length,
        anomalies: a.anomalies.length,
      }))
    );

    const flatBooks = results.flatMap((a) =>
      a.books.map((b) => ({
        author: a.name,
        title: b.title,
        status: b.status,
        copies: b.copies_sold,
        earned: b.royalty_earned,
        paid: b.royalty_paid,
        pending: b.royalty_pending,
        last_payout: b.last_payout_date ?? "none",
        badge: b.badge,
      }))
    );
    console.table(flatBooks);
  }

  console.log(JSON.stringify(results, null, 2));
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  runCli();
}
