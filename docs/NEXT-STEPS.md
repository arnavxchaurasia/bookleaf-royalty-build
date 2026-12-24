# Next Steps — ordered path to submission

Legend: **[A]** Antigravity (code, paste-ready) · **[You]** in-browser / local · **[Me]** I verify or produce on request.

| # | Step | Who | Blocked by |
|---|---|---|---|
| 1 | Apply the fix workorder (`FIXES-WO.md`) | **[A]** | — (do now) |
| 2 | Stand up n8n + Cloudflare Tunnel | **[You]** | — (do now, parallel) |
| 3 | Build the Bubble app (schema→privacy→pages→workflows) | **[You]** | dataset for import |
| 4 | Get the dataset + KB (email already drafted) | **[You]** | BookLeaf reply |
| 5 | Dataset reconciliation (`WO-5` below) | **[A]** | dataset |
| 6 | Wire Bubble ↔ n8n (API Connector + callback + Config.webhook_url) | **[You]** | 2 + 3 |
| 7 | Validate, record demo, submit | **[You]** | all |

---

## Step 2 — n8n + Cloudflare Tunnel (local, free, persistent-enough)

Windows / PowerShell. Keep both windows running during review; the screen recording is the backup.

**Run n8n** (Docker is cleanest; you already have Docker):
```powershell
docker run -it --rm --name n8n -p 5678:5678 -v n8n_data:/home/node/.n8n `
  -e WEBHOOK_SECRET=<make-a-long-random-string> `
  -e BUBBLE_BASE=https://<your-app>.bubbleapps.io `
  -e LLM_API_URL=https://api.openai.com/v1/chat/completions `
  -e LLM_MODEL=gpt-4o-mini `
  -e OVERDUE_DAYS=90 -e PAYOUT_CYCLE=quarterly -e SETTLEMENT_WINDOW_DAYS=45 `
  docker.n8n.io/n8nio/n8n
```
(or `npx n8n` if you prefer no Docker). Open http://localhost:5678.

**Expose it** with a Cloudflare quick tunnel (no account/domain needed):
```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:5678
```
It prints a stable `https://<random>.trycloudflare.com` URL that lives as long as the process runs. That host is your n8n base; the **webhook production URL** is `https://<random>.trycloudflare.com/webhook/<path>` (n8n shows it on the Webhook node after you Activate the workflow).

**Import + credentials:**
1. In n8n: Import `n8n/royalty-summary.workflow.json`.
2. Create the named credentials the workflow references (see `n8n/README.md`): **LLM API Key (Bearer)**, **Bubble Admin API Token**, **Bubble Callback X-Secret**, and (optional) **SMTP Test Account**. Secrets live here — never in the JSON.
3. **Activate** the workflow, copy the production webhook URL → you'll paste it into Bubble `Config.webhook_url`.

> Note: a quick-tunnel URL changes if you restart `cloudflared`. If that's annoying, a free Cloudflare **named** tunnel (needs a domain) gives a fixed URL — optional, not required for the grade.

---

## Step 3 — Build the Bubble app (follow `LLD.md` for field-level detail)

Build order (do them in this sequence — schema first, UI last, per the assignment's own guidance):

1. **Option sets:** `Role`, `BookStatus`, `PayoutStatus`, `StatusBadge`, `LogStatus` (LLD §1).
2. **Data types + fields + relationships:** `Author`, `Book`, `Payout`, `RoyaltyRecord` (if the data is per-period), `NotificationLog`, `Config`; extend `User` with `role` + `Author`. Add the **cache fields** on Author/Book (LLD §1).
3. **Config row:** one record — `overdue_days=90`, `payout_cycle=quarterly`, `settlement_window_days=45`, `webhook_url` (fill after Step 2).
4. **Import data** (after dataset): import the WO-1 `data/transformed/*.csv`, then **rewire relationships** using the stable keys (books→authors, payouts→books). Verify with the oracle (see WO-5).
5. **Privacy rules** (LLD §2): author sees only own rows; admin sees all. Default-deny. **Test by logging in as two different authors.**
6. **Author portal:** My Books + Royalty Overview + status badges (badge logic = cache field, computed by trigger).
7. **Admin portal:** author list + filters (city / payout status / name) + detail view + Notification Log + single trigger + bulk trigger.
8. **Backend workflows:** DB trigger `recompute_on_payout`; scheduled `nightly_overdue_sweep`; API workflow `n8n_callback` (secret-protected). (LLD §3)
9. **Logins:** create one **author** account linked to an Author, and one **admin** account.

---

## Step 6 — Wire Bubble ↔ n8n

- **API Connector** call "Trigger n8n": `POST {Config.webhook_url}`, header `X-Secret: <WEBHOOK_SECRET>` (same value as n8n env), body `{authorId, logId, nonce}` (LLD §4.1). Add a **timeout** so the admin UI can't hang.
- **Callback**: n8n hits the `n8n_callback` backend workflow with the same secret → updates the `NotificationLog`.
- Confirm the secret in Bubble == `WEBHOOK_SECRET` in n8n == the `Bubble Callback X-Secret` credential.

---

## WO-5 — Dataset reconciliation  *(paste into Antigravity once the JSON arrives)*

=== PASTE ===
The real `bookleaf_sample_data.json` has arrived. Place it at `data/bookleaf_sample_data.json`. Read `docs/LLD.md §8` and `docs/ROYALTY-MATH-SPEC.md §8` (the confirm-vs-JSON lists). No Bubble work.

1. Run `scripts/transform.ts` on the real file. Confirm STEP 0 structure output, and that counts ≈ 10 authors / 18 books. Fix the field mapping in the transform if the real keys differ from what was assumed; re-run until counts and relationships are right.
2. Run `scripts/royalty-oracle.ts data/transformed`. Sanity-check a few authors by hand (one fully-paid, one overdue, one with a book in production).
3. Decide flat-vs-per-period: if the data stores per-period `royalty_records`, confirm the oracle AND node 7 (via `build-n8n-math.ts`) both consume them; if flat, confirm both read book-level fields. Re-run `build-n8n-math.ts` and `parity.test.ts` — all green.
4. Fill `docs/ROYALTY-MATH-SPEC.md §5` payout-cycle values from the Knowledge Base once known (quarter-end dates + the 45-day basis); keep them in Config, not hard-coded.
5. Report: final counts, any mapping changes, any data anomalies (over-payments, odd statuses), and confirm all tests pass.
=== END PASTE ===

---

## Step 7 — Validate, record, submit
- Privacy test: log in as Author A, confirm Author B's data is unreachable (UI + Data API).
- Trigger single + bulk; confirm Notification Log flips to Success/Failed; check an n8n execution.
- Force a failure (bad AI key) once → confirm it logs `failed` and the UI shows an error, not a spinner.
- Record the **3–5 min** demo while everything is live.
- **Scrub the n8n export** of any secrets before submitting.
- Submission checklist: `docs/BUILD-PLAN.md §5`.

---

### Housekeeping
`bookleaf-royalty-build` is now canonical (code + docs + README). The older `bookleaf-royalty-dashboard` folder is a stale duplicate of the docs — delete or ignore it so edits don't go to the wrong copy.
