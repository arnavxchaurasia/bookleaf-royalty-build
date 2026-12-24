# Build Plan, Workorders & Submission Checklist

> How the 5 days are sequenced, who builds what, discrete workorders Antigravity can execute, and the submission checklist. Governed by `HLD.md` / `LLD.md` / `ROYALTY-MATH-SPEC.md`.

---

## 1. Division of labor

| Who | Scope |
|---|---|
| **Claude (orchestrator)** | Designs (done: HLD/LLD/Math); writes workorders; reviews every artifact; owns the math with you. |
| **Antigravity (builder)** | Code artifacts only: data-transform script, math/verify helper, **n8n workflow JSON**, README draft. |
| **You (in Bubble)** | Everything that is clicked in-browser: data types, privacy rules, pages, workflows, API Connector, data import, demo recording. Antigravity cannot build the Bubble app itself. |

**Rule:** nothing goes into the submission that you can't explain in the founder call. Understand each piece as it lands.

---

## 2. Thin-slice-first sequence (5 days)

> Goal: one complete path working end-to-end **by day 2–3**, then widen. A small thing that works fully beats a big thing that's broken.

**Day 1 — Foundations**
- Get the dataset + KB (email sent). While waiting, build the schema from LLD §1 and privacy rules §2.
- Create option sets, data types, Config row.
- Antigravity: transform script (JSON → per-entity import files) + math helper (ready for when data lands).
- Stand up self-hosted n8n + Cloudflare Tunnel; confirm the webhook URL is reachable.

**Day 2 — The vertical slice**
- Import data; **wire relationships; verify integrity** (every book → correct author).
- One author login + one admin login.
- Admin single-trigger workflow → n8n webhook → fetch → math → AI → log back → status. Just ONE author, end to end.
- Prove the loop in the n8n execution view.

**Day 3 — Widen the app**
- Author portal: My Books + Royalty Overview + status badges.
- Admin portal: author list + filters + search + detail view + Notification Log.
- DB-trigger recompute + nightly sweep.
- Bulk trigger (scheduled-on-a-list).

**Day 4 — Robustness & polish**
- Error paths both sides (timeouts, failed status, retries). Idempotency double-click test.
- Webhook HMAC (upgrade from shared secret) if time.
- Prompt tuning against the 3 edge cases. Optional SMTP bonus.
- Basic UI tidy (readable > pretty).

**Day 5 — Prove & package**
- Full privacy test (log in as different authors).
- **Record the 3–5 min demo** while everything is live.
- Finish README from the running build log. Scrub secrets from the n8n export. Submit.

---

## 3. Workorders for Antigravity (discrete, code only)

> Each is self-contained. Antigravity writes code; it does not touch Bubble.

**WO-1 — Data transform script**
Input: `bookleaf_sample_data.json`. Output: one import-ready file per entity (`authors.csv`, `books.csv`, `payouts.csv`, [`royalty_records.csv`]) with a stable key column per row so relationships can be rewired after import. Must be re-runnable, no network, read the file with a path argument. Print a summary (counts per entity) so we can sanity-check against "10 authors / 18 books".

**WO-2 — Math/verify helper**
Implement `ROYALTY-MATH-SPEC.md` as a pure function/CLI: given the transformed data, output per-book + per-author figures + badges + author status. This is our **oracle** — we diff Bubble's cached values against it to catch wiring mistakes. No AI, deterministic, unit-tested against hand-worked examples.

**WO-3 — n8n workflow JSON**
Build the graph in `LLD.md §5`: webhook → verify secret → idempotency → fetch (Bubble Data API) → Function(compute+verify math) → AI node (prompt from §6) → success/fail branches → Bubble callback, plus an error-catch. Named nodes, explicit error branch, 1 bounded retry on 4–8. **Credentials referenced, never embedded.** Deliver importable JSON.

**WO-4 — README draft**
From HLD/LLD/Math + the build log: schema rationale (incl. the Bubble-vs-RDBMS trade-off + deliberate denormalization), integration explanation, prompt strategy, error-handling approach, security model, and the learning-process section. Senior design-doc tone.

---

## 4. Risk register

| Risk | Mitigation |
|---|---|
| n8n trial/tunnel dead at review | Cloudflare Tunnel (persistent) + **the screen recording is the insurance** |
| Secrets leaked in n8n export | Scrub before submit; keep keys in credentials only |
| Books mis-linked on import | WO-1 stable keys + WO-2 oracle diff; verify before building UI |
| Missing KB → wrong payout dates | Parameterized in Config; email requesting KB; flag assumption in README |
| Free Bubble slow during demo | Record when fresh; keep dataset small (it is) |
| Over-engineering vs time | Core-first sequence; HMAC/SMTP are *bonus*, only after the slice works |

---

## 5. Submission checklist (from the assignment)
- [ ] Bubble **editor access** shared to BookLeaf's email (collaborator).
- [ ] **Live app URL** + **one author** login + **one admin** login.
- [ ] **n8n workflow JSON** export (secrets scrubbed) + view access if Cloud.
- [ ] **README** (schema + why, Bubble↔n8n integration, prompt strategy, error handling, challenges/learning).
- [ ] **3–5 min screen recording**: author portal → admin portal → trigger a summary → n8n executing.
- [ ] Privacy verified by logging in as different authors.

---

## 6. Immediate next actions
1. Send the dataset/KB request email (drafted).
2. On arrival: confirm the `confirm-vs-JSON` items in LLD §8 + Math §8 together.
3. Kick WO-1/WO-2 to Antigravity (they don't need Bubble, only the JSON).
4. You start the Bubble schema + n8n/tunnel in parallel.
