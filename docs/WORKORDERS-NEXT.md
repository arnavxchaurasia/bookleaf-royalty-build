# Next-Phase Workorders — ready-to-paste prompts

> The code artifacts (transform, oracle, n8n JSON, README skeleton) are **done and tested**.
> What remains is the Bubble app, the live wiring, and the submission package.
> A model **cannot click inside Bubble** — so each workorder is tagged:
>
> - **`[MODEL]`** — a lower-grade coding model can execute this end-to-end and commit a real file. Paste the block as-is.
> - **`[HUMAN]`** — only you can do it in-browser; the matching `[MODEL]` block produces the exact runbook you follow, so you never guess.
>
> Open the **`bookleaf-royalty-build`** folder in your model's workspace so the `docs/…` and `data/…` paths resolve. Paste one block at a time between the `=== PASTE ===` markers.

## Firing order

| WO | What | Who | Depends on |
|---|---|---|---|
| WO-N1 | Secret-scrub + import-sanity audit of the n8n export | `[MODEL]` | — (now) |
| WO-N2 | CSV import-readiness notes (field map, option sets, separators) | `[MODEL]` | — (now) |
| WO-N3 | **Bubble click-by-click runbook** (the big one) | `[MODEL]` writes → `[HUMAN]` executes | N2 |
| WO-N4 | End-to-end + privacy + idempotency test plan (with oracle values) | `[MODEL]` writes → `[HUMAN]` executes | — |
| WO-N5 | Stand up n8n + tunnel, import workflow, add credentials | `[HUMAN]` | WO-N1, `n8n/README.md` |
| WO-N6 | Build the Bubble app | `[HUMAN]` | WO-N3, WO-N2 |
| WO-N7 | Wire Bubble ↔ n8n (API Connector + callback) | `[HUMAN]` | N5 + N6 |
| WO-N8 | Fill README placeholders from the real build | `[MODEL]` (from your notes) | N6, N7 |
| WO-N9 | Demo script + submission packaging checklist | `[MODEL]` writes → `[HUMAN]` records/submits | all |

---

## WO-N1 — Secret-scrub + import-sanity audit  `[MODEL]`  *(do now)*

=== PASTE ===
No Bubble work. You are hardening a deliverable before submission. Read `n8n/royalty-summary.workflow.json` and `n8n/README.md`.

GOAL: Prove the n8n export is safe to submit and imports cleanly, and write a short audit report.

DO:
1. Scan the workflow JSON for anything that must NOT ship: real API keys, bearer tokens, passwords, `sk-`/`Bearer ` literals, a real `*.bubbleapps.io` host, a real `*.trycloudflare.com` host, personal emails, or any hard-coded secret. Credentials must only appear as n8n credential references or `{{$env.*}}` expressions.
2. Confirm the JSON parses and that every node referencing a credential uses a *named placeholder*, not an inline value. List each node → which credential/env it expects (cross-check against `n8n/README.md §2–3`).
3. Confirm there is an explicit error branch (an `errorTrigger` node and a `failed` callback) and that both success and failure paths call back to Bubble.

DELIVERABLE: `docs/SECURITY-SCRUB.md` — a checklist report: PASS/FAIL per item above, the exact list of credentials/env a reviewer must create, and any line that needs redaction before submission (quote the line + node name).

ACCEPTANCE: If anything sensitive is found, the report names the node and the exact value to remove. If clean, it states "No secrets embedded — safe to submit" with the evidence.
=== END PASTE ===

---

## WO-N2 — CSV import-readiness notes  `[MODEL]`  *(do now)*

=== PASTE ===
No Bubble work. Read `data/transformed/authors.csv`, `books.csv`, `payouts.csv`, and `docs/LLD.md §1`.

GOAL: Produce the exact mapping a person needs to import these CSVs into Bubble without wiring mistakes.

DO (inspect the real files, do not assume):
1. For each CSV, list every column → the target Bubble data type + field (per LLD §1) + Bubble field type (text / number / date / list / option set). Flag the stable-key columns (`author_key`, `book_key`, `payout_key`) and the foreign-key columns (`books.author_key`, `payouts.book_key`/`author_key`) used to rewire relationships AFTER import.
2. Call out the formatting gotchas you actually observe, e.g.: the `available_on` column packs multiple platforms into one cell (report the exact separator so it maps to a Bubble "list" correctly); date columns are ISO `YYYY-MM-DD`; in-production books have empty `mrp`/`publication_date`/royalty cells (confirm which rows).
3. Enumerate the distinct values that must become **option sets**: every distinct `status` value (books), the `print_partner` values, and the platform values inside `available_on`. These seed the `BookStatus`, print-partner, and platform option sets.
4. Give the post-import relink recipe: import order (Authors → Books → Payouts), then how to set `Book.Author` by matching `author_key`, and `Payout.Book`/`Payout.Author` by matching `book_key`/`author_key`.

