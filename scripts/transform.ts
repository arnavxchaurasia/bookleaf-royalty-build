import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * WO-1 (Reconciled): Data Transform Script (JSON -> Bubble-import-ready CSVs)
 *
 * Verified JSON -> Entity mapping for data/bookleaf_sample_data.json:
 * - Root: { authors: [ { ..., books: [ {...} ] } ] } (10 authors, 18 books; flat per-book royalty).
 * - Author: author_id -> author_key, name, city, email, phone, joined_date
 * - Book:
 *     book_id -> book_key, author_key (parent)
 *     title, isbn, genre, status, publication_date, mrp, author_royalty_per_copy
 *     total_copies_sold -> copies_sold
 *     total_royalty_earned -> royalty_earned
 *     royalty_paid -> royalty_paid
 *     royalty_pending -> royalty_pending (carried through for oracle cross-check)
 *     last_royalty_payout_date -> last_payout_date
 *     print_partner, available_on
 * - Payout (D1 projection for Bubble UI):
 *     One row per book where royalty_paid > 0:
 *     { payout_key, book_key, author_key, amount = royalty_paid, payout_date = last_royalty_payout_date }
 * - RoyaltyRecord: Dropped (no per-period data in real dataset).
 */

type AnyObj = Record<string, unknown>;

