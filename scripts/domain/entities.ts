import { parseBookStatus, type ParsedBookStatus } from "./book-status.js";
import { CalendarDate } from "./calendar-date.js";
import { Money } from "./money.js";

export interface Author {
  readonly author_key: string;
  readonly name: string;
  readonly city?: string;
  readonly email?: string;
}

export interface Book {
  readonly book_key: string;
  readonly author_key: string;
  readonly title: string;
  readonly raw_status: string;
  readonly status: ParsedBookStatus;
  readonly publication_date: CalendarDate | null;
  readonly copies_sold: number;
  readonly royalty_earned: Money;
  readonly royalty_paid: Money;
  readonly royalty_pending?: Money;
  readonly last_payout_date: CalendarDate | null;
}

export interface RawBookInput {
  readonly book_key: string;
  readonly author_key: string;
  readonly title: string;
  readonly status: string;
  readonly publication_date?: string | null;
  readonly copies_sold?: number;
  readonly royalty_earned?: number;
  readonly royalty_paid?: number;
  readonly royalty_pending?: number;
  readonly last_payout_date?: string | null;
}

export function toDomainBook(raw: RawBookInput): Book {
  const pubRes =
    raw.publication_date && raw.publication_date.trim()
      ? CalendarDate.parse(raw.publication_date)
      : null;
  const lastPayoutRes =
    raw.last_payout_date && raw.last_payout_date.trim()
      ? CalendarDate.parse(raw.last_payout_date)
      : null;

  return {
    book_key: raw.book_key,
    author_key: raw.author_key,
    title: raw.title,
    raw_status: String(raw.status ?? "").trim(),
    status: parseBookStatus(raw.status),
    publication_date: pubRes && pubRes.ok ? pubRes.value : null,
    copies_sold: Number(raw.copies_sold ?? 0),
    royalty_earned: Money.fromRupees(Number(raw.royalty_earned ?? 0)),
    royalty_paid: Money.fromRupees(Number(raw.royalty_paid ?? 0)),
    royalty_pending:
      raw.royalty_pending !== undefined && raw.royalty_pending !== null
        ? Money.fromRupees(Number(raw.royalty_pending))
        : undefined,
    last_payout_date: lastPayoutRes && lastPayoutRes.ok ? lastPayoutRes.value : null,
  };
}
