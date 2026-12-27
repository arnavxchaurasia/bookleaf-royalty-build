# Deploying n8n permanently (self-host)

The laptop + `trycloudflare` tunnel is fine for local dev, but it **can't be "live"** —
the URL dies when the tunnel or laptop stops, and the webhook de-registers after a
crash/restart (exactly what happened during testing). This guide stands n8n up
somewhere permanent with a **stable production webhook URL**.

Pick **one** of the two routes below. Both end the same way: a public n8n with the
royalty workflow Active, whose Production Webhook URL you paste into Bubble.

---

## Route A — Docker on a small VM (DigitalOcean / Hetzner / EC2, ~$5–6/mo)

Prereqs: a VM with Docker + Docker Compose, and a domain/subdomain (e.g.
`n8n.yourdomain.com`) pointed at the VM's IP, fronted by HTTPS (Caddy, Traefik,
or the provider's load balancer).

```bash
# on the VM, in this repo's deploy/ folder
cp .env.example .env
# edit .env: set N8N_HOST + WEBHOOK_URL to your domain, and fill every "replace-with-..."
#   generate secrets:  openssl rand -hex 32
docker compose up -d
docker compose logs -f n8n      # wait for "Editor is now accessible"
```

Then:
1. Open `https://n8n.yourdomain.com`, create the owner account (your login — I don't set this).
2. **Workflows → Import from File** → `../n8n/royalty-summary.workflow.json`.
3. Create the 3–4 credentials from [`../n8n/README.md`](../n8n/README.md#3-required-n8n-credentials).
4. Toggle the workflow **Active**. Open node **1. Webhook** and copy the **Production URL**
   (it will look like `https://n8n.yourdomain.com/webhook/bookleaf-royalty-summary`).
5. In Bubble → **API Connector → Trigger_n8n**, replace the URL with that Production URL,
   and confirm the `X-Secret` header matches `WEBHOOK_SECRET`.

HTTPS note: n8n must sit behind TLS. Easiest is Caddy as a reverse proxy —
`n8n.yourdomain.com { reverse_proxy localhost:5678 }` — which auto-provisions a cert.

---

## Route B — Render / Railway (managed, no VM, ~$7/mo)

These run **one container**; use the official `n8nio/n8n` image (skip the compose file).

1. New **Web Service** → Deploy from Docker image `n8nio/n8n:2.50.20`.
2. Add a **persistent disk** mounted at `/home/node/.n8n` (so workflows/credentials survive
   redeploys). On Render this is a Disk; on Railway a Volume.
3. Set environment variables — the same keys as [`.env.example`](.env.example), except:
   - `WEBHOOK_URL` / `N8N_HOST` = the URL the platform gives you
     (e.g. `https://bookleaf-n8n.onrender.com`).
   - You can keep SQLite (default) since the disk is persistent — omit the `DB_*` vars,
     or add a managed Postgres and set them.
4. Deploy, then follow steps 1–5 from Route A (owner setup → import → credentials →
   Active → copy webhook URL into Bubble).

> Free tiers that sleep on idle will drop the webhook registration — use a paid
> always-on instance for anything a reviewer might hit unannounced.

---

## What this project actually runs (Render Free) — and the gotchas we hit

The live instance is a Render **Free** Web Service in Singapore, from image
`docker.io/n8nio/n8n:1.112.6`, serving the **free-plan workflow**
[`../n8n/royalty-summary.freeplan.workflow.json`](../n8n/royalty-summary.freeplan.workflow.json)
(inline "Option B" — the Bubble-API fetch/callback/SMTP nodes are disabled because
Bubble's Free plan blocks `/api/1.1/obj/*` and `/api/1.1/wf/*`; n8n returns the
`emailBody` synchronously in the webhook response and Bubble stores it).

- **Live URL:** `https://bookleaf-n8n-38tw.onrender.com`
- **Production webhook:** `https://bookleaf-n8n-38tw.onrender.com/webhook/bookleaf-royalty-summary`

Two gotchas cost real time; both are now baked into the env below:

1. **Port probe → 502 restart loop.** n8n defaults to listening on IPv6 `::`
   (`n8n ready on ::, port 5678`), but Render's health probe is IPv4, so it never
   detects the open port and recycles the container. Fix: **`N8N_LISTEN_ADDRESS=0.0.0.0`**
   (plus `PORT=5678` / `N8N_PORT=5678`).
2. **OOM crash loop on 512 MB.** n8n **2.x** runs a large first-boot migration set that
   exceeds the Free tier's 512 MB (`JavaScript heap out of memory`). The Starter plan is
   *also* 512 MB, so it does not help. Fix: pin the lighter **`1.112.6`** image (last 1.x;
   boots fine in 512 MB and imports the 2.x-authored workflow cleanly).

### Environment variables (Render → Settings → Environment)

Copy the keys from [`.env.example`](.env.example) and fill real values from your secure
store (never commit them). The full set this instance uses:

```
# networking / render
N8N_HOST=bookleaf-n8n-38tw.onrender.com
N8N_PROTOCOL=https
WEBHOOK_URL=https://bookleaf-n8n-38tw.onrender.com
N8N_EDITOR_BASE_URL=https://bookleaf-n8n-38tw.onrender.com
PORT=5678
N8N_PORT=5678
N8N_LISTEN_ADDRESS=0.0.0.0          # <-- the IPv4 bind fix

# n8n code-node sandbox (so 2a can require('crypto') and read $env)
N8N_BLOCK_ENV_ACCESS_IN_NODE=false
NODE_FUNCTION_ALLOW_BUILTIN=crypto

# must stay CONSTANT or n8n cannot decrypt stored credentials after a restart
N8N_ENCRYPTION_KEY=<64-hex, from your secure store>

# app secrets / config
WEBHOOK_SECRET=<shared secret, same value Bubble sends as X-Secret>
LLM_API_URL=https://api.groq.com/openai/v1/chat/completions
LLM_MODEL=openai/gpt-oss-20b
LLM_API_KEY=<groq key>
OVERDUE_DAYS=90
PAYOUT_CYCLE=quarterly
SETTLEMENT_WINDOW_DAYS=45
MIN_PAYOUT_THRESHOLD=1000
GENERIC_TIMEZONE=Asia/Kolkata
N8N_DIAGNOSTICS_ENABLED=false
```

### Restore after a free-tier reset (IMPORTANT)

The Free tier has **no persistent disk**, so n8n's SQLite is ephemeral: a redeploy or
restart **wipes the workflow, credentials, and owner account** (env vars survive). To
rebuild in ~3 minutes:

1. Confirm the env vars above are still set (they persist). `N8N_ENCRYPTION_KEY` must be
   unchanged — if it changed, stored credentials can't be decrypted and must be recreated.
2. Open the live URL → create the owner account (your login).
3. **Workflows → Import from File** → `n8n/royalty-summary.freeplan.workflow.json` onto a
   **blank** canvas (import is additive — clear any starter node first).
4. Open node **8. AI Node** → create the **LLM API Key (Bearer)** Header Auth credential
   (`Authorization = Bearer <groq key>`). The 7 Bubble/SMTP nodes are disabled, so no other
   credential is needed to activate.
5. **Save**, toggle **Active**, and verify with the curl in the next section.
6. The Bubble API Connector URL is unchanged (same host), so no Bubble edit is needed.

> For a submission a reviewer might hit unannounced, a persistent instance (Render Starter
> **with a Disk**, Railway with a Volume, or a $5 VM from Route A) removes this fragility
> entirely. The free setup here is kept warm by
> [`.github/workflows/keep-warm.yml`](../.github/workflows/keep-warm.yml), which pings
> `/healthz` every ~10 min so the demo is not cold when opened.

---

## After either route — verify end-to-end

```bash
# health
curl -sS https://<your-n8n>/healthz          # -> {"status":"ok"}

# fire the webhook exactly as Bubble does (inline "Option B" payload; replace secret + host)
curl -sS -X POST https://<your-n8n>/webhook/bookleaf-royalty-summary \
  -H "Content-Type: application/json" \
  -H "X-Secret: <your WEBHOOK_SECRET>" \
  --data '{
    "authorId":"auth_AUTH001","logId":"verify-1","nonce":"verify-1",
    "author":{"author_key":"auth_AUTH001","name":"Priya Sharma","email":"priya@example.com"},
    "books":[{"title":"The Silent Harbor","status":"published","copies_sold":342,
              "royalty_earned":11970,"royalty_paid":8400,"royalty_pending":3570}]
  }'
```

A `200` with an `emailBody` means the pipeline is live. If you get
`"webhook ... is not registered"`, the workflow isn't **Active** — toggle it on.

See [`../n8n/README.md`](../n8n/README.md) for the full credential/env reference and the
node-by-node description.
