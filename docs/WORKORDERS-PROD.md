# Production-Grade Refactor — Workorders

> Governed by `docs/PROD-DESIGN.md`. Goal: refactor `scripts/` into a clean layered domain (encapsulation, abstraction, DI, Result-based errors, `Money` in paise, config-driven `PayoutSchedule`) **without changing the stack** and **without breaking the single-source-of-truth pipeline** (oracle == generated n8n Node 7).
>
> Tags: **`[MODEL]`** a coding model runs it end-to-end and commits. **`[HUMAN]`** you click in Bubble; the `[MODEL]` block writes the runbook.
>
> **Golden rule for every `[MODEL]` block:** run `npm test` before and after. The suite (incl. `parity.test.ts`) must be green at the end of each WO. If a WO changes author-facing output (money formatting), update the tests and `docs/TEST-PLAN.md` expected values in the SAME WO. Never leave the tree red.

## Firing order (strict — each depends on the previous)

| WO | What | Who | Fixes |
|---|---|---|---|
| WO-P1 | Core value objects: `Money`, `CalendarDate`, `Clock`, `Result`, `Anomaly` + tests | `[MODEL]` | foundation |
| WO-P2 | `BookStatus`, `Badge`, `PayoutSchedule` (strategy), `RoyaltyPolicy` + tests | `[MODEL]` | #1 #3 #4 #5 |
| WO-P3 | `RoyaltyCalculator` + ports + `CsvRepository` + composition root; rewire CLI | `[MODEL]` | layering |
| WO-P4 | Regenerate n8n Node 7 from `domain/`; purity + no-hardcode guard tests | `[MODEL]` | no drift |
| WO-P5 | Admin CRUD (New Author / New Book / Record Payout) runbook section | `[MODEL]` writes → `[HUMAN]` | manageability |

---

## WO-P1 — Core value objects  `[MODEL]`

=== PASTE ===
Read `docs/PROD-DESIGN.md §2–3`. You are refactoring `scripts/` into a layered domain. This WO ONLY adds foundational value objects under `scripts/domain/` — no behaviour change to the oracle yet. Run `npm test` first and confirm 14 green.

CREATE (pure, zero IO — no `fs`/`path`/`node:*` imports):
- `scripts/domain/money.ts` — immutable `Money` value object holding **integer paise**, currency fixed INR.
  - Static: `Money.fromRupees(n: number)` (reject non-finite; round to nearest paisa), `Money.fromPaise(n: number)`, `Money.zero()`.
  - Instance: `plus(m)`, `minus(m)`, `clampNonNegative()`, `isZero()`, `isNegative()`, `gte(m)`, `lt(m)`, `equals(m)`, `toRupees(): number`, `toPaise(): number`, `format(): string` → `₹1,000` style (en-IN grouping, no decimals when whole).
  - No setters; every op returns a new `Money`.
- `scripts/domain/calendar-date.ts` — UTC-midnight date VO. `CalendarDate.parse(s): Result<CalendarDate>`, `daysSince(other): number`, `addDays(n): CalendarDate`, `toIso(): string`, `equals`.
- `scripts/domain/clock.ts` — `interface Clock { today(): CalendarDate }` + `SystemClock` + `FixedClock(iso)` for tests.
- `scripts/domain/result.ts` — `type Result<T,E=string> = {ok:true,value:T} | {ok:false,error:E}` + `ok()`, `err()`, `isOk()`, `map()`.
- `scripts/domain/anomaly.ts` — `enum AnomalyCode { OVER_PAYMENT, PENDING_MISMATCH, UNRECOGNIZED_STATUS, MISSING_REFERENCE_DATE }` + `interface Anomaly { code: AnomalyCode; message: string; bookKey?: string }`.

TESTS (`scripts/domain/*.test.ts`, vitest):
- Money: `fromRupees(399).toPaise()===39900`; `0.1+0.2` style drift is impossible (compute via paise); `minus` into negative then `clampNonNegative()` is zero; `format()` gives `₹3,570` for 357000 paise and `₹1,000` for threshold.
- CalendarDate: parse valid/invalid → Result; `daysSince` across months correct; bad string → `err`.

ACCEPTANCE: new tests pass; existing 14 still pass (you have not touched the oracle yet); no `domain/` file imports Node built-ins.
=== END PASTE ===

---

## WO-P2 — Status, Badge, Schedule, Policy  `[MODEL]`

=== PASTE ===
Read `docs/PROD-DESIGN.md §2` and `docs/ROYALTY-MATH-SPEC.md`. Add the rule-bearing domain modules. Still no change to the oracle's public output. `npm test` green before starting.

