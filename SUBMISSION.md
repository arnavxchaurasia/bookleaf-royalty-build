# BookLeaf Technical Assignment — Submission Package

**Candidate:** Arnav Chaurasia
**Project:** Author Royalty Dashboard & Automated Notification System
**Stack:** Bubble.io · n8n · LLM (Groq `openai/gpt-oss-20b`)

---

## Live links

| What | URL | Notes |
|---|---|---|
| **Bubble app (dev/live)** | `https://bookleaf-royalty-52127.bubbleapps.io/version-test` | Admin + author portals |
| **n8n (deployed)** | `https://bookleaf-n8n-38tw.onrender.com` | Render Free; kept warm via GitHub Action |
| **n8n production webhook** | `…/webhook/bookleaf-royalty-summary` | Active; HMAC/`X-Secret` auth |
| **GitHub repo** | `https://github.com/arnavxchaurasia/bookleaf-royalty-build` | **Private** — invite the BookLeaf reviewer as a collaborator so they can view it |

## Demo logins

- **Admin:** `admin@bookleafpub.test`
- **Author 1 (Priya Sharma, `auth_AUTH001`):** `priya@bookleafpub.test`
- **Author 2 (`auth_AUTH002`):** `author2@bookleafpub.test`

Bubble editor access is shared with **`musavir@bookleafpub.in`** as a collaborator.

---

## Deliverables checklist (assignment §5)

- [x] **Bubble editor access** shared with BookLeaf (collaborator).
- [x] **Live app URL** + one admin + one author login (above).
- [x] **n8n workflow JSON** export, secrets scrubbed — [`n8n/royalty-summary.workflow.json`](n8n/royalty-summary.workflow.json) (full design) and [`n8n/royalty-summary.freeplan.workflow.json`](n8n/royalty-summary.freeplan.workflow.json) (deployed inline variant). **n8n is also live** at the URL above.
- [x] **README** — schema & why, Bubble↔n8n integration, prompt strategy, error handling, challenges — [`README.md`](README.md).
- [ ] **3–5 min screen recording** — author portal → admin portal → Generate & Send → n8n execution → Notification Log flips to Success. Script: [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md). _(Record while everything is live — this is the one manual step.)_
- [x] **Privacy** — author-role users read only their own rows (Bubble Privacy Rules, default-deny), verifiable by `Run as` each author.

---

## What's proven working (end-to-end)

Clicking **Generate & Send Royalty Summary** for Priya in the live Bubble app POSTs the
inline payload to the live n8n webhook, which verifies the `X-Secret`, checks idempotency,
computes the figures deterministically, has the LLM write prose (no arithmetic), and returns
the email synchronously. Bubble writes it to `NotificationLog` as **`success`**. Verified
figures for Priya: **earned ₹19,908 · paid ₹16,338 · pending ₹3,570**, overdue, next payout
`2027-02-14`.

Quick re-verify from a terminal:

```bash
curl -sS -X POST https://bookleaf-n8n-38tw.onrender.com/webhook/bookleaf-royalty-summary \
  -H "Content-Type: application/json" -H "X-Secret: <WEBHOOK_SECRET>" \
  --data '{"authorId":"auth_AUTH001","logId":"verify-1","nonce":"verify-1",
           "author":{"author_key":"auth_AUTH001","name":"Priya Sharma","email":"priya@example.com"},
           "books":[{"title":"The Silent Harbor","status":"published","copies_sold":342,
                     "royalty_earned":11970,"royalty_paid":8400,"royalty_pending":3570}]}'
```

---

## Known limitations (stated honestly)

- **Bubble Free plan** blocks the Data/Workflow APIs, so the integration uses inline "Option B"
  (Bubble sends author+books in the webhook; n8n responds synchronously) instead of n8n
  fetching from Bubble + posting a callback. The full fetch/callback design is in
  [`n8n/royalty-summary.workflow.json`](n8n/royalty-summary.workflow.json) and the README.
- **Render Free** n8n sleeps after ~15 min idle (~50s cold start) and has no persistent disk,
  so a restart wipes the workflow/credentials — restore steps and a keep-warm Action are in
  [`deploy/DEPLOY.md`](deploy/DEPLOY.md). A persistent instance removes both caveats.

---

## Draft submission message (edit + send to BookLeaf)

> Subject: BookLeaf Technical Assignment — Arnav Chaurasia
>
> Hi <name>,
>
> Please find my completed assignment — the Author Royalty Dashboard & Automated
> Notification System (Bubble + n8n + LLM).
>
> • Live app: https://bookleaf-royalty-52127.bubbleapps.io/version-test
>   — Admin: admin@bookleafpub.test · Author: priya@bookleafpub.test
> • GitHub (code, docs, n8n export, README): https://github.com/arnavxchaurasia/bookleaf-royalty-build
>   (I've added you as a collaborator since the repo is private)
> • Live n8n webhook pipeline is deployed and active.
> • Demo recording: <link>
> • Bubble editor access is already shared with musavir@bookleafpub.in.
>
> The README covers the schema and trade-offs, the Bubble↔n8n contracts, the
> deterministic-math + prose-only prompt strategy, error handling/idempotency, and the
> challenges I hit (Bubble Free-plan API limits, n8n sandboxing, deployment). Happy to walk
> through any of it.
>
> Thanks,
> Arnav
