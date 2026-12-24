# Royalty Math Spec — the single source of truth for every number

> This is the "we own the math, the AI never touches a number" document. The **same** formulas are used in three places: Bubble badges, the admin filter, and the AI email. If they ever disagree, we have a bug. Compute in Bubble (cached fields) and **re-verify in n8n** before the email is written.
>
> Anything marked **[KB]** needs Assignment 1's Knowledge Base to finalize (quarterly cycle + 45-day window). Until then it's parameterized in `Config` so nothing is hard-coded.

---

## 1. Per-book figures

For each `Book` (authoritative flat fields from the dataset; math reads `Book` fields directly and **never** sums the `Payout` UI projection table):

```
copies_sold      = Book.total_copies_sold                               (0 if in production)
royalty_earned   = Book.total_royalty_earned                            (0 if in production)
royalty_paid     = Book.royalty_paid                                    (0 if never paid)
royalty_pending  = royalty_earned − royalty_paid                        (floor at 0; cross-check vs Book.royalty_pending)
last_payout_date = Book.last_royalty_payout_date                        (else none)
```

> Note: `royalty_pending` should not go negative. If `paid > earned` in the data (over-payment / rounding), clamp to 0 and flag it as an anomaly. If `royalty_earned - royalty_paid !== Book.royalty_pending`, also flag an anomaly.

---

## 2. Per-author consolidated figures

```
total_earned  = Σ royalty_earned  over the author's books
total_paid    = Σ royalty_paid    over the author's books
total_pending = Σ royalty_pending over the author's books
```

(Consolidate from the per-book caches, not re-summed from raw records, so author and book views always agree.)

---

## 3. Status badge — per book (Green / Yellow / Red / N-A)

Inputs: `royalty_pending`, `last_payout_date`, `publication_date`, `status`, `today`, and `Config.overdue_days` (default **90**).

```
IF status = in_production (not yet published):
      badge = N/A        → show "In production", no figures, no red/green

ELSE IF royalty_pending = 0:
      badge = GREEN      → fully paid up

ELSE  (published AND pending > 0):
      days_since_last_payout =
            (today − last_payout_date)          if a payout exists
            (today − publication_date)          if NEVER paid

      IF days_since_last_payout > Config.overdue_days (90):
            badge = RED      → overdue
      ELSE:
            badge = YELLOW   → pending but within normal cycle
```

This matches the assignment's definition exactly:
- **Green** = fully paid up.
- **Yellow** = pending, but within the normal payout cycle.
- **Red** = pending AND (last payout > 90 days ago) OR (never paid AND published > 90 days ago).

---

## 4. Author-level payout status (for the admin filter)

Roll the book badges up to one author status (used by the "fully paid / pending / overdue" filter):

```
IF any book badge = RED      → author = overdue
ELSE IF total_pending > 0    → author = pending
ELSE                         → author = fully_paid
```

(In-production-only authors with no earnings → `fully_paid` / treat as "nothing due".)

---

## 5. Next-payout expectation (for the email)

Only shown when `total_pending > 0`. Computed by us (never by the LLM) as a ready-made sentence passed into the prompt.

KB-confirmed model:
```
payout_cycle            = Config.payout_cycle           ("quarterly": Mar 31, Jun 30, Sep 30, Dec 31)
settlement_window_days  = Config.settlement_window_days (45)
min_payout_threshold    = Config.min_payout_threshold   (1000 — ₹1,000 accumulated across author's books)

IF total_pending < min_payout_threshold:
   next_payout_sentence =
      "Your pending royalties of ₹{{total_pending}} are below BookLeaf's ₹1,000 minimum
       payout threshold and will roll over to the next quarterly cycle."
ELSE:
   next_quarter_end  = the first quarter-end date strictly after today
   expected_payout   = next_quarter_end + settlement_window_days
   next_payout_sentence =
      "Your pending royalties of ₹{{total_pending}} are scheduled for the next quarterly
       cycle — expected on or around {{expected_payout}}."
```

---

## 6. Edge cases (handled by the DATA we pass, not the prompt)

| Case | What we compute | What the email shows |
|---|---|---|
| **Books in production** | badge = N/A, no figures | brief status note, no numbers |
| **Pending, never paid** | days measured from `publication_date`; RED if >90d | overdue framing + next-payout sentence |
| **Fully paid** | pending = 0, badge green | positive acknowledgement, no payout date |
| **Mixed** (some paid, some pending, some in production) | per-book badges + rolled-up status | per-book lines + consolidated breakdown + production note |
| **Over-payment / negative pending** | clamp to 0, flag anomaly | treated as fully paid; we note the data issue in README |

---

## 7. Where each number is computed (no double truth)

| Number | Primary (Bubble cache, via DB trigger) | Re-verified (n8n Function node) |
|---|---|---|
| per-book figures | ✅ | ✅ recompute from fetched records; if mismatch → log + use fetched (fresh) values |
| author totals | ✅ | ✅ |
| badges / status | ✅ (+ nightly sweep for time crossings) | ✅ at send time |
| next-payout sentence | — | ✅ built here, passed to prompt |

n8n recomputing at send time guarantees the email reflects data **as of the moment it's sent**, even if a cache was briefly stale.

---

## 8. To confirm together (open)
- [ ] Is royalty earned given directly, or must we derive it from copies × rate × MRP? **[confirm vs JSON]**
- [ ] Exact quarter-end dates + whether 45 days runs from quarter-end. **[KB]**
- [ ] Any per-book royalty-rate differences by print partner. **[confirm vs JSON]**
- [ ] Rounding/currency convention (₹, integers vs decimals) for display.