DELIVERABLE: `docs/IMPORT-NOTES.md` with the column→field tables, the distinct-value lists for option sets, the formatting gotchas, and the relink recipe.

ACCEPTANCE: A person who has never seen the JSON can import all three CSVs and correctly link every book to its author and every payout to its book using only this file.
=== END PASTE ===

---

## WO-N3 — Bubble click-by-click runbook  `[MODEL]` writes, `[HUMAN]` executes

=== PASTE ===
No Bubble automation is possible — you are WRITING the runbook a human will follow click-by-click. Read `docs/LLD.md` (§1 data model, §2 privacy rules, §3 workflows), `docs/IMPORT-NOTES.md` (if present), and `docs/HLD.md`. Do not invent Bubble features; if a step needs a specific Bubble UI location, describe where it lives (e.g. "Data tab → Option sets", "App Data → New Thing", "Workflow tab → New → API Workflow", "Settings → API", "Privacy tab").

GOAL: `docs/BUBBLE-RUNBOOK.md` — a numbered, do-this-then-that guide that takes a Bubble beginner from empty app to a working Author + Admin portal, in the exact order the assignment rewards (schema → privacy → data → pages → workflows → logins).

SECTIONS (each a numbered checklist with the precise field names/types from LLD §1):
1. **Option sets** — `Role`, `BookStatus`, `PayoutStatus`, `StatusBadge`, `LogStatus`, plus print-partner and platform sets, with their exact values (pull values from IMPORT-NOTES).
2. **Data types & fields** — `Author`, `Book`, `Payout`, `NotificationLog`, `Config`; extend built-in `User` with `role` + `Author`. Mark the cache fields (`total_earned/paid/pending`, `payout_status`, `status_badge`). State the field type for each.
3. **Config row** — create ONE Config record: `overdue_days=90`, `payout_cycle=quarterly`, `settlement_window_days=45`, `min_payout_threshold=1000`, `webhook_url` (leave blank until WO-N5).
4. **Import data** — CSV import per IMPORT-NOTES, then the relink steps; how to spot-check a book→author link.
5. **Privacy rules** (LLD §2) — default-deny, then per data type the exact condition (author sees `This Author = Current User's Author`; Book where `Book's Author = Current User's Author`; admin sees all). Note that privacy is tested by logging in as two authors.
6. **Author portal** — a page with My Books (repeating group: title, isbn, genre, status, publication_date, mrp, availability), per-book Royalty Overview (copies_sold, royalty_earned, royalty_paid, royalty_pending, last_payout_date), the consolidated totals, and the green/yellow/red/na badge bound to `status_badge` (conditional formatting).
7. **Admin portal** — all-authors list with summary stats; filters by city, by payout_status, and search by name; click-through Author Detail (reuse the author view); Notification Log list; the per-author "Generate & Send Royalty Summary" button; the bulk button.
8. **Backend workflows** (LLD §3) — `trigger_one(author)`, `n8n_callback` (secret-checked), DB trigger `recompute_on_payout`, scheduled `nightly_overdue_sweep`. Give the step list for each as in LLD §3.
9. **Logins** — create one author account linked to an Author record, and one admin account (`role=admin`).

For each workflow, write the "When … / Only when … / Do …" steps exactly as a Bubble workflow reads. Keep it skimmable: short imperative steps, bold the Bubble UI location at the start of each section.

ACCEPTANCE: Following only this file, a Bubble beginner can reproduce the schema, privacy rules, both portals, and the four backend workflows, with field names matching LLD §1 so the WO-N4 tests pass.
=== END PASTE ===

---

## WO-N4 — Test plan with oracle values  `[MODEL]` writes, `[HUMAN]` executes

=== PASTE ===
No Bubble work. Read `docs/ROYALTY-MATH-SPEC.md`, then run the oracle to get ground-truth numbers:
`npx tsx scripts/royalty-oracle.ts data/transformed` (use the actual command from `package.json`; today = the review date, pass it if the CLI accepts it).

GOAL: `docs/TEST-PLAN.md` — the script a human runs to prove the app works, with EXPECTED values taken from the oracle so pass/fail is objective.

