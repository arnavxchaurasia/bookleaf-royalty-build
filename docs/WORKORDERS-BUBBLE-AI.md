# Bubble Build — Browser-Agent Workorder (AI-driven)

> **What this is:** instructions for an AI with **browser automation** (Claude in Chrome, computer-use, or equivalent) to build the Bubble app by operating the Bubble editor directly. It mirrors `WORKORDERS-BUBBLE.md` but is written as agent actions.
>
> **Read this reality first.** Bubble's editor is a drag-and-drop canvas with no public build API — every data type, workflow, privacy rule and UI element is manual clicking. A browser agent *can* do this, but it is **fragile**: element positions shift, the canvas scrolls, and some screens are ambiguous. So this workorder is built to be **safe under imperfect automation**:
> - The agent works in small, **self-verifying** steps and uses the **Bubble Data API** (which *is* scriptable) to confirm schema/data rather than trusting the canvas.
> - **🧍 HUMAN CHECKPOINT** marks steps the agent must hand back: account creation, API-token creation, anything behind a password/OAuth/email, the collaborator invite, and the screen recording. The agent must **stop and ask**, never enter credentials or accept terms itself.
> - After any step the agent cannot complete confidently in ~2 tries, it **pauses and reports** with a screenshot, rather than clicking blindly.
>
> **Source of truth for every value:** `docs/BUBBLE-RUNBOOK.md`, `docs/IMPORT-NOTES.md`, `docs/LLD.md §1–4`, `docs/PROD-DESIGN.md §4`. Verify figures against the oracle: `npx tsx scripts/royalty-oracle.ts data/transformed`.

---

## Phase 0 — Preconditions  🧍 HUMAN CHECKPOINT
The human does these once, then hands the browser to the agent already logged in:
1. Create a free Bubble account and a new app; open the editor. **The agent does not create accounts or enter passwords.**
2. In the app: **Settings → API** → enable the Data API, expose the `Author`, `Book`, `Payout`, `NotificationLog` endpoints, and **generate an API token**. Paste the token + the app's Data API base (`https://<app>.bubbleapps.io/version-test/api/1.1/obj`) into the agent's working notes (not committed to git).
3. Confirm the editor tab is open and the agent's browser extension is connected to it.

**Agent gate:** the agent calls `GET {base}/Author` with the token and gets `200` (empty list is fine). If 401/403, stop and ask the human to re-check the token/endpoints.

---

## Phase 1 — Schema (option sets, data types, Config)
**Agent actions**, following `BUBBLE-RUNBOOK.md §1–3`:
1. Data tab → **Option sets**: create `Role, BookStatus, PayoutStatus, StatusBadge, LogStatus, PrintPartner, Platform` with values from `IMPORT-NOTES.md §3`. After each, screenshot and confirm the values list.
2. Data tab → **Data types**: create `Author, Book, Payout, NotificationLog, Config`; add every field + type from `LLD §1` (including cache fields). Extend `User` with `role` + `Author`.
3. App Data → **New Config** row with `overdue_days=90, payout_cycle=quarterly, settlement_window_days=45, min_payout_threshold=1000`, `webhook_url` blank.

**Self-verify (no human needed):** `GET {base}/Author` returns the fields the agent defined; the agent diffs the returned keys against `LLD §1` and reports any missing field. Do **not** proceed with a missing field.

---

## Phase 2 — Data load + relink
**Agent actions:**
1. Prefer the **Data API** over CSV upload for determinism: for each row in `data/transformed/authors.csv` then `books.csv` then `payouts.csv`, `POST {base}/{Type}` with the mapped fields (`IMPORT-NOTES.md`), capturing Bubble's returned `_id` keyed by the CSV stable key (`author_key`/`book_key`).
2. Second pass: `PATCH` each `Book` to set `Author` = the author's Bubble `_id` (matched by `author_key`); `PATCH` each `Payout` to set `Book`/`Author`. Split `available_on` on `; ` into the `Platform` list.

**Self-verify:** counts = 10 / 18 / 12 via `GET …/Author?limit=100` etc. Spot-check 3 books resolve to the right author `_id`. The agent runs the oracle and asserts totals earned **₹243,382** / paid **₹202,543** / pending **₹40,839**, 0 anomalies. Mismatch → stop and report the diff.

> If the Data API blocks writes on the free plan, fall back to CSV import in the editor (`IMPORT-NOTES.md` relink recipe) — a canvas task; expect to pause for the human on the upload dialog.

