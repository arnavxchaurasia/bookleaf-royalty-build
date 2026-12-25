# Production-Grade Design — within Bubble + n8n (free tier)

> **Authority:** This document is the production-grade architecture spec. It supersedes earlier notes where they conflict, and it is additive to `HLD.md` / `LLD.md` / `ROYALTY-MATH-SPEC.md`. Stack is **unchanged**: Bubble.io (app + DB + privacy) · n8n (orchestration) · LLM (prose only). No new runtime, no paid tier.
>
> **Why this is not over-engineering.** The assignment brief itself states BookLeaf is "planning a long-term migration to a fully code-based platform." The TypeScript artifact in `scripts/` is positioned as the **reference implementation of the royalty domain** for exactly that migration — and as the deterministic *oracle* that the Bubble app and the n8n node are both verified against. Making it a clean, layered domain is on-brief, not gold-plating. Bubble itself stays deliberately simple (schema + privacy + workflows + a lean UI), per the brief's "well-structured app with a basic UI over a pretty app with a messy database."

---

## 0. Company grounding (research, 2026-12-25)

From `bookleafpub.in` + the assignment Knowledge Base:
- **Single currency: INR.** All MRPs, royalty-per-copy, and payouts are whole-rupee INR. Books sell on Amazon US/UK but royalties are paid to authors in INR by bank transfer (KB).
- **Authors-owned, empathetic/partner tone** — drives the AI prompt voice (already modelled).
- **Royalty policy (canonical from the KB, not the live site):** 80/20 net-profit split; quarterly calculation; paid within 45 days of quarter end; ₹1,000 minimum payout threshold (rolls over); bank transfer.
- The live site's packages (Basic/Premium/Professional) differ from the KB's "Standard Free / Bestseller Breakthrough." **We follow the assignment KB** — package pricing is irrelevant to royalty math.

**Money-model decision:** single-currency INR, amounts carry fractions only through the 80/20 split → **store integer paise, wrap in an immutable `Money` value object.** Bubble holds rupee numbers for display; the TS/n8n domain computes in paise and converts only at the boundary. Rationale: float arithmetic on splits drifts; integer minor units + one conversion seam is the industry-standard fix and costs little here.

---

## 1. Architecture at a glance (layered, dependency-inwards)

```
          ┌───────────────────────── BUBBLE (app / DB / authz / UI) ─────────────────────────┐
          │  Data types + Option sets (enums)                                                │
          │  Privacy rules  = authorization layer (default-deny)                             │
          │  Backend API workflows = the "service layer" (trigger_one, n8n_callback,         │
          │                          recompute_on_payout, nightly_sweep, admin CRUD)         │
          │  Reusable elements = UI components (RoyaltyCard, BadgeChip, AuthorRow)            │
          │  Config (single row) = the ONLY home of tunables (no hard-coded rules in UI)     │
          └───────────────┬──────────────────────────────────────────▲──────────────────────┘
               thin webhook│ {authorId, logId, nonce} + HMAC          │ callback {logId,status,…}
                           ▼                                          │
          ┌──────────────────────────────── n8n (orchestration) ─────┴──────────────────────┐
          │  Webhook → VerifyAuth → Idempotency → Fetch(Bubble Data API) →                   │
          │  **Node 7 = the compiled domain core** (generated from scripts/domain) →          │
          │  LLM (prose only) → success|failed branch → callback → error-trigger catch       │
          └──────────────────────────────────────────────────────────────────────────────────┘
                           ▲ single source of truth (one codebase, three consumers)
          ┌────────────────┴───────────────── scripts/ (TypeScript reference domain) ─────────┐
          │  domain/   pure, no IO — Money, BookStatus, Badge, PayoutSchedule, RoyaltyPolicy, │
          │            RoyaltyCalculator, Result, Anomaly   ← encapsulation + abstraction here │
          │  ports/    AuthorRepository, BookRepository (interfaces)                          │
          │  adapters/ CsvRepository (seed/oracle)   [BubbleApiRepository = conceptual twin]  │
          │  app/      composition root (wire config → repos → calculator)                    │
          │  cli/      oracle runner + transform                                              │
          │  tests/    VO + calculator + schedule + parity (vs n8n node)                      │
          └──────────────────────────────────────────────────────────────────────────────────┘
```

**Rule of dependency:** `domain/` depends on nothing. `ports/` are interfaces owned by the domain. `adapters/` depend on ports, never the reverse. `app/` (composition root) is the only place that knows concrete adapters + config — classic **Dependency Inversion**.

---

## 2. The domain model (scripts/domain — pure, framework-free)

Each concept is a named module with one responsibility. This is where "encapsulation / abstraction" actually lives.

