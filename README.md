# BookLeaf Publishing — Author Royalty Dashboard & Automated Notification System

> **Stack:** Bubble.io (application + database + privacy rules) · n8n (workflow orchestration) · LLM API (prose-only email authoring)  
> **Supporting Code Artifacts:** TypeScript data transform (`scripts/transform.ts`), deterministic math oracle (`scripts/royalty-oracle.ts`), and importable n8n workflow (`n8n/royalty-summary.workflow.json`).
>
> **Architecture:** see [`docs/PROD-DESIGN.md`](docs/PROD-DESIGN.md) — the production-grade domain design (layered domain/ports/adapters, `Money` in integer paise, config-driven `PayoutSchedule` strategy, admin CRUD) built within the free-tier Bubble + n8n stack.

---

## 1. Overview

BookLeaf Publishing's Author Royalty Dashboard gives authors a private portal to view their books, sales, payouts, and status badges, while giving admins a consolidated view of all authors and one-click (or bulk) AI-written royalty summary emails.

```
          ┌───────────────────────────── BUBBLE APP ──────────────────────────────┐
          │  Data: User · Author · Book · RoyaltyRecord · Payout · NotificationLog │
          │        · Config                                                        │
          │  UI:   Author Portal (own data)   |   Admin Portal (all data)          │
          │  Rules: row-level privacy (author = own; admin = all)                  │
          │  Logic: cached aggregates via DB triggers · nightly overdue sweep      │
          └───────────────┬───────────────────────────────────▲───────────────────┘
                          │ (1) webhook: {authorId, logId, nonce} + HMAC/secret    │ (5) callback:
                          │                                                        │  {logId, status,
                          ▼                                                        │   emailBody, ts}
          ┌─────────────────────────────── n8n ────────────────────────────────────┐
          │  Webhook → Verify Auth → Idempotency → Fetch Author/Books/Payouts      │
          │  → Compute + Verify Math (ROYALTY-MATH-SPEC.md)                        │
          │  → AI Node (prose only) → [ok] Assemble → (SMTP) → Callback Success    │
          │                         → [err] Catch → Callback Failed                │
          └───────────────┬───────────────────────────────────┬────────────────────┘
                          │ (3) structured data + prompt       │ (4b optional) email
                          ▼                                     ▼
                    ┌───────────┐                        ┌───────────┐
                    │  LLM API  │                        │   SMTP    │
                    └───────────┘                        └───────────┘
```

- **Live Bubble App URL:** `[Pending Bubble Build — add live URL after Bubble deployment]`
- **Demo Accounts:** `[Pending Bubble Build — add 1 author + 1 admin test login]`

---

## 2. Database Schema & Why

### Entities & Relationships
- **`User`** (Bubble built-in): `role` (`author` | `admin`), `Author` (reference to `Author`, null for admins).
- **`Author`**: `name`, `city`, `email`, plus cached aggregates (`total_earned`, `total_paid`, `total_pending`, `payout_status`).
- **`Book`**: canonical link `Author` → `Author`; metadata (`title`, `isbn`, `genre`, `status`, `publication_date`, `mrp`, `author_royalty_per_copy`, `print_partner`, `available_on`), plus authoritative royalty fields (`copies_sold`, `royalty_earned`, `royalty_paid`, `royalty_pending`, `last_payout_date`, `status_badge`).
- **`Payout`** *(D1 UI projection only)*: one row per book with `royalty_paid > 0` (`Book`, `Author`, `amount`, `payout_date`) for the admin payout-history UI. **Math never sums `Payout`** — `Book` fields are authoritative, avoiding double-counting. *(No `RoyaltyRecord` entity; the real dataset is flat per-book.)*
- **`NotificationLog`**: `Author`, `idempotencyKey`, `status` (`pending` | `processing` | `success` | `failed`), `triggered_by`, `triggered_at`, `completed_at`, `email_body`, `error_message`.
- **`Config`**: single-row configuration (`overdue_days=90`, `payout_cycle="quarterly"`, `settlement_window_days=45`, `min_payout_threshold=1000`, `webhook_url`).

### Bubble-vs-RDBMS Trade-Off & Deliberate Denormalization
In a traditional RDBMS, `total_earned`, `total_paid`, `total_pending`, and `status_badge` would be computed via SQL `SUM`/`GROUP BY` views. Bubble's free plan does not support cheap server-side joins or aggregations across repeating groups—live aggregation on every page load degrades latency and risks capacity throttling.

Therefore, we use **deliberate, documented denormalization**:
1. **Cached aggregate fields** on `Book` and `Author` for O(1) page reads.
2. **Database trigger workflows (`recompute_on_payout`)** that recompute `Book` and `Author` caches whenever a `Payout` or `RoyaltyRecord` changes.
3. **Nightly scheduled sweep (`nightly_overdue_sweep`)** at 02:00 to re-evaluate time-derived `status_badge` values (a book can cross the `> 90` day threshold and flip from `YELLOW` to `RED` without any record write).

---

## 3. Bubble ↔ n8n Integration

### Why Thin Webhooks + Data API Fetch?
Bubble sends only `{ authorId, logId, nonce }` to n8n rather than embedding the full author/book/payout payload. n8n then fetches the latest records directly from the Bubble Data API (`/Author/{id}`, `/Book`, `/Payout`). This keeps Bubble as the **single source of truth**, ensures figures are fresh at send time, and minimizes sensitive data in the webhook payload.

