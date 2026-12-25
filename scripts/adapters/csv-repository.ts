import fs from "node:fs";
import path from "node:path";
import { toDomainBook, type Author, type Book } from "../domain/entities.js";
import { err, ok, type Result } from "../domain/result.js";
import { type AuthorRepository, type BookRepository } from "../ports/repositories.js";

export function parseCsv(content: string): Result<Record<string, string>[]> {
  try {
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
    if (lines.length < 2) return ok([]);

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
    const rows = lines.slice(1).map((line) => {
      const vals = splitRow(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] ?? "";
      });
      return obj;
    });
    return ok(rows);
  } catch (e) {
    return err(`CSV parse failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function readCsvFile(dirPath: string, fileName: string): Result<Record<string, string>[]> {
  const full = path.join(dirPath, fileName);
  if (!fs.existsSync(full)) {
    return ok([]);
  }
  try {
    const content = fs.readFileSync(full, "utf8");
    return parseCsv(content);
  } catch (e) {
    return err(`Failed reading ${full}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export class CsvAuthorRepository implements AuthorRepository {
  constructor(private readonly dirPath: string) {}

  async getAll(): Promise<Result<Author[]>> {
    const rowsRes = readCsvFile(this.dirPath, "authors.csv");
    if (!rowsRes.ok) return rowsRes;
    return ok(
      rowsRes.value.map((r) => ({
        author_key: r.author_key,
        name: r.name,
        city: r.city,
        email: r.email,
      }))
    );
  }
}

export class CsvBookRepository implements BookRepository {
  constructor(private readonly dirPath: string) {}

  async getAll(): Promise<Result<Book[]>> {
    const rowsRes = readCsvFile(this.dirPath, "books.csv");
    if (!rowsRes.ok) return rowsRes;
    try {
      const books = rowsRes.value.map((r) =>
        toDomainBook({
          book_key: r.book_key,
          author_key: r.author_key,
          title: r.title,
          status: r.status || "",
          publication_date: r.publication_date || null,
          copies_sold: Number(r.copies_sold || 0),
          royalty_earned: Number(r.royalty_earned || 0),
          royalty_paid: Number(r.royalty_paid || 0),
          royalty_pending:
            r.royalty_pending !== undefined && r.royalty_pending !== ""
              ? Number(r.royalty_pending)
              : undefined,
          last_payout_date: r.last_payout_date || null,
        })
      );
      return ok(books);
    } catch (e) {
      return err(`Failed mapping books: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async byAuthor(authorKey: string): Promise<Result<Book[]>> {
    const allRes = await this.getAll();
    if (!allRes.ok) return allRes;
    return ok(allRes.value.filter((b) => b.author_key === authorKey));
  }
}
