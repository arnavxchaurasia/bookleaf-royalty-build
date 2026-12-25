import { err, ok, type Result } from "./result.js";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Immutable UTC-midnight calendar date value object.
 */
export class CalendarDate {
  private readonly utcMs: number;

  private constructor(utcMs: number) {
    this.utcMs = utcMs;
  }

  static fromYmd(year: number, month: number, day: number): Result<CalendarDate> {
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      return err(`Invalid calendar date: ${year}-${month}-${day}`);
    }
    const ms = Date.UTC(year, month - 1, day);
    const d = new Date(ms);
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() + 1 !== month ||
      d.getUTCDate() !== day
    ) {
      return err(`Non-existent calendar date: ${year}-${month}-${day}`);
    }
    return ok(new CalendarDate(ms));
  }

  static fromDate(date: Date): Result<CalendarDate> {
    if (Number.isNaN(date.getTime())) {
      return err("Invalid Date instance");
    }
    const ms = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return ok(new CalendarDate(ms));
  }

  static parse(value: string): Result<CalendarDate> {
    if (typeof value !== "string") {
      return err(`Expected date string, got ${typeof value}`);
    }
    const trimmed = value.trim();
    if (!trimmed) {
      return err("Empty date string");
    }
    const match = ISO_DATE_RE.exec(trimmed);
    if (match) {
      return CalendarDate.fromYmd(
        Number(match[1]),
        Number(match[2]),
        Number(match[3])
      );
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return err(`Invalid date string: "${trimmed}"`);
    }
    return CalendarDate.fromDate(parsed);
  }

  get year(): number {
    return new Date(this.utcMs).getUTCFullYear();
  }

  get month(): number {
    return new Date(this.utcMs).getUTCMonth() + 1;
  }

  get day(): number {
    return new Date(this.utcMs).getUTCDate();
  }

  daysSince(other: CalendarDate): number {
    return Math.floor((this.utcMs - other.utcMs) / MS_PER_DAY);
  }

  addDays(days: number): CalendarDate {
    return new CalendarDate(this.utcMs + Math.trunc(days) * MS_PER_DAY);
  }

  gte(other: CalendarDate): boolean {
    return this.utcMs >= other.utcMs;
  }

  gt(other: CalendarDate): boolean {
    return this.utcMs > other.utcMs;
  }

  equals(other: CalendarDate): boolean {
    return this.utcMs === other.utcMs;
  }

  toIso(): string {
    return new Date(this.utcMs).toISOString().slice(0, 10);
  }
}
