# End-to-End, Privacy & Idempotency Test Plan

> **Ground-truth source:** `npx.cmd tsx scripts/royalty-oracle.ts data/transformed` (evaluated at `today = 2026-12-25`).  
> **Spec reference:** [ROYALTY-MATH-SPEC.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/ROYALTY-MATH-SPEC.md).

---

## 1. Data Integrity (Oracle vs. Bubble UI)

Log into Bubble (or inspect via Admin Portal) and verify these 3 representative authors match the oracle **exact** figures:

### 1.1 Fully Paid Author — **Farhan Sheikh** (`auth_AUTH008`)
- [ ] **Author Totals:** `total_earned = ₹3,120` | `total_paid = ₹3,120` | `total_pending = ₹0` | `payout_status = fully_paid`
- [ ] **Book `Ghazal of the Forgotten` (`book_BK014`):**
  - Status: `Published & Live` (`published`)
  - `copies_sold = 156` | `royalty_earned = ₹3,120` | `royalty_paid = ₹3,120` | `royalty_pending = ₹0`
  - `last_payout_date = 2025-12-01`
  - `status_badge = GREEN`

### 1.2 Overdue / Never-Paid Author — **Ananya Reddy** (`auth_AUTH003`)
- [ ] **Author Totals:** `total_earned = ₹2,546` | `total_paid = ₹0` | `total_pending = ₹2,546` | `payout_status = overdue`
- [ ] **Book `Between Two Temples` (`book_BK005`):**
  - Status: `Published & Live` (`published`)
  - `copies_sold = 67` | `royalty_earned = ₹2,546` | `royalty_paid = ₹0` | `royalty_pending = ₹2,546`
  - `last_payout_date = none` (empty)
  - `status_badge = RED` *(published `2024-07-05`, > 90 days ago, never paid)*
- [ ] **Expected AI Email Payout Sentence:** `"Your pending royalties of ₹2,546 are scheduled for the next quarterly cycle — expected on or around 2027-02-14."`

### 1.3 Mixed + In-Production Author — **Sneha Kulkarni** (`auth_AUTH007`)
- [ ] **Author Totals:** `total_earned = ₹60,865` | `total_paid = ₹53,000` | `total_pending = ₹7,865` | `payout_status = overdue`
- [ ] **Book `The Algorithm of Love` (`book_BK011`):**
  - `copies_sold = 1,567` | `royalty_earned = ₹39,175` | `royalty_paid = ₹35,000` | `royalty_pending = ₹4,175` | `last_payout_date = 2025-11-15` | `status_badge = RED`
- [ ] **Book `Ctrl+Alt+Delete My Ex` (`book_BK012`):**
  - `copies_sold = 723` | `royalty_earned = ₹21,690` | `royalty_paid = ₹18,000` | `royalty_pending = ₹3,690` | `last_payout_date = 2025-10-15` | `status_badge = RED`
- [ ] **Book `Midnight in Mysore` (`book_BK013`):**
  - Status: `In Production - Cover Design` (`in_production`)
  - `status_badge = NA` (UI shows "In Production", **no** MRP/sales/royalty numbers)
- [ ] **Expected AI Email Payout Sentence:** `"Your pending royalties of ₹7,865 are scheduled for the next quarterly cycle — expected on or around 2027-02-14."`

### 1.4 Minimum Threshold Check *(Optional bonus check)* — **Kavita Deshmukh** (`auth_AUTH009`)
- [ ] `total_pending = ₹850` (< ₹1,000). AI email must state it rolls over to the next quarterly cycle: `"Your pending royalties of ₹850 are below BookLeaf's ₹1,000 minimum payout threshold and will roll over to the next quarterly cycle."`

---

## 2. Privacy Isolation (UI + Data API)

