# n8n Workflow Setup & Import Guide

This folder contains the importable n8n workflow for BookLeaf Publishing's royalty summary notification pipeline.

> **Security notice:** No API keys, tokens, secrets, or real Bubble URLs are embedded in `royalty-summary.workflow.json`. All secrets use n8n credential placeholders or `$env` expressions.

---

## 1. Import Steps

1. Open your self-hosted n8n instance.
2. Click **Add workflow** → **Import from File...** and select `n8n/royalty-summary.workflow.json`.
3. Create the required **Credentials** and **Environment Variables** listed below.
4. Re-bind the placeholder credentials on nodes `4`, `5`, `6`, `8`, `12`, `13`, and `14c` (and `11` if enabling SMTP).
5. (Optional) Enable node `11. SMTP: Send Test Email (Optional)` if you want to send a real email to a test inbox.
6. Set the workflow to **Active** and copy the Production Webhook URL from `1. Webhook (POST Trigger)` into Bubble's `Config.webhook_url`.

---

## 2. Required Environment Variables

Set these in your n8n environment (`.env` or Docker compose):

| Variable | Description | Example |
|---|---|---|
| `N8N_BLOCK_ENV_ACCESS_IN_NODE` | Required on n8n v2+ so Code nodes can read `$env.*` | `false` |
| `NODE_FUNCTION_ALLOW_BUILTIN` | Required on n8n v2+ so node `2a` can `require('crypto')` | `crypto` |
| `WEBHOOK_SECRET` | Shared secret used to verify `X-Signature` (HMAC-SHA256) or `X-Secret` from Bubble | *(set a strong random string)* |
| `BUBBLE_DATA_API_BASE` | Base URL for Bubble Data API | `https://your-app.bubbleapps.io/version-test/api/1.1/obj` |
| `BUBBLE_API_BASE` | Base URL for Bubble app root (used for `/api/1.1/wf/n8n_callback`) | `https://your-app.bubbleapps.io/version-test` |
| `LLM_API_URL` | Chat completions endpoint (optional, defaults to OpenAI) | `https://api.openai.com/v1/chat/completions` |
| `LLM_MODEL` | Model name (optional, defaults to `gpt-4o-mini`) | `gpt-4o-mini` |
| `OVERDUE_DAYS` | Days before pending payout becomes overdue (optional, default `90`) | `90` |
| `PAYOUT_CYCLE` | Payout cycle label (optional, default `quarterly`) | `quarterly` |
| `SETTLEMENT_WINDOW_DAYS` | Days after quarter-end for expected payout (optional, default `45`) | `45` |

---

## 3. Required n8n Credentials

Create these in **Settings → Credentials** in n8n (none are included in the JSON):

1. **Bubble Admin API Token** (`Header Auth`)
   - Header Name: `Authorization`
   - Header Value: `Bearer <YOUR_BUBBLE_ADMIN_API_TOKEN>`
   - Used by nodes `4`, `5`, `6`.
2. **LLM API Key (Bearer)** (`Header Auth`)
   - Header Name: `Authorization`
   - Header Value: `Bearer <YOUR_OPENAI_OR_LLM_API_KEY>`
   - Used by node `8`.
3. **Bubble Callback X-Secret** (`Header Auth`)
   - Header Name: `X-Secret`
   - Header Value: `<SAME_SHARED_SECRET_AS_WEBHOOK_SECRET>`
   - Used by nodes `12`, `13`, `14c`.
4. **SMTP Test Account** (`SMTP`) *(optional, only if enabling node 11)*
   - Host, port, user, and password for your test inbox.