CREATE under `scripts/domain/`:
- `book-status.ts` — `parseBookStatus(raw): { kind: 'published' | 'in_production'; recognized: boolean }`. Centralise the vocabulary (keep the existing token sets) but prefer whole-word/stage matching so "Reproduction"/"Inactive" don't misfire (review finding #5). Unrecognised → default `published` + `recognized:false`.
- `badge.ts` — `enum Badge { GREEN, YELLOW, RED, NA }` and `evaluateBadge(pending: Money, reference: CalendarDate | null, today: CalendarDate, policy: RoyaltyPolicy): Badge`. Rules: in-production handled by caller (NA); `pending.isZero()` → GREEN; else days = reference ? today.daysSince(reference) : 0, `> policy.overdueDays` → RED else YELLOW. Document in a comment that `reference` = most-recent-payout-else-publication (finding #2 semantics).
- `payout-schedule.ts` — `interface PayoutSchedule { nextExpectedPayout(from: CalendarDate): CalendarDate; readonly label: string }`. Implement `QuarterlyPayoutSchedule(settlementWindowDays)`: next quarter-end **on or after** `from` (use `>=`, fixing finding #3), then `addDays(settlementWindowDays)`; `label='quarterly'`. Export a factory `scheduleFromConfig(payout_cycle, settlementWindowDays)` that returns the quarterly strategy for `'quarterly'` and **throws a clear error for unknown cycles** (so a bad Config fails loudly instead of silently mislabelling — this is the real fix for finding #1).
- `royalty-policy.ts` — `class RoyaltyPolicy` (or frozen object) from Config: `overdueDays: number`, `minPayout: Money`, `schedule: PayoutSchedule`. Built once via `RoyaltyPolicy.fromConfig({overdue_days, payout_cycle, settlement_window_days, min_payout_threshold})`.

TESTS:
- PayoutSchedule: `from=2026-12-25` → quarter-end `2026-12-31` → +45 → `2027-02-14`. Boundary: `from=2026-12-31` → settles from `2026-12-31` (not next year). Unknown cycle → throws.
- Badge: full matrix incl. a **reachable YELLOW** (pending>0, reference 30 days before today) and RED (reference 120 days before).

ACCEPTANCE: new tests pass; existing 14 still pass; `grep` for `"quarterly"` as a behavioural branch finds it ONLY in `payout-schedule.ts`.
=== END PASTE ===

---

## WO-P3 — Calculator, ports, adapter, composition root  `[MODEL]`

=== PASTE ===
Read `docs/PROD-DESIGN.md §2–3`. Now rewire the oracle to USE the domain, keeping its JSON output contract stable so `parity.test.ts` stays meaningful. `npm test` green before starting.

CREATE:
- `scripts/domain/entities.ts` — `Book` (holds `Money` for earned/paid/pending, `CalendarDate|null` for dates, status via book-status), `Author`.
- `scripts/domain/royalty-calculator.ts` — pure domain service:
  - `computeBook(book, today: CalendarDate, policy): ComputedBook` — uses `Money` arithmetic (earned.minus(paid).clampNonNegative()), emits `Anomaly[]` (OVER_PAYMENT when paid>earned; PENDING_MISMATCH vs provided; UNRECOGNIZED_STATUS from book-status; MISSING_REFERENCE_DATE when published+pending but no payout/publication date), badge via `evaluateBadge`.
  - `computeAuthor(...)`, `computeAll(...)`.
  - Author-facing strings go through `Money.format()`; `next_payout_sentence` uses `policy.schedule` + `policy.minPayout` (below-threshold rollover message; else the scheduled-date message).
- `scripts/ports/repositories.ts` — `interface AuthorRepository`, `interface BookRepository` returning `Result`.
- `scripts/adapters/csv-repository.ts` — move the existing CSV parse + `loadFromTransformedDir` here, returning `Result` and domain entities (convert rupee CSV numbers → `Money.fromRupees`).
- `scripts/app/composition-root.ts` — the ONLY module importing concrete adapters + reading Config; wires config→`RoyaltyPolicy`→repo→calculator and returns computed authors.
- Rewire `scripts/royalty-oracle.ts` to be a THIN CLI over the composition root (keep the same CLI flags `<dir> --today= --json-only` and the same table/JSON shape). Keep the `<N8N_MATH_START/END>` markers around the pure domain the generator needs (see WO-P4) OR update the generator — your choice, but keep them in sync.

OUTPUT-CONTRACT NOTE: numeric JSON fields (`total_earned`, etc.) stay **rupee numbers** (`Money.toRupees()`) so Bubble + the LLM prompt are unaffected; only the human-readable `next_payout_sentence`/book lines gain `₹x,xxx` grouping. Update `parity.test.ts`, `royalty-oracle.test.ts`, and the expected sentences in `docs/TEST-PLAN.md` to the formatted values (e.g. `₹2,546`).

ACCEPTANCE: `npm run oracle data/transformed` prints the same figures as before (grouping aside); all tests green; no business-rule literal (90/45/1000/"quarterly") appears in `royalty-calculator.ts`.
=== END PASTE ===

---

## WO-P4 — Regenerate n8n Node 7 + guard tests  `[MODEL]`

=== PASTE ===
Read `docs/PROD-DESIGN.md §3 and §7`. The n8n Code node can't import local files, so Node 7 must be a single self-contained script. Update the generator and prove no drift.

DO:
1. Update `scripts/build-n8n-math.ts` to bundle the pure domain (`scripts/domain/*`, excluding `.test.ts` and anything importing `node:*`) into one dependency-ordered, import/export-stripped script, then inject it + the existing n8n adapter shim into `n8n/royalty-summary.workflow.json` Node `7. Code: Compute + Verify Math`. Prefer esbuild (bundle, format=iife, platform=neutral) if available; else concatenate modules in topological order stripping `import`/`export`. Keep the `// AUTO-GENERATED … DO NOT EDIT BY HAND` banner.
2. Keep the Node-7 adapter (maps Bubble Data API shape → domain `Book`/`Author`, builds the prompt) consuming the new calculator; outputs the same JSON the LLM node expects.
3. Add guard tests:
   - `scripts/domain/_purity.test.ts` — asserts no file in `scripts/domain/` contains `from "node:` / `require(` / `fs.`/`path.` (domain stays pure).
   - `scripts/_no-hardcode.test.ts` — asserts the literals `90`, `45`, `1000`, `"quarterly"` do NOT appear in `royalty-calculator.ts` or `badge.ts` (they must come from `RoyaltyPolicy`/`PayoutSchedule`).
4. Run `npm run build:n8n-math` then `npm test`. `parity.test.ts` must prove oracle == generated node on the dataset.

ACCEPTANCE: workflow JSON still imports (valid JSON, 21 nodes); Node 7 is self-contained (no imports); parity + purity + no-hardcode tests green; `docs/SECURITY-SCRUB.md` re-checked (regenerate if the block says to) — still no secrets.
=== END PASTE ===

---

## WO-P5 — Admin CRUD runbook  `[MODEL]` writes, `[HUMAN]` executes

=== PASTE ===
Read `docs/PROD-DESIGN.md §4.1` and `docs/BUBBLE-RUNBOOK.md`. Append a new section **"10. Admin CRUD — managing authors, books & payouts"** to `docs/BUBBLE-RUNBOOK.md` (do not rewrite earlier sections).

Write click-by-click steps for three admin forms, each as a Bubble workflow ("When … / Only when … / Do …"):
1. **New Author** — create `Author`; validate unique `email`; optionally trigger a Bubble sign-up invite so a `User` is created with `role=author` and `User.Author` linked. Reuse an input group as a component.
2. **New Book** — create `Book`, link `Author` (dropdown of Authors), set `status`/`mrp`/`author_royalty_per_copy`/`print_partner`/`available_on`; in-production books leave figures blank.
3. **Record Payout** (the important one) — create a `Payout` row AND update the parent `Book.royalty_paid` (+= amount) and `last_payout_date`; this MUST fire the `recompute_on_payout` DB trigger so caches + badges refresh with no manual step. Guard against negative/over-payment (warn if amount would exceed earned).
Add: edit forms reuse the create components; prefer an `archived` flag over hard-delete. Include a one-line verification per form (e.g. "record a ₹500 payout → the author's badge/pending updates on the author portal without a refresh-all").

ACCEPTANCE: following the section, an admin can add an author, add a book, and record a payout entirely in-UI, and the author portal reflects it via the existing recompute trigger.
=== END PASTE ===

---

## After all five
- Re-run `docs/TEST-PLAN.md` against the live app (the money strings now show `₹x,xxx` grouping).
- Update `README.md §7` learning notes with what the refactor taught you (feeds WO-N8).
- The stack, the n8n graph, and the submission deliverables are unchanged — this hardened the code *inside* the assignment's constraints.