- [ ] **Log in as Author A** (e.g., `Priya Sharma`, `auth_AUTH001`) on `author_portal`:
  - UI shows only `Whispers of the Ganges` and `The Saffron Diaries`.
  - Navigating to `admin_portal` redirects away / blocks access.
  - **Data API check** (using Author A's session/token or browser DevTools network call to `GET https://<your-app>.bubbleapps.io/version-test/api/1.1/obj/Book`): response returns **only** Priya's 2 books (or 0 if unauthenticated); Author B's (`Farhan Sheikh`) `book_BK014` is **not** returned.
  - `GET .../obj/NotificationLog` returns **0** records (or `403`/`Unauthorized`) for Author A.
- [ ] **Log out, log in as Author B** (`Farhan Sheikh`, `auth_AUTH008`):
  - UI shows only `Ghazal of the Forgotten`.
  - **Data API check:** `GET .../obj/Book` returns **only** `book_BK014`; Priya Sharma's books are unreachable.

---

## 3. Single Trigger (Bubble → n8n → AI → Callback)

- [ ] Log in as **Admin**, open `admin_portal` → select **Sneha Kulkarni** (`auth_AUTH007`).
- [ ] Click **Generate & Send Royalty Summary**.
- [ ] **Pass conditions:**
  - `NotificationLog` row is created with `status = pending` (then `processing`), `idempotencyKey` populated, `triggered_by = Admin`.
  - n8n **Executions** tab shows a new successful execution for `BookLeaf Royalty Summary Notification` (`1. Webhook` → `7. Compute + Verify Math` → `8. AI Node` → `12. Callback Bubble Success`).
  - Within ~5–15 seconds, Bubble `NotificationLog` flips to `status = success`, `completed_at` is set, and `email_body` contains Sneha's exact figures (`₹60,865` earned, `₹53,000` paid, `₹7,865` pending, `Midnight in Mysore` noted as in production without numbers, and the `2027-02-14` expected payout sentence).

---

## 4. Bulk Trigger

- [ ] On `admin_portal`, click **Send to All Eligible Authors** (`total_pending > 0`).
- [ ] **Pass conditions:**
  - Exactly **9** `NotificationLog` rows are created (all authors except `Farhan Sheikh`, whose `total_pending = 0`).
  - n8n executes 9 paced runs (~3s apart) without rate-limit errors.
  - All 9 logs reach `status = success` with **0 duplicate logs** per author.

---

## 5. Idempotency (Double-Click Guard)

- [ ] Select an author with no active `pending`/`processing` log.
- [ ] Rapidly **double-click** **Generate & Send Royalty Summary** twice within 1 second.
- [ ] **Pass conditions:**
  - Only **1** `NotificationLog` row is created (Bubble's `Only when no pending/processing log exists` guard blocks the second click).
  - Even if two identical webhook payloads with the same `logId` reach n8n, node `3a. Check Idempotency` returns `200 {"status": "ignored_duplicate"}` and sends **no** second AI call or email.

---

## 6. Error Path & Reconciliation

- [ ] In n8n, temporarily set the `LLM API Key (Bearer)` credential to an invalid key (e.g., `Bearer invalid-test-key`) and save.
- [ ] Trigger **Generate & Send Royalty Summary** for one author in Bubble.
- [ ] **Pass conditions:**
  - n8n node `8. AI Node` fails after 1 retry → routes via `9. IF AI OK?` (or `14a. Error Trigger`) to `13. HTTP: Callback Bubble AI Failed`.
  - Bubble `NotificationLog` flips to `status = failed` with a non-empty `error_message` (no infinite spinner).
  - Admin can re-trigger once the valid API key is restored.
- [ ] **Cleanup:** Restore the valid `LLM API Key (Bearer)` credential in n8n.

---

## 7. Badge Time Logic (Oracle Reference at `2026-12-25`)

- [ ] **RED (12 books):** `BK001`, `BK003`, `BK004`, `BK005`, `BK006`, `BK009`, `BK010`, `BK011`, `BK012`, `BK016`, `BK017`, `BK018` — all have `royalty_pending > 0` and `(2026-12-25 - ref_date) > 90` days.
- [ ] **GREEN (4 books):** `BK002`, `BK007`, `BK008`, `BK014` — all have `royalty_pending = 0`.
- [ ] **NA (2 books):** `BK013`, `BK015` — both are `In Production`.
- [ ] **YELLOW (0 books at `2026-12-25`):** Because all dataset payout dates are `<= 2025-12-01`, no pending book is within 90 days of `2026-12-25`. Formula reachability: if `today` were `2025-12-15`, `BK001` (`last_payout_date = 2025-10-15`, 61 days) would be **YELLOW**.