INCLUDE:
1. **Data integrity** — pick 3 authors (one fully-paid, one overdue/never-paid, one with a book in production) and list the oracle's expected per-book figures + badges + author totals + payout_status. The human confirms Bubble shows the same.
2. **Privacy isolation** — log in as Author A; confirm Author B's books/figures are unreachable in the UI AND via a Data API call; repeat reversed. Record the exact URLs/steps.
3. **Single trigger** — click Generate & Send for one author → NotificationLog goes pending→processing→success, email_body populated; verify the matching n8n execution ran.
4. **Bulk trigger** — eligible = authors with total_pending > 0; confirm one log per eligible author and no duplicates.
5. **Idempotency** — double-click Generate & Send fast → exactly one log / one email (Bubble guard or n8n de-dupe).
6. **Error path** — break the AI key once → log flips to `failed`, UI shows an error (not an infinite spinner), and it is reconcilable.
7. **Badge time logic** — note which books are RED vs would be YELLOW at the review date, per the oracle.

DELIVERABLE: `docs/TEST-PLAN.md` as a checkbox list with expected values filled in from the oracle run (not placeholders).

ACCEPTANCE: Every row has a concrete expected value or a clear pass condition; a reviewer could run it unaided.
=== END PASTE ===

---

## WO-N5 — Stand up n8n + tunnel, import, credentials  `[HUMAN]`

Follow `docs/NEXT-STEPS.md §Step 2` and `n8n/README.md`. In short:
1. Run n8n (Docker or `npx n8n`) → open `http://localhost:5678`.
2. Expose it: `cloudflared tunnel --url http://localhost:5678` → copy the `https://<random>.trycloudflare.com` URL.
3. Import `n8n/royalty-summary.workflow.json`; create the 3–4 credentials + env vars from `n8n/README.md §2–3` (use the audit from WO-N1 as the checklist).
4. **Activate** → copy the production webhook URL → you'll paste it into Bubble `Config.webhook_url` in WO-N7.

> Keep the n8n + cloudflared windows running during review. The demo recording is your insurance if the tunnel dies.

---

## WO-N6 — Build the Bubble app  `[HUMAN]`

Execute `docs/BUBBLE-RUNBOOK.md` (from WO-N3) top to bottom, using `docs/IMPORT-NOTES.md` (WO-N2) for the import. Keep a running note of anything that was hard or that you worked around — that becomes README §7 (feed it to WO-N8). Add `musavir@bookleafpub.in` as a collaborator when the app is presentable.

---

## WO-N7 — Wire Bubble ↔ n8n  `[HUMAN]`

Per `docs/LLD.md §4` + `docs/NEXT-STEPS.md §Step 6`:
1. Paste the WO-N5 webhook URL into `Config.webhook_url`.
2. **API Connector** call "Trigger n8n": `POST {Config.webhook_url}`, header `X-Secret: <WEBHOOK_SECRET>` (same value as n8n), body `{authorId, logId, nonce}`. Set a **timeout** so the admin UI can't hang.
3. Confirm the callback hits your `n8n_callback` backend workflow and flips the NotificationLog. The secret must be identical in Bubble, the n8n `WEBHOOK_SECRET` env, and the `Bubble Callback X-Secret` credential.
4. Run WO-N4's single-trigger + error-path tests.

---

## WO-N8 — Fill README from the real build  `[MODEL]`  *(after N6–N7)*

=== PASTE ===
Read `README.md`. It has two `[Pending Bubble Build]` placeholders: §1 (live app URL + demo accounts) and §7 (Challenges & Learning). I will paste my build notes below. Replace ONLY those placeholders; do not alter other sections or invent features that weren't built. Keep the senior design-doc tone. Section 7 must honestly cover: what was new about Bubble/n8n, what was hard (privacy rules, cache recompute, tunnel, idempotency), and how I worked around it.

MY BUILD NOTES:
<<< paste your real notes + live URL + the author/admin test logins here >>>

ACCEPTANCE: README has no remaining `[Pending]` markers; §1 shows the live URL + test logins; §7 reads as a genuine learning account.
=== END PASTE ===

---

## WO-N9 — Demo script + submission checklist  `[MODEL]` writes, `[HUMAN]` records

=== PASTE ===
Read the assignment's "What to submit" (README/assignment) and `docs/BUILD-PLAN.md §5`. Write `docs/DEMO-SCRIPT.md`: a 3–5 minute screen-recording shot list — (1) author portal login + My Books + badges, (2) admin portal list/filter/search + author detail, (3) click Generate & Send, (4) show the n8n execution running, (5) show the NotificationLog flip to Success + the generated email. Include a spoken-line cue per shot and a timer budget.

Also append a final **Submission checklist**: Bubble editor access to `musavir@bookleafpub.in`; live URL + 1 author + 1 admin login; scrubbed `n8n/royalty-summary.workflow.json` (per WO-N1); README complete; 3–5 min recording; privacy verified via two author logins.

ACCEPTANCE: The shot list fits in 5 minutes and covers every element the assignment says the recording must show.
=== END PASTE ===
