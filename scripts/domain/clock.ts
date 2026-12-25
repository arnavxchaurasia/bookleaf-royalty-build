import { CalendarDate } from "./calendar-date.js";

export interface Clock {
  today(): CalendarDate;
}

export class SystemClock implements Clock {
  today(): CalendarDate {
    const res = CalendarDate.fromDate(new Date());
    if (!res.ok) {
      throw new Error(res.error);
    }
    return res.value;
  }
}

export class FixedClock implements Clock {
  private readonly fixedDate: CalendarDate;

  constructor(isoDate: string) {
    const res = CalendarDate.parse(isoDate);
    if (!res.ok) {
      throw new Error(`FixedClock invalid date "${isoDate}": ${res.error}`);
    }
    this.fixedDate = res.value;
  }

  today(): CalendarDate {
    return this.fixedDate;
  }
}
