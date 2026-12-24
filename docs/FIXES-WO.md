# Fix Workorder — royalty parity + hardening

From the review of Antigravity's output. **FIX-1 (parity) is the real one**; FIX-2/FIX-3 are hardening. Open `bookleaf-royalty-build` in Antigravity and paste the block below.

> Why this matters: we have the math in **two** places (the oracle `scripts/royalty-oracle.ts` and the n8n Code node 7). Two hand-written copies **will** drift. The fix makes them a single source of truth and adds a test that fails the moment they diverge.

=== PASTE ===
Read `scripts/royalty-oracle.ts`, the node "7. Code: Compute + Verify Math" inside `n8n/royalty-summary.workflow.json`, and `docs/ROYALTY-MATH-SPEC.md`. Goal: make the n8n math and the oracle PROVABLY identical and lock it with a test. Do not change the documented formulas — only remove the divergence and harden. No Bubble work.

── FIX-1 — Eliminate the oracle↔n8n divergence on per-period royalty ──
Problem: the oracle sums `copies_sold`/`royalty_earned` from `royalty_records` when present (else falls back to book-level fields); the n8n node 7 reads ONLY book-level fields. If the dataset is per-period, they disagree and n8n under-reports.

Do:
1. Single source of truth: keep ALL pure math in `scripts/royalty-oracle.ts` (computeBookRoyalty, computeAuthorRoyalty, nextQuarterEndAfter, buildNextPayoutSentence, normalizeBookStatus, parse/diff helpers). Do not maintain a second hand-written copy.
2. Create `scripts/build-n8n-math.ts`: a re-runnable generator that inlines those pure functions into a single self-contained `jsCode` string (no imports, n8n-compatible), wires it to read `author` / `books` / `payouts` / `royaltyRecords` from the fetched node outputs, and writes that string into node 7's `parameters.jsCode` in `n8n/royalty-summary.workflow.json`. Running it twice produces identical output (idempotent).
3. Add an HTTP fetch node "6b. HTTP: Fetch RoyaltyRecords" (same pattern as Fetch Payouts — Bearer credential, constrain by book/author) and feed it into node 7. If the real dataset is flat (no records), this returns empty and the book-level fallback applies — correct either way.
4. Keep the env-driven config (OVERDUE_DAYS / PAYOUT_CYCLE / SETTLEMENT_WINDOW_DAYS).

── FIX-1 TEST — lock parity so it can never silently drift ──
Create `scripts/parity.test.ts` (vitest):
- Fixtures covering every edge case: in-production, never-paid-overdue, never-paid-recent, fully-paid, mixed, over-payment, PLUS one per-period-records case and one flat-fields case.
- Compute expected output via the oracle's pure functions.
- Extract node 7's `jsCode` from the workflow JSON, run it in a `node:vm` sandbox with the same fixtures shaped as the fetched node outputs, and assert per-book + per-author figures, badges, payout_status, and next_payout_sentence match the oracle EXACTLY.
- The test must FAIL if anyone edits node 7 by hand and breaks parity.

── FIX-2 — Shared, explicit status normalization ──
- Use the oracle's `normalizeBookStatus` (inlined by the generator) in node 7 too.
- Drive the production/published status strings from a small config list. If a book has an UNRECOGNIZED status, do NOT silently treat it as published — push it into `anomalies` / a warning, so unexpected real-data values surface instead of hiding.

── FIX-3 — AI failure always caught gracefully (hardening) ──
- Set node "8. AI Node" to continue on error (onError: "continueErrorOutput" / "Continue (using error output)").
- Have node "9. IF AI OK?" route to the failed-callback when the AI response is missing, empty, or contains an error — in addition to the workflow-level error trigger. A 200-with-empty-completion must end as status=failed, never a blank email.

── HARD CONSTRAINTS ──
- No secrets or real URLs embedded (credentials / $env only).
- Deterministic; the AI node never does arithmetic.
- All vitest (existing oracle tests + new parity test) green.

── ACCEPTANCE ──
- `scripts/build-n8n-math.ts` regenerates node 7 from the oracle and is idempotent.
- `parity.test.ts` passes, and would FAIL if node 7 and the oracle diverge.
- Existing oracle tests still pass; the workflow JSON still imports and still contains no secrets.
=== END PASTE ===

---

### After Antigravity reports done, I will verify:
- `build-n8n-math.ts` exists and node 7 is regenerated (not hand-edited).
- `parity.test.ts` genuinely sandbox-runs node 7 and asserts equality (not a stub).
- RoyaltyRecords fetch node is wired in.
- No secrets re-introduced; all tests green.
