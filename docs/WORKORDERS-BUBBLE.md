# Bubble → Submission Workorders (the last mile)

> The code/automation layer is done and committed. This is the **execution plan** for the only part that remains: building the Bubble app, standing up n8n, wiring them, and submitting. Bubble is click-only, so every build WO is **`[HUMAN]`**; the runbooks they follow were already produced by a model and live in `docs/`.
>
> **Discipline:** do these in order. Each WO has an **acceptance gate** — do not start the next until the gate passes. Verify figures against the oracle, which is the source of truth:
> `npx tsx scripts/royalty-oracle.ts data/transformed --today=<review-date>`

## Dependency order

| WO | What | Who | Gate before moving on |
|---|---|---|---|
| WB-1 | n8n + Cloudflare tunnel up, workflow imported, credentials set | `[HUMAN]` | webhook URL reachable; test execution runs |
| WB-2 | Bubble schema: option sets, data types, Config row | `[HUMAN]` | all types + fields match `LLD §1` / `PROD-DESIGN §4` |
| WB-3 | Import data + relink relationships | `[HUMAN]` | every book→author, payout→book correct (spot-check 3) |
| WB-4 | Privacy rules (default-deny) | `[HUMAN]` | Author A cannot see Author B (UI + Data API) |
| WB-5 | Author portal (My Books, Royalty Overview, badges) | `[HUMAN]` | figures match oracle for 3 authors |
| WB-6 | Admin portal (list, filters, search, detail, log, triggers) | `[HUMAN]` | filters + search work; detail matches author view |
| WB-7 | Backend workflows (recompute trigger, nightly sweep, callback) | `[HUMAN]` | recompute fires on payout change |
| WB-8 | Admin CRUD (New Author / New Book / Record Payout) | `[HUMAN]` | add author+book+payout in-UI → caches update |
| WB-9 | Wire Bubble ↔ n8n (API Connector + callback + Config.webhook_url) | `[HUMAN]` | single trigger → log success + email body |
| WB-10 | Robustness: idempotency, error paths, timeout | `[HUMAN]` | double-click = 1 email; bad AI key = `failed`, no spinner |
| WB-11 | Validate (full TEST-PLAN), record demo, package, submit | `[HUMAN]` | every TEST-PLAN row passes; recording done |

---

## WB-1 — n8n + tunnel + import
**Reference:** `docs/NEXT-STEPS.md §Step 2`, `n8n/README.md`, `docs/SECURITY-SCRUB.md` (credential list).
1. Run n8n (Docker or `npx n8n`) → `http://localhost:5678`.
2. `cloudflared tunnel --url http://localhost:5678` → copy the `https://<random>.trycloudflare.com` URL.
3. Import `n8n/royalty-summary.workflow.json`. Create the 3–4 credentials + env vars from `n8n/README.md §2–3`. Rebind placeholder credentials on nodes 4,5,8,12,13,14c (+11 if SMTP).
4. **Activate** → copy the production webhook URL (keep it for WB-9).

**Gate:** calling the webhook URL with a dummy body reaches n8n (a 401 from `VerifyAuth` counts — it means the request arrived). Keep n8n + cloudflared running during review.

---

## WB-2 — Schema
**Reference:** `docs/BUBBLE-RUNBOOK.md §1–3`, `docs/LLD.md §1`, `docs/PROD-DESIGN.md §4`.
- Option sets: `Role`, `BookStatus`, `PayoutStatus`, `StatusBadge`, `LogStatus`, `PrintPartner`, `Platform` (values from `docs/IMPORT-NOTES.md §3`).
- Data types: `Author`, `Book`, `Payout`, `NotificationLog`, `Config`; extend `User` with `role` + `Author`. Add the cache fields (`total_earned/paid/pending`, `payout_status`, `status_badge`).
- Config: ONE row — `overdue_days=90`, `payout_cycle=quarterly`, `settlement_window_days=45`, `min_payout_threshold=1000`, `webhook_url` (blank until WB-9).

**Gate:** every field in `LLD §1` exists with the right type; no rule number lives anywhere except the Config row.

---

## WB-3 — Import + relink
**Reference:** `docs/IMPORT-NOTES.md` (column→field map, the `; ` separator, relink recipe).
1. Import `data/transformed/authors.csv` → `books.csv` → `payouts.csv` (in that order).
2. Rewire: `Book.Author` by matching `author_key`; `Payout.Book`/`Payout.Author` by `book_key`/`author_key`.
3. Split `available_on` (`; `-separated) into the `Platform` list.

**Gate:** 10 authors, 18 books, 12 payouts. Spot-check 3 books → correct author. Run the oracle; totals must read earned ₹243,382 / paid ₹202,543 / pending ₹40,839, 0 anomalies.

---

