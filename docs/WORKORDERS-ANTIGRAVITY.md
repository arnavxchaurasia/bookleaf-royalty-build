# Antigravity Workorders — ready-to-paste prompts

Open the **`bookleaf-royalty-dashboard`** folder in Antigravity (so the `docs/…` paths resolve). Paste one block at a time between the `=== PASTE ===` markers.

**Firing order & dependencies**
| WO | What | Needs dataset? | When |
|---|---|---|---|
| WO-3 | n8n workflow JSON | No (design-only) | **can start now** |
| WO-1 | Data transform script | **Yes** (`bookleaf_sample_data.json`) | after data lands |
| WO-2 | Math oracle + tests | Yes (to run; code can be written now) | after/with WO-1 |
| WO-4 | README | No, but reads the build log | **last** |

Suggested project layout Antigravity should create:
```
bookleaf-royalty-dashboard/
  docs/        (design — already here)
  data/        (bookleaf_sample_data.json + data/transformed/*.csv)
  scripts/     (WO-1 transform, WO-2 oracle)
  n8n/         (WO-3 workflow JSON + import README)
  README.md    (WO-4)
```

---

## WO-3 — n8n workflow JSON  *(start now)*

=== PASTE ===
You are building a code artifact for a BookLeaf Publishing assignment. First read `docs/HLD.md`, `docs/LLD.md` (especially §5 node graph, §4 contracts, §6 prompt), and `docs/ROYALTY-MATH-SPEC.md` for full context. Do NOT build any Bubble app — only the n8n workflow JSON.

GOAL: Produce an importable n8n workflow that receives a webhook from Bubble, generates an AI royalty-summary email, and calls back to Bubble with Success/Failed.

DELIVERABLES:
- `n8n/royalty-summary.workflow.json` — a valid, importable n8n workflow (nodes + connections).
- `n8n/README.md` — import steps and the exact list of n8n *credentials*/env vars a user must create.

THE GRAPH (match docs/LLD.md §5, named nodes, two visibly separate branches + an error catch):
1. Webhook (POST) — receives `{ authorId, logId, nonce }` plus headers `X-Secret` and/or `X-Signature`.
2. Verify auth (Function/IF) — recompute HMAC-SHA256 of the raw body with the shared secret and compare, OR compare `X-Secret`. Invalid → respond 401 and stop.
3. Idempotency (Function/IF) — if this `logId` was already processed, stop with 200 (no duplicate email).
4–6. HTTP Request nodes — fetch Author, Books, Payouts/RoyaltyRecords from the Bubble Data API (Bearer token from n8n credentials; base URL from env/credential).
7. Function "compute+verify math" — implement docs/ROYALTY-MATH-SPEC.md EXACTLY (per-book + per-author figures, badges, author status, and the next-payout sentence). This logic MUST match the WO-2 oracle. Build one structured summary object for the prompt.
8. AI node (chat model) — system+user prompt from docs/LLD.md §6. The model writes PROSE ONLY; it must never compute or invent numbers/dates.
9. IF ai-ok:
   - true → Function "assemble email" (subject+body) → [optional] SMTP node (send to a test inbox) → HTTP callback to Bubble `n8n_callback` with status=success + emailBody + completedAt.
   - false → HTTP callback with status=failed + errorMessage.
10. Error Trigger / workflow-level catch — ANY node throwing → callback status=failed (never fail silently).

REQUIREMENTS:
- On nodes 4–8 set 1 retry with ~2s backoff, for transient errors only.
- Every node clearly named by what it does.
- The callback and all fetches use the shared secret / Bearer token.

HARD CONSTRAINTS (security — this is graded):
- NEVER embed real API keys, tokens, secrets, or a real Bubble URL in the JSON. Use n8n credential references and/or env expressions (e.g. `{{$env.BUBBLE_BASE}}`). Use placeholder names.
- Deterministic math only in node 7; no arithmetic in the AI node.

ACCEPTANCE:
- The JSON imports into n8n without error and shows the node graph above with an explicit error branch.
- `n8n/README.md` lists every credential/env the user must create (AI key, Bubble admin token, Bubble base URL, shared secret) and states none are embedded.
=== END PASTE ===

---

## WO-1 — Data transform script  *(after dataset arrives)*

=== PASTE ===
Read `docs/LLD.md §1` (data model) and `docs/BUILD-PLAN.md §3 WO-1`. Build a Node.js + TypeScript script. No Bubble, no network.

GOAL: Turn `data/bookleaf_sample_data.json` into per-entity, Bubble-import-ready CSV files with stable keys so relationships can be rewired after import.

