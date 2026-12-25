import { describe, expect, it } from "vitest";
import { CalendarDate } from "./calendar-date.js";
import { FixedClock } from "./clock.js";

describe("CalendarDate & Clock", () => {
  it("parses valid ISO dates and rejects invalid ones with Result", () => {
    const valid = CalendarDate.parse("2026-12-25");
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.toIso()).toBe("2026-12-25");
      expect(valid.value.year).toBe(2026);
      expect(valid.value.month).toBe(12);
      expect(valid.value.day).toBe(25);
    }

    expect(CalendarDate.parse("").ok).toBe(false);
    expect(CalendarDate.parse("not-a-date").ok).toBe(false);
    expect(CalendarDate.parse("2026-02-30").ok).toBe(false);
  });

  it("computes daysSince across months and addDays accurately", () => {
    const d1 = CalendarDate.parse("2026-10-15");
    const d2 = CalendarDate.parse("2026-12-25");
    expect(d1.ok && d2.ok).toBe(true);
    if (d1.ok && d2.ok) {
      expect(d2.value.daysSince(d1.value)).toBe(71);
      expect(d1.value.addDays(71).equals(d2.value)).toBe(true);
    }
  });

  it("FixedClock returns deterministic CalendarDate", () => {
    const clock = new FixedClock("2026-12-25");
    expect(clock.today().toIso()).toBe("2026-12-25");
  });
});