---

## Phase 3 — Privacy rules  (then 🧍 HUMAN CHECKPOINT to verify)
**Agent actions:** Data tab → Privacy → per `LLD §2`: default-deny, author sees only `This <Type>'s Author = Current User's Author`, admin sees all, `NotificationLog`/`Config` admin-only.

**🧍 HUMAN CHECKPOINT — the graded test:** the agent **cannot** log in as two authors (needs passwords). The human logs in as Author A, then Author B, and confirms isolation in the UI; the agent assists by issuing a `GET …/Book` with Author A's session cookie if the human pastes it, and confirms only A's books return. Do not fake this — it's 15% of integration grade.

---

## Phase 4 — UI (author + admin portals)
**Agent actions**, `BUBBLE-RUNBOOK.md §6–7`. This is the **most fragile** phase (drag-drop layout). Work element-by-element, screenshot after each, and build reusable elements once (`BadgeChip`, `RoyaltyCard`, `AuthorRow`):
- Author portal: My Books repeating group; per-book Royalty Overview; consolidated totals; badge bound to `status_badge`.
- Admin portal: all-authors list + filters (city, payout_status) + name search; author detail; Notification Log; single + bulk trigger buttons.

**Self-verify:** the agent loads the preview URL, reads the page, and checks 3 authors' displayed figures against `TEST-PLAN.md §1`. **Pause rule:** if a drag/drop or responsive-layout step fails twice, screenshot and hand to the human rather than thrashing.

---

## Phase 5 — Backend workflows + admin CRUD
**Agent actions**, `BUBBLE-RUNBOOK.md §8 & §10`, `PROD-DESIGN.md §4.1 & §5`:
- `recompute_on_payout` (DB trigger), `nightly_overdue_sweep` (scheduled), `n8n_callback` (secret-checked API workflow).
- Admin CRUD: New Author / New Book / **Record Payout** (creates Payout **and** updates `Book.royalty_paid` + `last_payout_date` → fires recompute).

**Self-verify:** agent uses Record Payout to add a ₹500 payout to one book via the UI, then `GET` that book + author and confirms caches/badge updated. Revert the test payout after.

---

## Phase 6 — Wire Bubble ↔ n8n
**Preconditions:** n8n + tunnel already up (`WORKORDERS-BUBBLE.md WB-1`, a human/ops step).
**Agent actions:** paste the webhook URL into `Config.webhook_url`; build the API Connector "Trigger n8n" (`POST {Config.webhook_url}`, header `X-Secret`, body `{authorId, logId, nonce}`, with a timeout). 🧍 **HUMAN CHECKPOINT** for pasting the shared secret value (a credential) — the agent wires the field but the human supplies the secret.

**Self-verify:** trigger one author; `GET …/NotificationLog/{id}` flips `pending→processing→success` with `email_body` set; confirm the n8n execution ran.

---

## Phase 7 — Robustness, validate, submit  (mostly 🧍 HUMAN)
- Agent runs idempotency (double-trigger via UI) and the error path (human swaps in a bad AI key); agent confirms log=`failed`, UI shows an error.
- **🧍 HUMAN:** add `musavir@bookleafpub.in` as collaborator; record the 3–5 min demo (`DEMO-SCRIPT.md`); gather live URL + author/admin logins; final secret scrub; submit. The agent can draft README §1/§7 text but does not submit.

---

## Appendix — API / Webhook testing stack

Tools for exercising the Data API and the n8n webhook/callback outside the browser. Pick one per row; all are free.

| Need | Tool(s) | Use for |
|---|---|---|
| Fire a request, inspect response | **curl** / **HTTPie** (`http`) | scripted one-offs, CI-style checks |
| GUI request builder + saved collections | **Postman** / **Hoppscotch** (web, no install) | building the Data API + webhook calls, reusing them |
| Expose local n8n to the internet | **Cloudflare Tunnel** (`cloudflared`) / **ngrok** | so Bubble can reach the webhook |
| See exactly what Bubble POSTs | **webhook.site** (throwaway URL) | capture Bubble's real payload/headers before n8n is ready |
| Compute the HMAC header | **openssl** / Node one-liner | sign the body for `X-Signature` |
| Load/replay | **k6** or `hey` (optional) | sanity-check bulk trigger pacing |

