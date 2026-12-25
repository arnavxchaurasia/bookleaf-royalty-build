import { CalendarDate } from "./calendar-date.js";

export interface PayoutSchedule {
  readonly label: string;
  nextExpectedPayout(from: CalendarDate): CalendarDate;
}

export class QuarterlyPayoutSchedule implements PayoutSchedule {
  readonly label = "quarterly";
  private readonly settlementWindowDays: number;

  constructor(settlementWindowDays: number) {
    if (!Number.isFinite(settlementWindowDays) || settlementWindowDays < 0) {
      throw new Error(
        `QuarterlyPayoutSchedule requires non-negative settlementWindowDays, got: ${String(settlementWindowDays)}`
      );
    }
    this.settlementWindowDays = Math.trunc(settlementWindowDays);
  }

  nextExpectedPayout(from: CalendarDate): CalendarDate {
    const y = from.year;
    const quarterEnds: CalendarDate[] = [];
    for (const [month, day] of [
      [3, 31],
      [6, 30],
      [9, 30],
      [12, 31],
    ] as const) {
      const res = CalendarDate.fromYmd(y, month, day);
      if (res.ok) quarterEnds.push(res.value);
    }
    const nextYearQ1 = CalendarDate.fromYmd(y + 1, 3, 31);
    if (nextYearQ1.ok) quarterEnds.push(nextYearQ1.value);

    // >= so a date on quarter-end settles from that quarter-end
    const quarterEnd =
      quarterEnds.find((qe) => qe.gte(from)) ?? quarterEnds[quarterEnds.length - 1];

    return quarterEnd.addDays(this.settlementWindowDays);
  }
}

export function scheduleFromConfig(
  payoutCycle: string,
  settlementWindowDays: number
): PayoutSchedule {
  const normalized = String(payoutCycle ?? "").trim().toLowerCase();
  if (normalized === "quarterly") {
    return new QuarterlyPayoutSchedule(settlementWindowDays);
  }
  throw new Error(
    `Unknown payout_cycle "${payoutCycle}". Supported values: quarterly`
  );
}
