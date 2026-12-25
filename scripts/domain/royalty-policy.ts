import { Money } from "./money.js";
import { scheduleFromConfig, type PayoutSchedule } from "./payout-schedule.js";

export interface RoyaltyPolicyConfig {
  readonly overdue_days: number;
  readonly payout_cycle: string;
  readonly settlement_window_days: number;
  readonly min_payout_threshold: number;
}

export class RoyaltyPolicy {
  readonly overdueDays: number;
  readonly minPayout: Money;
  readonly schedule: PayoutSchedule;

  private constructor(
    overdueDays: number,
    minPayout: Money,
    schedule: PayoutSchedule
  ) {
    this.overdueDays = overdueDays;
    this.minPayout = minPayout;
    this.schedule = schedule;
  }

  static fromConfig(config: RoyaltyPolicyConfig): RoyaltyPolicy {
    if (!Number.isFinite(config.overdue_days) || config.overdue_days < 0) {
      throw new Error(`Invalid overdue_days: ${String(config.overdue_days)}`);
    }
    const minPayout = Money.fromRupees(config.min_payout_threshold);
    const schedule = scheduleFromConfig(
      config.payout_cycle,
      config.settlement_window_days
    );
    return new RoyaltyPolicy(Math.trunc(config.overdue_days), minPayout, schedule);
  }
}