> **Safety:** these hit a dev app with the `version-test` token only. Keep the token + `WEBHOOK_SECRET` in your shell env, never in a committed file, never in a URL query string.

### Setup (env vars once per shell)
```bash
export BUBBLE_BASE="https://<app>.bubbleapps.io/version-test/api/1.1"
export BUBBLE_TOKEN="<bubble-data-api-token>"
export N8N_WEBHOOK="https://<random>.trycloudflare.com/webhook/<path>"
export WEBHOOK_SECRET="<same-secret-as-n8n-env>"
```

### 1. Bubble Data API — read (auth check + fetch an author)
```bash
# list authors (expect 200 + results[])
curl -s -H "Authorization: Bearer $BUBBLE_TOKEN" "$BUBBLE_BASE/obj/Author?limit=3" | jq '.response.results | length'
# books for one author (constraint query)
curl -s -G -H "Authorization: Bearer $BUBBLE_TOKEN" "$BUBBLE_BASE/obj/Book" \
  --data-urlencode 'constraints=[{"key":"Author","constraint_type":"equals","value":"<authorId>"}]' | jq '.response.count'
```

### 2. Bubble Data API — write (seed a row, then clean up)
```bash
# create (returns {"id":"..."} )
curl -s -X POST -H "Authorization: Bearer $BUBBLE_TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Test Author","city":"Pune","email":"qa@example.test"}' "$BUBBLE_BASE/obj/Author"
# delete it afterwards
curl -s -X DELETE -H "Authorization: Bearer $BUBBLE_TOKEN" "$BUBBLE_BASE/obj/Author/<id>"
```

### 3. n8n webhook — shared-secret path (`X-Secret`)
```bash
curl -s -i -X POST "$N8N_WEBHOOK" \
  -H "Content-Type: application/json" -H "X-Secret: $WEBHOOK_SECRET" \
  -d '{"authorId":"<id>","logId":"<logId>","nonce":"'"$(date +%s)"'"}'
# wrong secret → expect 401 from VerifyAuth
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$N8N_WEBHOOK" -H "X-Secret: nope" -d '{}'
```

### 4. n8n webhook — HMAC path (`X-Signature`, preferred)
```bash
BODY='{"authorId":"<id>","logId":"<logId>","nonce":"'"$(date +%s)"'"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -r | cut -d' ' -f1)
curl -s -i -X POST "$N8N_WEBHOOK" -H "Content-Type: application/json" -H "X-Signature: $SIG" -d "$BODY"
```
> The signature is HMAC-SHA256 over the **raw body bytes** — send the exact same string you signed (don't let the client re-serialize it).

### 5. Capture what Bubble actually sends
1. Put a **webhook.site** URL into `Config.webhook_url` temporarily, click Generate & Send, and read the captured headers/body.
2. Confirm it matches the `{authorId, logId, nonce}` + `X-Secret`/`X-Signature` contract, then switch `webhook_url` back to the real n8n URL.

### 6. Idempotency / error smoke tests
```bash
# fire the same logId twice fast → second should be ignored (200 ignored_duplicate), one email only
for i in 1 2; do curl -s -o /dev/null -w "%{http_code} " -X POST "$N8N_WEBHOOK" \
  -H "X-Secret: $WEBHOOK_SECRET" -d '{"authorId":"<id>","logId":"DUP-123","nonce":"'"$i"'"}'; done; echo
```
Error path: set a bad LLM key in n8n → trigger → confirm the callback writes `status:"failed"` on the `NotificationLog` (`GET $BUBBLE_BASE/obj/NotificationLog/<logId>`).

> **Agent note:** use these to self-verify Phases 2, 6 and 7 without the browser. A `vitest` integration test can wrap §1–§4 so the webhook contract is checked in CI.

---

## Operating rules for the agent (non-negotiable)
1. **Never** enter passwords, API keys, OAuth consent, payment, or accept terms. Stop at those and ask. (These are the standard financial/credential/consent guardrails — they apply even though this is a dev app.)
2. Prefer the **Data API** (scriptable, verifiable) over canvas clicks wherever a step allows it.
3. After each phase, **self-verify via API** and report a one-line status + any diff. Do not advance past a failed gate.
4. On any step not confidently done in ~2 attempts: screenshot, stop, hand to the human. No blind clicking.
5. Keep the token/secret in working notes only — **never commit** them.
6. Everything the agent builds, the human must be able to explain in the founder call — so the agent annotates each workflow it creates with a short name/description matching the runbook.
