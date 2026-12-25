import { CalendarDate } from "./calendar-date.js";
import { Money } from "./money.js";
import { RoyaltyPolicy } from "./royalty-policy.js";

export enum Badge {
  GREEN = "GREEN",
  YELLOW = "YELLOW",
  RED = "RED",
  NA = "NA",
}

/**
 * Evaluates the traffic-light status badge for a PUBLISHED book.
 * (In-production books are handled by the caller as Badge.NA.)
 *
 * Semantics (finding #2): `reference` is the book's most recent payout date if
 * any payout has occurred, otherwise its publication date. If `reference` is
 * null (missing both dates), days elapsed defaults to 0 (YELLOW).
 */
export function evaluateBadge(
  pending: Money,
  reference: CalendarDate | null,
  today: CalendarDate,
  policy: RoyaltyPolicy
): Badge {
  if (pending.isZero()) {
    return Badge.GREEN;
  }
  const days = reference !== null ? today.daysSince(reference) : 0;
  return days > policy.overdueDays ? Badge.RED : Badge.YELLOW;
}