| Module | Kind | Responsibility & the concept it embodies |
|---|---|---|
| `money.ts` | Value Object | Immutable INR amount in **integer paise**. `fromRupees`, `fromPaise`, `plus`, `minus`, `clampNonNegative`, `isZero`, `gte`, `format()` (`₹1,000` en-IN). No public mutation. Encapsulation + no float drift. |
| `clock.ts` | Port | `Clock { today(): CalendarDate }`. Injected everywhere time is read → deterministic tests, no `new Date()` buried in logic. |
| `calendar-date.ts` | Value Object | UTC-midnight date; `daysSince`, `parse(): Result`, `toIso`. Removes ad-hoc date math. |
| `book-status.ts` | Value Object | Parses raw status → `{ kind: 'published' | 'in_production', recognized: boolean }`. Vocabulary lives here, not scattered `includes()`. |
| `badge.ts` | Enum + policy fn | `Badge = GREEN|YELLOW|RED|NA`. `evaluate(pending: Money, ref: CalendarDate|null, today, policy): Badge`. The traffic-light rule, in ONE place. |
| `payout-schedule.ts` | **Strategy** | `PayoutSchedule { nextExpectedPayout(from): CalendarDate; label: string }`. `QuarterlyPayoutSchedule(settlementWindowDays)` is the concrete strategy. **This removes the `payout_cycle` hard-code** (finding #1): cadence is now a real abstraction selected by policy, not a dead label. |
| `royalty-policy.ts` | Value Object | Bundles `overdueDays`, `minPayout: Money`, `schedule: PayoutSchedule`. Built once from `Config`. Nothing downstream reads raw config numbers. |
| `anomaly.ts` | Typed error | `Anomaly { code: AnomalyCode; message; bookKey? }`, `AnomalyCode = OVER_PAYMENT | PENDING_MISMATCH | UNRECOGNIZED_STATUS | MISSING_REFERENCE_DATE`. Replaces string-concatenated anomalies with structured, testable data. |
| `result.ts` | Result type | `Result<T,E> = Ok<T> | Err<E>`; `ok/err/map/isOk`. Parsing + loading return `Result` instead of throwing — **errors are values, handled end-to-end**. |
| `entities.ts` | Entities | `Book`, `Author` domain types holding `Money`/`CalendarDate` (not raw numbers). |
| `royalty-calculator.ts` | Domain Service | Pure: `computeBook(book, today, policy)` and `computeAuthor(author, books, today, policy)`. Orchestrates the VOs; emits `ComputedAuthor` + `Anomaly[]`. The only place math composes. |

### Behaviours the model now guarantees (fixes the review findings)
1. **#1 Config-driven cadence** — `PayoutSchedule` strategy; `payout_cycle` is no longer a lie. Monthly/annual become new strategies, zero calculator change.
2. **#3 Boundary** — `QuarterlyPayoutSchedule` uses `>=` so a date *on* a quarter-end settles from that quarter.
3. **#4 Formatting** — all author-facing amounts go through `Money.format()`, so `₹3,570` not `₹3570`, consistently.
4. **#2 Overdue semantics** — documented explicitly in `badge.ts`: the reference date is "most recent payout, else publication date." Where the balance-age model is wanted later, it's a one-function change behind the same signature.
5. **#5 Status vocabulary** — centralised in `book-status.ts` with exact-stage recognition + a `recognized` flag surfaced as an `Anomaly`, not silent.

---

## 3. Ports & adapters (testability + the Bubble/n8n seam)

- `ports/repositories.ts` — `AuthorRepository { getAll(): Promise<Result<Author[]>> }`, `BookRepository { byAuthor(key): ... }`. The domain speaks to **interfaces**.
- `adapters/csv-repository.ts` — reads `data/transformed/*.csv` (seed + oracle). RFC-4180 parse returns `Result`.
- `adapters/bubble-api-repository.ts` — **conceptual twin**: documents the exact Bubble Data API calls n8n's fetch nodes make, so the port contract and the live n8n fetch are provably the same shape. (n8n runs this at runtime; the adapter is the spec + a local integration test double.)
- `app/composition-root.ts` — the **only** module that imports concrete adapters and reads `Config`. Everything else receives dependencies. Swapping CSV ↔ Bubble is a one-line change here.

**Single-source-of-truth pipeline:** `build-n8n-math.ts` bundles `scripts/domain/*` (pure, IO-free by construction) into n8n **Node 7**. `parity.test.ts` asserts the oracle and the generated node produce identical output on the dataset. One domain, three consumers (oracle, n8n, and the values Bubble caches), no drift.

---

## 4. Bubble as a layered app (no-code, but the discipline maps)

Keep Bubble lean; apply the concepts through its native primitives:

| OO / production concept | Bubble realisation |
|---|---|
| Enum | **Option sets** (`Role`, `BookStatus`, `PayoutStatus`, `StatusBadge`, `LogStatus`, `PrintPartner`, `Platform`) |
| Encapsulated config | **`Config` single row** — the ONLY source of `overdue_days`, `payout_cycle`, `settlement_window_days`, `min_payout_threshold`, `webhook_url`. No rule literal anywhere in the UI. |
| Authorization layer | **Privacy rules**, default-deny, owner + admin grants |
| Service layer / methods | **Backend API workflows**: `trigger_one(author)`, `n8n_callback`, `recompute_on_payout` (DB trigger), `nightly_overdue_sweep`, and the **admin CRUD** workflows below |
| Reusable component | **Reusable elements**: `BadgeChip` (bound to `status_badge`), `RoyaltyCard` (per-book figures), `AuthorRow` (admin list) — built once, reused in author + admin views |
| Derived/cached read model | Documented **denormalized cache fields** recomputed by the trigger + sweep (the Bubble-vs-RDBMS trade-off, already in README §2) |

### 4.1 Manageability — the "add a new author" mechanism (NEW)
Bubble is the **source of truth after seeding**; the transform script is a one-time seeder, not a sync. So day-2 management must be first-class in the admin UI, not raw-table editing:

- **Admin → New Author** form: creates an `Author`, and (optionally) sends a Bubble sign-up invite so the author gets a login linked via `User.Author`. Validates unique email.
- **Admin → New Book** form: creates a `Book`, links `Author`, sets `status` (option set), `mrp`, `author_royalty_per_copy`, `print_partner`, `available_on`. In-production books carry no figures.
- **Admin → Record Payout** form (the important one): creates a `Payout` row **and** updates `Book.royalty_paid` + `last_payout_date`, which fires `recompute_on_payout` → caches + badges refresh automatically. This is the single sanctioned way money state changes, so the read model can never silently drift from reality.
- **Edit/Archive**: edit forms reuse the create components; "archive" (soft-delete flag) over hard-delete, matching the least-destructive principle.

This closes the loop: new authors/books/payouts flow through workflows that keep every cached aggregate and badge correct, with no manual recompute.

---

## 5. End-to-end error & lifecycle handling (one table, both systems)

| Stage | Failure | Detection | Handling | Surfaced to |
|---|---|---|---|---|
| Trigger | double-click | Bubble guard (no `pending`/`processing` log) + n8n static-data `logId` | one log, one email | admin toast |
| Webhook | bad/missing secret | n8n `VerifyAuth` (timing-safe) | 401, stop | n/a (rejected) |
| Fetch | Bubble Data API down | HTTP node throws | 1 retry/2s → `Err` → callback `failed` | log + admin |
| Domain | over-payment / mismatch / unknown status / missing date | `Anomaly` emitted by calculator | computed values clamped + anomaly recorded on log | admin (log.anomalies) |
| LLM | timeout / empty | IF `ai_ok` false | callback `failed` + reason | log + admin |
| Callback | Bubble unreachable | n8n HTTP error | error-trigger catch → retry callback | log stays reconcilable |
| Bubble wait | n8n never responds | API-connector timeout | UI error state (not a spinner); log reconcilable to `failed` | admin |
| Data change | new payout/book | `recompute_on_payout` | caches + badges recomputed | author + admin views |
| Time drift | pending crosses 90d | `nightly_overdue_sweep` | badge YELLOW→RED without a write | author + admin |

`NotificationLog.status` state machine: `pending → processing → success | failed`. Every terminal state is written by exactly one path; nothing fails silently.

---

## 6. What changes vs. what stays

**Changes (this effort):**
- `scripts/` refactored into `domain / ports / adapters / app / cli` with the VOs + strategy above (kills findings #1–#5).
- `Money` in integer paise end-to-end; rupee conversion only at the Bubble/display boundary.
- Admin CRUD (New Author / New Book / Record Payout) added to the Bubble runbook.
- Docs updated to point here.

**Stays (unchanged, by design):**
- Bubble + n8n + LLM stack, free tier.
- The n8n graph shape and security model (HMAC, secrets in credentials).
- The deterministic-math / prose-only-LLM split.
- The single-source-of-truth generation of Node 7 from the domain.

---

## 7. Acceptance for "production-grade"
1. `domain/` has zero imports from `fs`/`path`/`node:*` or any adapter (enforced by a lint test).
2. No business rule literal (90, 45, 1000, "quarterly") appears outside `Config`/`RoyaltyPolicy`/`PayoutSchedule`.
3. All money is `Money`; no raw `+`/`-` on rupee numbers in the domain; `grep` finds no `₹${number}` outside `Money.format`.
4. Parsing/loading returns `Result`; the only `throw`s are programmer-error guards.
5. `parity.test.ts` green: oracle == generated n8n node on the dataset.
6. New unit tests: Money (no drift), PayoutSchedule (incl. `>=` boundary), Badge matrix (incl. reachable YELLOW), Anomaly cases.
7. Bubble: adding an author + book + recording a payout via the admin UI updates caches/badges with no manual step.
