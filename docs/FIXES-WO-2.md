# Fix Workorder 2 — real-data reconciliation + KB integration

**Supersedes `FIXES-WO.md`.** The real `bookleaf_sample_data.json` and the Knowledge Base (assignment Appendix A) are now in hand. Running the pipeline exposed two real bugs; the KB resolves our placeholders and adds one rule. This workorder encodes the fixes + two locked decisions. Open `bookleaf-royalty-build` in Antigravity and paste the block.

## Ground truth (verified by running transform+oracle on the real file)
- Shape: `{ "authors": [ { …, "books": [ {…} ] } ] }`. Books nested under authors. **Royalty is flat per book** — fields `total_copies_sold`, `total_royalty_earned`, `royalty_paid`, `royalty_pending`, `last_royalty_payout_date`, `author_royalty_per_copy`, `mrp`, `status`, `publication_date`, `print_partner`, `available_on`. **No per-period records, no payout ledger.** 10 authors, 18 books.
- **Bug 1:** transform mapped `royalty_paid` (name matches) but NOT `total_copies_sold`/`total_royalty_earned`/`last_royalty_payout_date` → oracle currently reports earned=0, all-GREEN, and spurious over-payment anomalies. **Wrong output.**
- **Bug 2:** status `"Published & Live"` and `"In Production - Cover Design"/"- Typesetting"` fail the exact `=== "in_production"` check → in-production books BK013/BK015 wrongly treated as published.
- Dates: all payouts ≤ 2025-12-01; with today 2026-12-24 every pending book is >90 days → RED. **Yellow never triggers with current dates** — correct behavior, document it.

## Locked decisions
- **D1 — Entities:** `Author → Book` with royalty fields **on the Book** (authoritative), PLUS a lightweight **`Payout`** entity (one row per book with `royalty_paid > 0`: `{Book, amount, payout_date}`) for the admin "payout history" UI and a second relationship. **Drop `RoyaltyRecord`** (no per-period data). **Math reads Book fields only — never sum the Payout table** (its single row is the cumulative amount; summing would double-count).
- **D2 — Threshold:** the KB's **₹1,000 minimum payout** applies to the **author's accumulated total pending**. Below ₹1,000 → "rolls over to next quarter."

---

=== PASTE ===
The real dataset is at `data/bookleaf_sample_data.json` and the Knowledge Base is in `docs/` (assignment Appendix A — reproduced in `docs/KNOWLEDGE-BASE.md`; if that file is absent, read Appendix A text I pasted into `docs/FIXES-WO-2.md`). Read `scripts/transform.ts`, `scripts/royalty-oracle.ts`, `n8n/royalty-summary.workflow.json`, `docs/LLD.md`, `docs/ROYALTY-MATH-SPEC.md`. Apply the following. No Bubble app work (code + docs only). Keep all existing hard constraints: no secrets in the n8n JSON, deterministic math, AI writes prose only, all vitest green.

── FIX-A — Transform field mapping (real names) ──
Map the real JSON fields to the oracle's expected columns:
`total_copies_sold`→copies_sold, `total_royalty_earned`→royalty_earned, `royalty_paid`→royalty_paid, `royalty_pending`→royalty_pending (carry through for cross-check), `last_royalty_payout_date`→last_payout_date, plus `author_royalty_per_copy`, `mrp`, `isbn`, `genre`, `publication_date`, `status`, `print_partner`, `available_on`. Keep STEP-0 inspection. Re-run until `books.csv` has real earned/paid/pending and real last_payout dates.

── FIX-B — Status normalization ──
Classify by substring, not exact match: a status containing "in production" / "production" → `in_production`; `"Published & Live"` → `published`. Apply the SAME rule in the oracle and (via the generator) in n8n node 7. Any status matching neither → push to `anomalies`, don't silently publish.

