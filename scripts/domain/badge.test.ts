import { describe, expect, it } from "vitest";
import { Badge, evaluateBadge } from "./badge.js";
import { CalendarDate } from "./calendar-date.js";
import { Money } from "./money.js";
import { RoyaltyPolicy } from "./royalty-policy.js";

describe("evaluateBadge", () => {
  const policy = RoyaltyPolicy.fromConfig({
    overdue_days: 90,
    payout_cycle: "quarterly",
    settlement_window_days: 45,
    min_payout_threshold: 1000,
  });

  const todayRes = CalendarDate.parse("2026-12-25");
  if (!todayRes.ok) throw new Error(todayRes.error);
  const today = todayRes.value;

  it("returns GREEN when pending is zero regardless of reference date", () => {
    const ref = today.addDays(-200);
    expect(evaluateBadge(Money.zero(), ref, today, policy)).toBe(Badge.GREEN);
  });

  it("returns YELLOW when pending > 0 and reference is 30 days ago (<= 90)", () => {
    const ref = today.addDays(-30);
    expect(evaluateBadge(Money.fromRupees(500), ref, today, policy)).toBe(Badge.YELLOW);
  });

  it("returns YELLOW on exact 90-day boundary", () => {
    const ref = today.addDays(-90);
    expect(evaluateBadge(Money.fromRupees(500), ref, today, policy)).toBe(Badge.YELLOW);
  });

  it("returns RED when pending > 0 and reference is 120 days ago (> 90)", () => {
    const ref = today.addDays(-120);
    expect(evaluateBadge(Money.fromRupees(500), ref, today, policy)).toBe(Badge.RED);
  });

  it("returns YELLOW when pending > 0 and reference is null", () => {
    expect(evaluateBadge(Money.fromRupees(500), null, today, policy)).toBe(Badge.YELLOW);
  });
});