### Contracts
1. **Bubble → n8n Webhook (`POST`)**: `{ authorId, logId, nonce }` with `X-Signature` (HMAC-SHA256 of raw body) or `X-Secret`.
2. **n8n → Bubble Data API (`GET`)**: Authenticated via Bearer Admin Token stored in n8n credentials.
3. **n8n → Bubble Callback (`POST /api/1.1/wf/n8n_callback`)**: `{ logId, status, emailBody, errorMessage, completedAt }` authenticated via `X-Secret`.

### Webhook Security
n8n node `2a. Verify Auth` validates either `X-Signature` (constant-time HMAC-SHA256 comparison over raw body) or `X-Secret`. Unauthenticated requests immediately receive `401 Unauthorized` and stop.

---

## 4. Prompt Strategy (Deterministic Math + Prose-Only LLM)

**Rule:** The LLM never performs arithmetic and never invents dates.

1. n8n node `7. Code: Compute + Verify Math` is auto-generated from `scripts/royalty-oracle.ts` (`npm run build:n8n-math`) and implements `docs/ROYALTY-MATH-SPEC.md` + `docs/KNOWLEDGE-BASE.md`:
   - Per-book `royalty_pending = max(0, royalty_earned - royalty_paid)` (clamped; over-payments and data mismatches flagged as anomalies).
   - Per-book badge: `NA` (`in_production` by substring), `GREEN` (`pending == 0`), `RED` (`pending > 0` and days since last payout or publication > 90), `YELLOW` (`pending > 0` and ≤ 90 days).
   - Author `payout_status` roll-up (`overdue` | `pending` | `fully_paid`) and pre-computed `next_payout_sentence` with the **₹1,000 minimum payout threshold** (balances `< ₹1,000` roll over to the next quarterly cycle; `>= ₹1,000` state `next_quarter_end + 45 days`).
   - System prompt embeds BookLeaf's Knowledge Base policy (80/20 split, quarterly + 45-day cycle, ₹1,000 threshold, production stages, empathetic/partner tone, direct ownership of overdue royalties).

### Data-Vintage Note (Green / Yellow / Red Reachability)
- **Green:** `royalty_pending == 0` (e.g. BK002 *The Saffron Diaries*, earned ₹7,938 / paid ₹7,938).
- **Yellow:** `royalty_pending > 0` AND `today - (last_payout_date || publication_date) <= 90` days (e.g., if `today` were `2025-12-15` and `last_payout_date` was `2025-10-15`, 61 days → `YELLOW`).
- **Red:** `royalty_pending > 0` AND `today - (last_payout_date || publication_date) > 90` days (e.g. BK001 *Whispers of the Ganges*, `last_payout_date = 2025-10-15`, at `today = 2026-12-24` → 435 days → `RED`).
- **Snapshot behavior:** All payout dates in `bookleaf_sample_data.json` are `<= 2025-12-01`. Evaluated at `today = 2026-12-24`, every pending book is `> 90` days old and reads `RED` (`overdue`). `YELLOW` is reachable by formula and covered by unit/parity tests, though not present in this 2025 snapshot.
2. Edge cases are handled in the **structured object passed to the prompt**, not by prompt-engineering the model to branch on raw data:
   - **Books in production:** Passed in `in_production_titles` with zeroed figures; prompt instructs a brief status note with no numbers.
   - **Pending & never paid (>90d):** Measured from `publication_date`, flagged `RED`/`overdue`, and paired with the pre-computed `next_payout_sentence`.
   - **Fully paid:** `total_pending = 0`, `next_payout_sentence = ""`, prompt instructs positive acknowledgement with no payout date.

---

## 5. Error Handling & Idempotency

- **State Machine:** `NotificationLog.status` transitions `pending → processing → success | failed`.
- **Double-Click / Duplicate Protection:**
  - Bubble blocks creating a new `NotificationLog` if a `pending` or `processing` log already exists for that author, and sets `idempotencyKey = authorId + "-" + roundedHour`.
  - n8n node `3a. Check Idempotency` tracks seen `logId`s in workflow static data and returns `200 { status: "ignored_duplicate" }` without re-sending.
- **Retries & Catch:**
  - Bubble Data API fetches (`4–6`) and the LLM call (`8`) use 1 retry with 2s backoff for transient errors.
  - If the AI node returns an error/empty body, branch `9 → 13` calls `n8n_callback` with `status: "failed"`.
  - Workflow-level `14a. Error Trigger` catches any unhandled node exception and reports `status: "failed"` back to Bubble.

---

## 6. Security Model

- **Row-Level Privacy:** Bubble Privacy Rules enforce default-deny; `author` role users can only read rows where `Author = currentUser.Author` (verified both in UI and Data API).
- **Least-Privilege & Secret Hygiene:** All secrets (`WEBHOOK_SECRET`, Bubble Admin API Token, LLM API Key) live exclusively in n8n credentials and environment variables—never in Bubble client pages and never embedded in `n8n/royalty-summary.workflow.json`.

---

## 7. Challenges & Learning Process

`[Pending Bubble Build — record actual observations from your Bubble/n8n build log here after completing the Bubble UI, Cloudflare Tunnel setup, and privacy/idempotency tests.]`

---

## 8. At Real Scale

In a production, code-based system beyond Bubble's free tier:
1. Replace Bubble cached fields + triggers with PostgreSQL materialized views or indexed SQL queries.
2. Replace n8n static-data idempotency with a Redis/Postgres unique constraint on `idempotency_key` (`INSERT ... ON CONFLICT DO NOTHING`).
3. Move bulk triggering from Bubble's scheduled-on-a-list to a durable job queue (e.g., BullMQ / Cloud Tasks) with dead-letter queues and per-provider rate limiting.
4. Emit structured OpenTelemetry traces and metrics across webhook ingestion, math verification, and LLM latency.
