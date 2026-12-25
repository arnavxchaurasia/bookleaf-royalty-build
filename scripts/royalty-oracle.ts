import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG, runOracleFromCsv } from "./app/composition-root.js";
import { Badge } from "./domain/badge.js";
import { CalendarDate } from "./domain/calendar-date.js";
import { toDomainBook, type Author } from "./domain/entities.js";
import {
  computeAll,
  computeAuthor,
  computeBook,
  type AuthorPayoutStatus,
  type ComputedAuthor as DomainComputedAuthor,
  type ComputedBook as DomainComputedBook,
} from "./domain/royalty-calculator.js";
import { RoyaltyPolicy, type RoyaltyPolicyConfig } from "./domain/royalty-policy.js";

export { DEFAULT_CONFIG };
export type StatusBadge = `${Badge}`;
export type { AuthorPayoutStatus };
export type RoyaltyConfig = RoyaltyPolicyConfig;

export interface AuthorInput extends Author {}

export interface BookInput {
  book_key: string;
  author_key: string;
  title: string;
  status: string;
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

function toTodayDate(today: Date | string): CalendarDate {
  const res =
    typeof today === "string" ? CalendarDate.parse(today) : CalendarDate.fromDate(today);
  if (!res.ok) {
    throw new Error(`Invalid today date: ${String(today)} (${res.error})`);
  }
  return res.value;
}

function stripBookDetails(b: DomainComputedBook): ComputedBook {
  return {
    book_key: b.book_key,
    author_key: b.author_key,
    title: b.title,
    raw_status: b.raw_status,
    status: b.status,
    copies_sold: b.copies_sold,
    royalty_earned: b.royalty_earned,
    royalty_paid: b.royalty_paid,
    royalty_pending: b.royalty_pending,
    last_payout_date: b.last_payout_date,
    badge: b.badge,
    anomaly: b.anomaly,
  };
}

function stripAuthorDetails(a: DomainComputedAuthor): ComputedAuthor {
  return {
    author_key: a.author_key,
    name: a.name,
    total_earned: a.total_earned,
    total_paid: a.total_paid,
    total_pending: a.total_pending,
    payout_status: a.payout_status,
    next_payout_sentence: a.next_payout_sentence,
    books: a.books.map(stripBookDetails),
    anomalies: a.anomalies,
  };
}

export function computeBookRoyalty(
  book: BookInput,
  _payouts: PayoutInput[],
  _royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedBook {
  const policy = RoyaltyPolicy.fromConfig(config);
  const todayDate = toTodayDate(today);
  return stripBookDetails(computeBook(toDomainBook(book), todayDate, policy));
}

export function computeAuthorRoyalty(
  author: AuthorInput,
  books: BookInput[],
  _payouts: PayoutInput[],
  _royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedAuthor {
  const policy = RoyaltyPolicy.fromConfig(config);
  const todayDate = toTodayDate(today);
  const domainBooks = books.map(toDomainBook);
  return stripAuthorDetails(computeAuthor(author, domainBooks, todayDate, policy));
}

export function computeAllRoyalties(
  authors: AuthorInput[],
  books: BookInput[],
  _payouts: PayoutInput[],
  _royaltyRecords: RoyaltyRecordInput[],
  today: Date | string,
  config: RoyaltyConfig = DEFAULT_CONFIG
): ComputedAuthor[] {
  const policy = RoyaltyPolicy.fromConfig(config);
  const todayDate = toTodayDate(today);
  const domainBooks = books.map(toDomainBook);
  return computeAll(authors, domainBooks, todayDate, policy).map(stripAuthorDetails);
}

async function runCli() {
  const args = process.argv.slice(2);
  const inputPath = args.find((a) => !a.startsWith("--"));
  if (!inputPath) {
    console.error(
      "Usage: tsx scripts/royalty-oracle.ts <transformed-dir> [--today=YYYY-MM-DD] [--json-only]"
    );
    process.exit(1);
  }

  const todayArg = args.find((a) => a.startsWith("--today="));
  const todayOpt = todayArg ? todayArg.slice("--today=".length) : undefined;
  const jsonOnly = args.includes("--json-only");

  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    console.error(`Expected transformed CSV directory at: ${resolved}`);
    process.exit(1);
  }

  const res = await runOracleFromCsv({
    dirPath: resolved,
    today: todayOpt,
    config: DEFAULT_CONFIG,
  });

  if (!res.ok) {
    console.error(`Oracle error: ${res.error}`);
    process.exit(1);
  }

  const results = res.value.authors.map(stripAuthorDetails);

  if (!jsonOnly) {
    console.log(`\n=== BookLeaf Royalty Oracle (today=${res.value.today.toIso()}) ===\n`);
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