function isPlainObject(v: unknown): v is AnyObj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function stableKey(prefix: string, rawId: unknown, fallbackParts: unknown[]): string {
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== "") {
    return `${prefix}_${String(rawId).trim().replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  }
  const hash = crypto
    .createHash("sha256")
    .update(fallbackParts.map((p) => String(p ?? "")).join("|"))
    .digest("hex")
    .slice(0, 10);
  return `${prefix}_${hash}`;
}

function pick(obj: AnyObj, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

function csvCell(val: unknown): string {
  if (val === undefined || val === null) return "";
  const str = Array.isArray(val) ? val.join("; ") : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: AnyObj[]): string {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvCell(row[h])).join(","));
  }
  return lines.join("\n") + "\n";
}

function printStep0Inspection(raw: unknown) {
  console.log("=== STEP 0: Input JSON Structure Inspection ===");
  if (Array.isArray(raw)) {
    console.log(`Top-level type: Array (length=${raw.length})`);
    if (raw.length > 0 && isPlainObject(raw[0])) {
      console.log("Sample element keys:", Object.keys(raw[0]));
    }
  } else if (isPlainObject(raw)) {
    const keys = Object.keys(raw);
    console.log("Top-level keys:", keys);
    for (const k of keys) {
      const val = raw[k];
      if (Array.isArray(val)) {
        console.log(`  - ${k}: Array(${val.length})`);
        if (val.length > 0 && isPlainObject(val[0])) {
          console.log(`    sample keys: [${Object.keys(val[0]).join(", ")}]`);
          const nestedBooks = val[0].books;
          if (Array.isArray(nestedBooks) && nestedBooks.length > 0 && isPlainObject(nestedBooks[0])) {
            console.log(`    nested books[0] keys: [${Object.keys(nestedBooks[0]).join(", ")}]`);
          }
        }
      } else if (isPlainObject(val)) {
        console.log(`  - ${k}: Object keys=[${Object.keys(val).join(", ")}]`);
      } else {
        console.log(`  - ${k}: ${typeof val}`);
      }
    }
  } else {
    console.log(`Top-level type: ${typeof raw}`);
  }
  console.log("===============================================\n");
}

function extractEntities(raw: unknown) {
  const authorsOut: AnyObj[] = [];
  const booksOut: AnyObj[] = [];
  const payoutsOut: AnyObj[] = [];

  const authorKeyByRawId = new Map<string, string>();

  let rawAuthors: AnyObj[] = [];
  let rawBooks: AnyObj[] = [];

  if (Array.isArray(raw)) {
    rawAuthors = raw.filter(isPlainObject);
  } else if (isPlainObject(raw)) {
    const a = pick(raw, ["authors", "Authors"]);
    const b = pick(raw, ["books", "Books"]);
    if (Array.isArray(a)) rawAuthors = a.filter(isPlainObject);
    if (Array.isArray(b)) rawBooks = b.filter(isPlainObject);
  } else {
    throw new Error("Unsupported JSON root type; expected object or array.");
  }

  for (const a of rawAuthors) {
    const rawId = pick(a, ["author_id", "id", "_id", "authorId"]);
    const name = String(pick(a, ["name", "author_name", "full_name"]) ?? "Unknown Author");
    const email = String(pick(a, ["email", "author_email"]) ?? "");
    const city = String(pick(a, ["city", "location"]) ?? "");
    const phone = String(pick(a, ["phone"]) ?? "");
    const joined_date = String(pick(a, ["joined_date"]) ?? "");
    const author_key = stableKey("auth", rawId, [name, email, city]);

    if (rawId !== undefined && rawId !== null) {
      authorKeyByRawId.set(String(rawId), author_key);
    }

    authorsOut.push({ author_key, name, city, email, phone, joined_date });

    const nestedBooks = pick(a, ["books", "Books"]);
    if (Array.isArray(nestedBooks)) {
      for (const nb of nestedBooks) {
        if (isPlainObject(nb)) {
          rawBooks.push({ ...nb, __parent_author_key: author_key });
        }
      }
    }
  }

  for (const b of rawBooks) {
    const rawBookId = pick(b, ["book_id", "id", "_id", "bookId"]);
    const rawAuthorRef = pick(b, ["author_key", "author_id", "authorId", "author"]);
    const author_key =
      (typeof b.__parent_author_key === "string" && b.__parent_author_key) ||
      (rawAuthorRef !== undefined && authorKeyByRawId.get(String(rawAuthorRef))) ||
      stableKey("auth", rawAuthorRef, [rawAuthorRef]);

    const title = String(pick(b, ["title", "book_title", "name"]) ?? "Untitled");
    const isbn = String(pick(b, ["isbn", "ISBN"]) ?? "");
    const genre = String(pick(b, ["genre", "category"]) ?? "");
    const status = String(pick(b, ["status", "book_status"]) ?? "");
    const publication_date = String(pick(b, ["publication_date", "published_date", "pub_date"]) ?? "");
    const mrp = Number(pick(b, ["mrp", "price"]) ?? 0);
    const author_royalty_per_copy = Number(pick(b, ["author_royalty_per_copy"]) ?? 0);
    const print_partner = String(pick(b, ["print_partner", "printer"]) ?? "");
    const available_on = pick(b, ["available_on", "platforms", "distribution_platforms"]) ?? "";
    const copies_sold = Number(pick(b, ["total_copies_sold", "copies_sold", "copies"]) ?? 0);
    const royalty_earned = Number(pick(b, ["total_royalty_earned", "royalty_earned", "earned"]) ?? 0);
    const royalty_paid = Number(pick(b, ["royalty_paid", "paid"]) ?? 0);
    const royalty_pending = Number(pick(b, ["royalty_pending", "pending"]) ?? 0);
    const last_payout_date = String(
      pick(b, ["last_royalty_payout_date", "last_payout_date"]) ?? ""
    );

    const book_key = stableKey("book", rawBookId, [author_key, title, isbn]);

    booksOut.push({
      book_key,
      author_key,
      title,
      isbn,
      genre,
      status,
      publication_date,
      mrp,
      author_royalty_per_copy,
      print_partner,
      available_on,
      copies_sold,
      royalty_earned,
      royalty_paid,
      royalty_pending,
      last_payout_date,
    });

    // D1: emit one Payout projection row per book with royalty_paid > 0 (for Bubble UI only)
    if (royalty_paid > 0) {
      const payout_key = stableKey("pay", `${rawBookId ?? book_key}_cumulative`, [
        book_key,
        author_key,
        royalty_paid,
        last_payout_date,
      ]);
      payoutsOut.push({
        payout_key,
        book_key,
        author_key,
        amount: royalty_paid,
        payout_date: last_payout_date,
      });
    }
  }

  return { authorsOut, booksOut, payoutsOut };
}

function main() {
  const args = process.argv.slice(2);
  const inputArg = args.find((a) => !a.startsWith("--"));
  if (!inputArg) {
    console.error(
      "Usage: tsx scripts/transform.ts <path-to-bookleaf_sample_data.json> [--out-dir=data/transformed]"
    );
    process.exit(1);
  }

  const outDirArg = args.find((a) => a.startsWith("--out-dir="));
  const outDir = path.resolve(outDirArg ? outDirArg.slice("--out-dir=".length) : "data/transformed");
  const inputPath = path.resolve(inputArg);

  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const rawText = fs.readFileSync(inputPath, "utf8");
  const parsed: unknown = JSON.parse(rawText);

  printStep0Inspection(parsed);

  const { authorsOut, booksOut, payoutsOut } = extractEntities(parsed);

  fs.mkdirSync(outDir, { recursive: true });

  const staleRecordsCsv = path.join(outDir, "royalty_records.csv");
  if (fs.existsSync(staleRecordsCsv)) {
    fs.unlinkSync(staleRecordsCsv);
  }

  fs.writeFileSync(
    path.join(outDir, "authors.csv"),
    toCsv(["author_key", "name", "city", "email", "phone", "joined_date"], authorsOut),
    "utf8"
  );
  fs.writeFileSync(
    path.join(outDir, "books.csv"),
    toCsv(
      [
        "book_key",
        "author_key",
        "title",
        "isbn",
        "genre",
        "status",
        "publication_date",
        "mrp",
        "author_royalty_per_copy",
        "print_partner",
        "available_on",
        "copies_sold",
        "royalty_earned",
        "royalty_paid",
        "royalty_pending",
        "last_payout_date",
      ],
      booksOut
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(outDir, "payouts.csv"),
    toCsv(["payout_key", "book_key", "author_key", "amount", "payout_date"], payoutsOut),
    "utf8"
  );

  console.log("=== Transform Summary ===");
  console.log(`Output directory : ${outDir}`);
  console.log(`authors.csv      : ${authorsOut.length} rows`);
  console.log(`books.csv        : ${booksOut.length} rows`);
  console.log(`payouts.csv      : ${payoutsOut.length} rows (books with royalty_paid > 0)`);

  if (authorsOut.length !== 10 || booksOut.length !== 18) {
    console.warn(
      `\n[WARN] Expected ~10 authors / ~18 books, got ${authorsOut.length} authors / ${booksOut.length} books.`
    );
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
