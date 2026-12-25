import { CsvAuthorRepository, CsvBookRepository } from "../adapters/csv-repository.js";
import { CalendarDate } from "../domain/calendar-date.js";
import { SystemClock, type Clock } from "../domain/clock.js";
import { err, ok, type Result } from "../domain/result.js";
import { computeAll, type ComputedAuthor } from "../domain/royalty-calculator.js";
import { RoyaltyPolicy, type RoyaltyPolicyConfig } from "../domain/royalty-policy.js";

export const DEFAULT_CONFIG: RoyaltyPolicyConfig = {
  overdue_days: 90,
  payout_cycle: "quarterly",
  settlement_window_days: 45,
  min_payout_threshold: 1000,
};

export interface OracleRunOptions {
  readonly dirPath: string;
  readonly today?: string;
  readonly config?: RoyaltyPolicyConfig;
  readonly clock?: Clock;
}

export async function runOracleFromCsv(
  options: OracleRunOptions
): Promise<Result<{ today: CalendarDate; authors: ComputedAuthor[] }>> {
  const clock = options.clock ?? new SystemClock();
  let today: CalendarDate;

  if (options.today) {
    const parsed = CalendarDate.parse(options.today);
    if (!parsed.ok) return err(`Invalid --today date: ${parsed.error}`);
    today = parsed.value;
  } else {
    today = clock.today();
  }

  let policy: RoyaltyPolicy;
  try {
    policy = RoyaltyPolicy.fromConfig(options.config ?? DEFAULT_CONFIG);
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  }

  const authorRepo = new CsvAuthorRepository(options.dirPath);
  const bookRepo = new CsvBookRepository(options.dirPath);

  const [authorsRes, booksRes] = await Promise.all([
    authorRepo.getAll(),
    bookRepo.getAll(),
  ]);

  if (!authorsRes.ok) return authorsRes;
  if (!booksRes.ok) return booksRes;

  const computed = computeAll(authorsRes.value, booksRes.value, today, policy);
  return ok({ today, authors: computed });
}
