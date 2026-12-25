import { describe, expect, it } from "vitest";
import { Money } from "./money.js";

describe("Money value object", () => {
  it("stores integer paise and converts from rupees accurately", () => {
    expect(Money.fromRupees(399).toPaise()).toBe(39900);
    expect(Money.fromRupees(399).toRupees()).toBe(399);
    expect(Money.zero().isZero()).toBe(true);
  });

  it("prevents float drift (0.1 + 0.2 === 0.3)", () => {
    const sum = Money.fromRupees(0.1).plus(Money.fromRupees(0.2));
    expect(sum.equals(Money.fromRupees(0.3))).toBe(true);
    expect(sum.toPaise()).toBe(30);
  });

  it("minus into negative and clampNonNegative returns zero", () => {
    const earned = Money.fromRupees(500);
    const paid = Money.fromRupees(550);
    const diff = earned.minus(paid);
    expect(diff.isNegative()).toBe(true);
    expect(diff.clampNonNegative().isZero()).toBe(true);
    expect(earned.toRupees()).toBe(500); // immutable
  });

  it("supports gte, lt, and equals comparisons", () => {
    const a = Money.fromRupees(1000);
    const b = Money.fromRupees(850);
    expect(a.gte(b)).toBe(true);
    expect(b.lt(a)).toBe(true);
    expect(a.equals(Money.fromPaise(100000))).toBe(true);
  });

  it("formats INR with en-IN grouping and no decimals when whole", () => {
    expect(Money.fromPaise(357000).format()).toBe("₹3,570");
    expect(Money.fromPaise(100000).format()).toBe("₹1,000");
    expect(Money.fromRupees(123456).format()).toBe("₹1,23,456");
    expect(Money.fromPaise(123450).format()).toBe("₹1,234.50");
  });

  it("rejects non-finite numbers", () => {
    expect(() => Money.fromRupees(Number.NaN)).toThrow();
    expect(() => Money.fromRupees(Number.POSITIVE_INFINITY)).toThrow();
  });
});
