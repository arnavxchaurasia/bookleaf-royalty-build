import { AnomalyCode, type Anomaly } from "./anomaly.js";
import { Badge, evaluateBadge } from "./badge.js";
import { CalendarDate } from "./calendar-date.js";
import { type Author, type Book } from "./entities.js";
import { Money } from "./money.js";
import { RoyaltyPolicy } from "./royalty-policy.js";

export type AuthorPayoutStatus = "fully_paid" | "pending" | "overdue";

export interface ComputedBook {
  readonly book_key: string;
  readonly author_key: string;
  readonly title: string;
  readonly raw_status: string;
  readonly status: "in_production" | "published";
  readonly copies_sold: number;
  readonly royalty_earned: number;
  readonly royalty_paid: number;
  readonly royalty_pending: number;
  readonly last_payout_date: string | null;
  readonly badge: Badge;
  readonly anomaly: string | null;
  readonly anomalyDetails: Anomaly[];
}

export interface ComputedAuthor {
  readonly author_key: string;
  readonly name: string;
  readonly total_earned: number;
  readonly total_paid: number;
  readonly total_pending: number;
  readonly payout_status: AuthorPayoutStatus;
  readonly next_payout_sentence: string;
  readonly books: ComputedBook[];
  readonly anomalies: string[];
  readonly anomalyDetails: Anomaly[];
}

export function buildNextPayoutSentence(
  totalPending: Money,
  today: CalendarDate,
  policy: RoyaltyPolicy
): string {
  if (totalPending.isZero() || totalPending.isNegative()) {
    return "";
  }
  if (totalPending.lt(policy.minPayout)) {
    return `Your pending royalties of ${totalPending.format()} are below BookLeaf's ${policy.minPayout.format()} minimum payout threshold and will roll over to the next ${policy.schedule.label} cycle.`;
  }
  const expectedDate = policy.schedule.nextExpectedPayout(today).toIso();
  return `Your pending royalties of ${totalPending.format()} are scheduled for the next ${policy.schedule.label} cycle — expected on or around ${expectedDate}.`;
}

export function computeBook(
  book: Book,
  today: CalendarDate,
  policy: RoyaltyPolicy
): ComputedBook {
  const anomalies: Anomaly[] = [];

  if (!book.status.recognized) {
    anomalies.push({
      code: AnomalyCode.UNRECOGNIZED_STATUS,
      bookKey: book.book_key,
      message: `Unrecognized book status "${book.raw_status || "(empty)"}" on "${book.title}" (${book.book_key}); treated as published`,
    });
  }

  if (book.status.kind === "in_production") {
    return {
      book_key: book.book_key,
      author_key: book.author_key,
      title: book.title,
      raw_status: book.raw_status,
      status: "in_production",
      copies_sold: 0,
      royalty_earned: 0,
      royalty_paid: 0,
      royalty_pending: 0,
      last_payout_date: null,
      badge: Badge.NA,
      anomaly: anomalies.length > 0 ? anomalies.map((a) => a.message).join("; ") : null,
      anomalyDetails: anomalies,
    };
  }

  const rawPending = book.royalty_earned.minus(book.royalty_paid);
  if (rawPending.isNegative()) {
    anomalies.push({
      code: AnomalyCode.OVER_PAYMENT,
      bookKey: book.book_key,
      message: `Over-payment on "${book.title}" (${book.book_key}): earned=${book.royalty_earned.toRupees()}, paid=${book.royalty_paid.toRupees()}`,
    });
  }
  const pending = rawPending.clampNonNegative();

  if (
    book.royalty_pending !== undefined &&
    Math.abs(pending.toPaise() - book.royalty_pending.toPaise()) > 1
  ) {
    anomalies.push({
      code: AnomalyCode.PENDING_MISMATCH,
      bookKey: book.book_key,
      message: `Pending mismatch on "${book.title}" (${book.book_key}): computed=${pending.toRupees()}, data=${book.royalty_pending.toRupees()}`,
    });
  }

  const referenceDate = book.last_payout_date ?? book.publication_date;
  if (!pending.isZero() && referenceDate === null) {
    anomalies.push({
      code: AnomalyCode.MISSING_REFERENCE_DATE,
      bookKey: book.book_key,
      message: `Missing reference date on "${book.title}" (${book.book_key}) with pending=${pending.toRupees()}`,
    });
  }

  const badge = evaluateBadge(pending, referenceDate, today, policy);

  return {
    book_key: book.book_key,
    author_key: book.author_key,
    title: book.title,
    raw_status: book.raw_status,
    status: "published",
    copies_sold: book.copies_sold,
    royalty_earned: book.royalty_earned.toRupees(),
    royalty_paid: book.royalty_paid.toRupees(),
    royalty_pending: pending.toRupees(),
    last_payout_date: book.last_payout_date ? book.last_payout_date.toIso() : null,
    badge,
    anomaly: anomalies.length > 0 ? anomalies.map((a) => a.message).join("; ") : null,
    anomalyDetails: anomalies,
  };
}

export function computeAuthor(
  author: Author,
  books: Book[],
  today: CalendarDate,
  policy: RoyaltyPolicy
): ComputedAuthor {
  const authorBooks = books.filter((b) => b.author_key === author.author_key);
  const computedBooks = authorBooks.map((b) => computeBook(b, today, policy));

  const totalEarned = computedBooks.reduce(
    (sum, b) => sum.plus(Money.fromRupees(b.royalty_earned)),
    Money.zero()
  );
  const totalPaid = computedBooks.reduce(
    (sum, b) => sum.plus(Money.fromRupees(b.royalty_paid)),
    Money.zero()
  );
  const totalPending = computedBooks.reduce(
    (sum, b) => sum.plus(Money.fromRupees(b.royalty_pending)),
    Money.zero()
  );

  let payout_status: AuthorPayoutStatus = "fully_paid";
  if (computedBooks.some((b) => b.badge === Badge.RED)) {
    payout_status = "overdue";
  } else if (!totalPending.isZero()) {
    payout_status = "pending";
  }

  const next_payout_sentence = buildNextPayoutSentence(totalPending, today, policy);
  const anomalyDetails = computedBooks.flatMap((b) => b.anomalyDetails);
  const anomalies = computedBooks
    .map((b) => b.anomaly)
    .filter((a): a is string => a !== null);

  return {
    author_key: author.author_key,
    name: author.name,
    total_earned: totalEarned.toRupees(),
    total_paid: totalPaid.toRupees(),
    total_pending: totalPending.toRupees(),
    payout_status,
    next_payout_sentence,
    books: computedBooks,
    anomalies,
    anomalyDetails,
  };
}

export function computeAll(
  authors: Author[],
  books: Book[],
  today: CalendarDate,
  policy: RoyaltyPolicy
): ComputedAuthor[] {
  return authors.map((a) => computeAuthor(a, books, today, policy));
}