── FIX-C — D1 entities: Payout table, drop RoyaltyRecord ──
- Transform also emits `payouts.csv`: one row per book with `royalty_paid > 0` → `{payout_key, book_key, author_key, amount = royalty_paid, payout_date = last_royalty_payout_date}`.
- Remove RoyaltyRecord handling from the transform output (no such data). The oracle's `royaltyRecords` param may stay as dead-safe fallback but is unused.
- **Math source of truth = Book fields.** Oracle and n8n read `royalty_earned`/`royalty_paid`/`last_payout_date` from the Book. Do NOT sum `payouts.csv` for math (it exists for Bubble UI only). Cross-check: assert `royalty_earned - royalty_paid === royalty_pending` from the data; on mismatch add an anomaly (don't crash).

── FIX-D — D2 threshold in the next-payout logic ──
- Add `min_payout_threshold = 1000` to the config object (and document a matching Bubble `Config` field).
- Per AUTHOR: if `total_pending > 0`:
  - if `total_pending < min_payout_threshold` → sentence: "Your pending royalties of ₹{total_pending} are below BookLeaf's ₹1,000 minimum payout threshold and will roll over to the next quarterly cycle."
  - else → existing sentence: expected on/around {next_quarter_end + 45 days}.
- Keep quarterly cycle + 45-day window (KB-confirmed).

── FIX-E — AI prompt: integrate the Knowledge Base ──
Update node 7's prompt builder (and `docs/LLD.md §6`) so the SYSTEM prompt carries BookLeaf's real policy + tone as context (the model still only writes prose, never math):
- Royalty policy: 80/20 split; net profit = MRP − printing − platform commission − shipping; quarterly, paid within 45 days of quarter-end; ₹1,000 minimum (rolls over).
- Tone guidelines (verbatim intent): empathetic and professional; authors are partners; be specific with real numbers/dates/statuses; if royalties are delayed/overdue, own it directly (no deflection); end with a clear next step.
- Production stages context so an in-production book's note can name its stage (e.g., "currently in Cover Design").
- Keep: greeting by name; per-published-book figures; total earned/paid/pending; pending→next-payout sentence (from FIX-D, do not recompute); fully-paid→positive note; in-production→brief stage note (no numbers); closing signed "The BookLeaf Team".

── FIX-F — n8n cleanup + parity ──
- Remove the "Fetch Payouts" HTTP node; read `royalty_paid` + `last_payout_date` from the Book fetch. Fetch only Author + Books.
- Regenerate node 7 from the oracle via `scripts/build-n8n-math.ts` (single source of truth) and keep `scripts/parity.test.ts` green (now covering: flat fields, in-production by substring, below-threshold rollover, overdue-by-date).
- No secrets in the JSON.

── FIX-G — Update design docs to match reality ──
- `LLD.md §1`: Book carries the royalty fields; add `Payout` entity; remove `RoyaltyRecord`; add `Config.min_payout_threshold`.
- `ROYALTY-MATH-SPEC.md`: real field names (§1), threshold rule (§5), note math reads Book not Payout table.
- `HLD.md §9`: add D1/D2 and "data is flat" to the decisions log.
- `README.md`: schema rationale (why Book-level + a Payout projection; why not RoyaltyRecord), KB usage, the ₹1,000 rule, and a **data-vintage note** — explain the Green/Yellow/Red rule with a worked example and state that with the sample's 2025 dates every pending book reads overdue (Red); Yellow is reachable but not present in this snapshot. No faked dates.

── ACCEPTANCE (verify on the real data, today=2026-12-24) ──
- `npm run oracle -- data/transformed --today=2026-12-24` shows REAL numbers, e.g.:
  - Priya Sharma: BK001 earned 11970 / paid 8400 / pending 3570 / **RED**; BK002 pending 0 / **GREEN**; author status **overdue**; next-payout = expected-date sentence.
  - Kavita Deshmukh: BK015 **NA** (in production); BK016 earned 850 / pending 850 / **RED**; author total pending 850 → **below-₹1,000 rollover** sentence.
  - BK013 "Midnight in Mysore" & BK015 "Raising Roots" → **NA** (in production), not published.
  - No spurious over-payment anomalies.
- `payouts.csv` has one row per paid book; `royalty_records.csv` absent.
- All vitest (oracle + parity) green; n8n JSON imports; no secrets.
=== END PASTE ===

---

### I'll verify after Antigravity reports: real oracle numbers match the anchors above, status fix lands, threshold sentence fires for Kavita, docs updated, parity + no secrets.
