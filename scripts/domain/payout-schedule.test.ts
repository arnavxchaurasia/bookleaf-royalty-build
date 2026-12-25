import { describe, expect, it } from "vitest";
import { CalendarDate } from "./calendar-date.js";
import { QuarterlyPayoutSchedule, scheduleFromConfig } from "./payout-schedule.js";

describe("PayoutSchedule", () => {
  it("computes next quarter-end + settlement window (2026-12-25 -> 2027-02-14)", () => {
    const schedule = new QuarterlyPayoutSchedule(45);
    const from = CalendarDate.parse("2026-12-25");
    expect(from.ok).toBe(true);
    if (from.ok) {
      expect(schedule.nextExpectedPayout(from.value).toIso()).toBe("2027-02-14");
    }
  });

  it("handles >= boundary on quarter-end itself (2026-12-31 -> 2027-02-14, not next year)", () => {
    const schedule = new QuarterlyPayoutSchedule(45);
    const from = CalendarDate.parse("2026-12-31");
    expect(from.ok).toBe(true);
    if (from.ok) {
      expect(schedule.nextExpectedPayout(from.value).toIso()).toBe("2027-02-14");
    }
  });

  it("throws a clear error on unknown payout_cycle", () => {
    expect(() => scheduleFromConfig("monthly", 45)).toThrow(/Unknown payout_cycle/);
    expect(() => scheduleFromConfig("", 45)).toThrow(/Unknown payout_cycle/);
  });
});
