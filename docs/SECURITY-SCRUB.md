# n8n Security-Scrub & Import-Sanity Audit

> **Target:** [royalty-summary.workflow.json](file:///C:/Users/user/Desktop/bookleaf-royalty-build/n8n/royalty-summary.workflow.json) (21 nodes)  
> **Cross-checked against:** [n8n/README.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/n8n/README.md) (§2–3)

**Verdict:** **No secrets embedded — safe to submit.**

---

## 1. Audit Checklist

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | No real API keys, `sk-` / `Bearer ` literals, passwords, or hard-coded secrets | **PASS** | Regex scan (`sk-[A-Za-z0-9]{10,}`, `Bearer\s+[A-Za-z0-9._-]{10,}`) returned `null`. Auth in `2a. Verify Auth (HMAC / Secret)` reads `$env.WEBHOOK_SECRET` at runtime. |
| 2 | No real `*.bubbleapps.io`, `*.trycloudflare.com`, or personal emails | **PASS** | Regex scan (`bubbleapps\.io`, `trycloudflare\.com`, `@gmail\.com`, `@bookleafpub\.in`) returned `null`. Placeholder fallback emails in disabled node `11` use `.local` (`royalties@bookleaf-example.local`, `test@bookleaf-example.local`). |
| 3 | Valid JSON & all credential references use named placeholders | **PASS** | `JSON.parse` succeeded cleanly (21 nodes). Every credential block uses `REPLACE_WITH_*` placeholder IDs and named credentials. |
| 4 | Explicit error branch & both success/failure paths call back to Bubble | **PASS** | Success path: `12. HTTP: Callback Bubble Success` → `12b. Respond 200 Success`. AI failure path: `8` (`onError: continueErrorOutput`) & `9` (false branch) → `13. HTTP: Callback Bubble AI Failed` → `13b. Respond 500 AI Failed`. Workflow catch: `14a. Error Trigger (Workflow Catch)` → `14b. Code: Format Workflow Error` → `14c. HTTP: Callback Bubble Error` (`status: 'failed'`). |

---

## 2. Node → Credential & Environment Variable Map

| Node | Credential Placeholder (`id` / `name`) | Environment Variables Read | Cross-Check vs `n8n/README.md` |
|---|---|---|---|
| `2a. Verify Auth (HMAC / Secret)` | *(none)* | `$env.WEBHOOK_SECRET` | Matches README §2 |
| `4. HTTP: Fetch Author` | `REPLACE_WITH_BUBBLE_API_CREDENTIAL_ID` / `Bubble Admin API Token` (`httpHeaderAuth`) | `$env.BUBBLE_DATA_API_BASE` | Matches README §2 & §3 |
| `5. HTTP: Fetch Books` | `REPLACE_WITH_BUBBLE_API_CREDENTIAL_ID` / `Bubble Admin API Token` (`httpHeaderAuth`) | `$env.BUBBLE_DATA_API_BASE` | Matches README §2 & §3 |
| `7. Code: Compute + Verify Math` | *(none)* | `$env.OVERDUE_DAYS`, `$env.PAYOUT_CYCLE`, `$env.SETTLEMENT_WINDOW_DAYS`, `$env.MIN_PAYOUT_THRESHOLD` | `MIN_PAYOUT_THRESHOLD` defaults to `1000` if unset (optional to add to `.env`) |
| `8. AI Node: Generate Prose Email` | `REPLACE_WITH_LLM_API_CREDENTIAL_ID` / `LLM API Key (Bearer)` (`httpHeaderAuth`) | `$env.LLM_API_URL`, `$env.LLM_MODEL` | Matches README §2 & §3 |
| `11. SMTP: Send Test Email (Optional)` *(disabled)* | `REPLACE_WITH_SMTP_CREDENTIAL_ID` / `SMTP Test Account` (`smtp`) | `$env.SMTP_FROM`, `$env.SMTP_TEST_INBOX` | Optional per README §1 & §3 |
| `12. HTTP: Callback Bubble Success` | `REPLACE_WITH_WEBHOOK_SECRET_CREDENTIAL_ID` / `Bubble Callback X-Secret` (`httpHeaderAuth`) | `$env.BUBBLE_API_BASE` | Matches README §2 & §3 |
| `13. HTTP: Callback Bubble AI Failed` | `REPLACE_WITH_WEBHOOK_SECRET_CREDENTIAL_ID` / `Bubble Callback X-Secret` (`httpHeaderAuth`) | `$env.BUBBLE_API_BASE` | Matches README §2 & §3 |
| `14c. HTTP: Callback Bubble Error` | `REPLACE_WITH_WEBHOOK_SECRET_CREDENTIAL_ID` / `Bubble Callback X-Secret` (`httpHeaderAuth`) | `$env.BUBBLE_API_BASE` | Matches README §2 & §3 |

> **Doc note:** `n8n/README.md §1 & §3` mention a node `6` for `Bubble Admin API Token`. In the exported workflow, node `5. HTTP: Fetch Books` connects directly to `7. Code: Compute + Verify Math` (no node `6`, because per-book fields are authoritative and `Payout` is not fetched). This is intentional and safe.

---

## 3. Required Setup for a Reviewer / Fresh Import

### Credentials to create in n8n (**Settings → Credentials**)
1. **`Bubble Admin API Token`** (`Header Auth`): `Authorization: Bearer <YOUR_BUBBLE_ADMIN_API_TOKEN>` (bind to nodes `4`, `5`).
2. **`LLM API Key (Bearer)`** (`Header Auth`): `Authorization: Bearer <YOUR_OPENAI_OR_LLM_API_KEY>` (bind to node `8`).
3. **`Bubble Callback X-Secret`** (`Header Auth`): `X-Secret: <SAME_SHARED_SECRET_AS_WEBHOOK_SECRET>` (bind to nodes `12`, `13`, `14c`).
4. **`SMTP Test Account`** (`SMTP`, optional): only needed if enabling node `11`.

### Environment Variables
- **Required:** `WEBHOOK_SECRET`, `BUBBLE_DATA_API_BASE`, `BUBBLE_API_BASE`
- **Optional (have defaults):** `LLM_API_URL` (`https://api.openai.com/v1/chat/completions`), `LLM_MODEL` (`gpt-4o-mini`), `OVERDUE_DAYS` (`90`), `PAYOUT_CYCLE` (`quarterly`), `SETTLEMENT_WINDOW_DAYS` (`45`), `MIN_PAYOUT_THRESHOLD` (`1000`), `SMTP_FROM`, `SMTP_TEST_INBOX`.

---

## 4. Redaction Summary

**None required.** No lines contain real tokens, hosts, or personal emails. `n8n/royalty-summary.workflow.json` is clean and ready for submission.