STEP 0 (important): The exact JSON shape is unknown. First, read the file and PRINT its structure — top-level keys, nesting, a sample record per entity — and infer the mapping to Authors / Books / Payouts / (RoyaltyRecords if present). Adapt the mapping to the ACTUAL shape; do not assume field names.

DELIVERABLES:
- `scripts/transform.ts` (run via a documented command, takes the input path as an argument).
- Output to `data/transformed/`: `authors.csv`, `books.csv`, `payouts.csv`, and `royalty_records.csv` only if that entity exists in the data.

REQUIREMENTS:
- Each row gets a stable key column (`author_key`, `book_key`, …), and child rows carry the parent key (e.g. `books.csv` has `author_key`) so links can be rebuilt in Bubble.
- Re-runnable and deterministic (same input → same output).
- Read the untrusted JSON safely; pass the path as an argument (don't hard-code).
- At the end, print a summary: counts per entity. Warn (don't crash) if counts differ from the expected ~10 authors / 18 books.

ACCEPTANCE:
- Running it on the real file prints the inferred structure + counts, and writes clean CSVs whose parent/child keys line up.
- A short comment block documents the JSON→entity mapping you inferred.
=== END PASTE ===

---

## WO-2 — Math oracle + tests  *(after/with WO-1)*

=== PASTE ===
Read `docs/ROYALTY-MATH-SPEC.md` IN FULL. Build a Node.js + TypeScript library + CLI that implements it exactly. This is our "oracle" — we diff Bubble's computed values against it, so it must be precise and deterministic. No AI, no network.

DELIVERABLES:
- `scripts/royalty-oracle.ts` — a pure library (functions) + a CLI that takes the transformed data (or the raw JSON) and prints per-book and per-author figures, badges, and author status, as both JSON and a readable table.
- `scripts/royalty-oracle.test.ts` — unit tests (vitest).

REQUIREMENTS:
- Implement every formula in the spec: per-book copies_sold / royalty_earned / royalty_paid / royalty_pending (clamp ≥0, flag anomalies) / last_payout_date; per-author totals; the Green/Yellow/Red/NA badge rules; author payout_status roll-up; and the next-payout sentence.
- Config values (`overdue_days`=90, `payout_cycle`="quarterly", `settlement_window_days`=45) come from a config object, NOT hard-coded, mirroring Bubble's Config.
- Inject "today" as a parameter so tests are stable.

TESTS must cover every edge case in the spec:
- book in production (badge N/A, no figures)
- pending & never paid, published >90d ago (RED, measured from publication_date)
- pending & never paid, published recently (YELLOW)
- fully paid (GREEN)
- mixed author (some paid, some pending, some in production) → correct roll-up
- over-payment (paid > earned) → pending clamped to 0 + anomaly flagged
Use hand-worked expected values in the tests.

ACCEPTANCE:
- `vitest` passes; CLI prints correct figures for the real dataset; output is deterministic for a fixed "today".
=== END PASTE ===

---

## WO-4 — README  *(last)*

=== PASTE ===
Read `docs/HLD.md`, `docs/LLD.md`, `docs/ROYALTY-MATH-SPEC.md`, and the build log the user kept. Write `README.md` at the project root as the assignment's documentation deliverable. Tone: a senior engineer's design doc — honest about Bubble's limits. Do NOT invent features that weren't built; reflect the actual app.

SECTIONS:
1. Overview — what the system does, the Bubble + n8n + AI architecture (include the flow diagram).
2. Database schema & why — the entities, relationships, and privacy rules; explicitly discuss the Bubble-vs-RDBMS trade-off and the DELIBERATE, documented denormalization (cached aggregate fields + DB triggers + nightly overdue sweep) and why.
3. Bubble ↔ n8n integration — the webhook/callback/fetch contracts, why n8n fetches via the Data API (single source of truth), and webhook security (shared secret / HMAC).
4. Prompt strategy — deterministic math done by us, LLM writes prose only; how the 3 edge cases are handled.
5. Error handling & idempotency — the pending→processing→success/failed state machine, retries, timeouts, double-click protection.
6. Security model — row-level privacy, least-privilege token, secrets never in the client or the n8n export.
7. Challenges & learning process — honest account of learning Bubble/n8n, what was hard, how it was worked around.
8. At real scale — what you'd change in a production, code-based system.

ACCEPTANCE:
- Reads as a design doc, matches what was actually built, and covers every bullet the assignment's Documentation deliverable asks for.
=== END PASTE ===