## WB-4 — Privacy rules (the security test)
**Reference:** `docs/BUBBLE-RUNBOOK.md §5`, `docs/LLD.md §2`.
- Default-deny on every type. Author role: `Author`/`Book`/`Payout` only where it resolves to `Current User's Author`. Admin: all. `NotificationLog`/`Config`: admin only.

**Gate:** log in as Author A → Author B's books unreachable in the UI **and** via a direct Data API call (`/api/1.1/obj/Book`). Repeat reversed. This is graded — do not skip the Data API check.

---

## WB-5 — Author portal
**Reference:** `docs/BUBBLE-RUNBOOK.md §6`.
- My Books (repeating group): title, isbn, genre, status, publication_date, mrp, availability.
- Per-book Royalty Overview: copies_sold, royalty_earned, royalty_paid, royalty_pending, last_payout_date. Consolidated totals.
- `BadgeChip` reusable element bound to `status_badge` (green/yellow/red/na). Build it once; reuse in admin.

**Gate:** for 3 authors (one fully-paid, one overdue, one with a book in production) the on-screen figures + badges match `docs/TEST-PLAN.md §1` (oracle values; amounts shown `₹x,xxx`).

---

## WB-6 — Admin portal
**Reference:** `docs/BUBBLE-RUNBOOK.md §7`.
- All-authors list with summary stats (books, total earned, total pending), reusing an `AuthorRow` element.
- Filters: city, payout_status; search: name.
- Author detail (reuse the author view). Notification Log list. Per-author "Generate & Send Royalty Summary" + bulk button.

**Gate:** each filter and the search narrow correctly; detail view shows the same numbers the author sees.

---

## WB-7 — Backend workflows
**Reference:** `docs/BUBBLE-RUNBOOK.md §8`, `docs/LLD.md §3`, `docs/PROD-DESIGN.md §5`.
- DB trigger `recompute_on_payout` (recompute Book caches + Author roll-up on Payout/Book change).
- Scheduled `nightly_overdue_sweep` (re-evaluate `status_badge` using today).
- `n8n_callback` API workflow (secret-checked): updates `NotificationLog` status/email_body/completed_at.

**Gate:** editing a payout recomputes the book's badge + the author's totals without a manual step.

---

## WB-8 — Admin CRUD (manageability)
**Reference:** `docs/BUBBLE-RUNBOOK.md §10` (added by WO-P5), `docs/PROD-DESIGN.md §4.1`.
- New Author (unique email; optional author sign-up invite → `User.Author`).
- New Book (link Author; status/mrp/royalty/partner/platforms).
- Record Payout (creates Payout **and** updates `Book.royalty_paid` + `last_payout_date` → fires `recompute_on_payout`).

**Gate:** add an author + a book, record a ₹500 payout → the author portal reflects the new pending/badge with no manual recompute.

---

## WB-9 — Wire Bubble ↔ n8n
**Reference:** `docs/LLD.md §4`, `docs/NEXT-STEPS.md §Step 6`.
1. Paste the WB-1 webhook URL into `Config.webhook_url`.
2. API Connector "Trigger n8n": `POST {Config.webhook_url}`, header `X-Secret: <WEBHOOK_SECRET>`, body `{authorId, logId, nonce}`. Set a **timeout**.
3. Confirm the n8n callback hits `n8n_callback` and flips the log. Secret identical in Bubble == n8n `WEBHOOK_SECRET` == `Bubble Callback X-Secret` credential.

**Gate:** one trigger → NotificationLog `pending→processing→success`, `email_body` populated, matching n8n execution visible.

---

## WB-10 — Robustness
**Reference:** `docs/PROD-DESIGN.md §5`, `docs/TEST-PLAN.md §4–6`.
- Idempotency: double-click fast → exactly one log/email (Bubble guard + n8n static-data).
- Error path: break the AI key once → log `failed`, UI shows an error (not an infinite spinner).
- Bulk: eligible = authors with total_pending > 0 → one log each, no duplicates.

**Gate:** all three behave as specified.

---

## WB-11 — Validate, record, submit
**Reference:** `docs/TEST-PLAN.md` (full), `docs/DEMO-SCRIPT.md`, `docs/BUILD-PLAN.md §5`.
1. Run every `TEST-PLAN.md` row against the live app; all pass.
2. Record the 3–5 min demo per `DEMO-SCRIPT.md` while everything is live.
3. Add `musavir@bookleafpub.in` as a Bubble collaborator. Gather: live URL + 1 author login + 1 admin login.
4. Re-confirm `n8n/royalty-summary.workflow.json` is scrubbed (`docs/SECURITY-SCRUB.md`). Fill `README.md §1` (URL + logins) and §7 (learning notes).
5. Submit: Bubble editor access, live URL + logins, n8n JSON (+ view access if Cloud), README, recording.

**Gate:** submission checklist in `docs/BUILD-PLAN.md §5` fully ticked.
