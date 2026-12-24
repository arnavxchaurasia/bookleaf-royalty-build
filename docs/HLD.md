# High-Level Design — Author Royalty Dashboard & Automated Notification System

> BookLeaf Publishing — Full-Stack Assignment 2 of 2
> Stack: **Bubble.io** (application) + **n8n** (automation) + **LLM API** (email authoring)
> Status: design draft. Field-level specifics marked **[confirm vs JSON]** are finalized once Assignment 1's `bookleaf_sample_data.json` + Knowledge Base arrive.

---

## 1. Purpose

Authors log in and see **their own** royalty data. Admins see **everyone**, and can trigger an **AI-written royalty-summary email** for one author or in bulk. Every trigger runs through n8n, is written by an LLM, delivered/logged, and its outcome (Success/Failed) is recorded back in Bubble.

The graded qualities are **security, robustness, reliability, scalability, maintainability** — in a no-code stack these live in the *design*, not in code. This document is the design.

---

## 2. Constraints & context

| Constraint | Implication |
|---|---|
| Bubble free plan | No dedicated capacity; pages can be slow → favor cached/derived fields over live aggregation. No cross-step transactions → emulate concurrency control. |
| n8n self-hosted + persistent tunnel (not ngrok) | Webhook must stay reachable for days during review → **Cloudflare Tunnel** (stable named URL) or host n8n on a small always-on server. |
| LLM = cheap model (Haiku / gpt-4o-mini) | Fine for prose. **Never used for arithmetic.** Key stays server-side in n8n credentials. |
| 5 days, Bubble may be new | Thin-vertical-slice first; docs 15% ⇒ keep a running build log. |
| Dataset: 10 authors, 18 books, reused from A1 | Includes authors with active payouts, pending-never-paid, books in production, multiple print partners. Design must handle every variation. |

---

## 3. System architecture

```
          ┌───────────────────────────── BUBBLE APP ──────────────────────────────┐
          │  Data: User · Author · Book · RoyaltyRecord · Payout · NotificationLog │
          │        · Config                                                        │
          │  UI:   Author Portal (own data)   |   Admin Portal (all data)          │
          │  Rules: row-level privacy (author = own; admin = all)                  │
          │  Logic: cached aggregates via DB triggers · nightly overdue sweep      │
          └───────────────┬───────────────────────────────────▲───────────────────┘
                          │ (1) webhook: {authorId, logId, nonce} + HMAC/secret    │ (5) callback:
                          │                                                        │  {logId, status,
                          ▼                                                        │   emailBody, ts}
          ┌─────────────────────────────── n8n ────────────────────────────────────┐
          │  Webhook → Verify secret → Idempotency check → Fetch author (Data API)  │
          │  → Function (compute + verify MATH, build structured summary)           │
          │  → AI node (prose only) → [ok] format → (SMTP send, bonus) → callback   │
          │                         → [err] catch → callback Failed                 │
          └───────────────┬───────────────────────────────────┬────────────────────┘
                          │ (3) structured data + prompt       │ (4b bonus) email
                          ▼                                     ▼
                    ┌───────────┐                        ┌───────────┐
                    │  LLM API  │                        │   SMTP    │
                    └───────────┘                        └───────────┘
```

**Reachability:** local n8n is exposed through a **Cloudflare Tunnel** so Bubble (and the reviewer) can reach the webhook at a stable `https://…` URL without a paid static IP.

---

## 4. End-to-end flow — single trigger

1. Admin opens an author's detail page, clicks **Generate & Send Royalty Summary**.
2. Bubble **creates one `NotificationLog`** row in state `pending` with a unique `idempotencyKey` (`authorId + dateHour` or a UUID). A conditional guard blocks creation if a `pending`/`processing` log for that author already exists → **no double-send**.
3. Bubble calls the n8n webhook with `{authorId, logId, nonce}` + an auth header (shared secret, ideally HMAC of the body). Button flips to a loading state; a **timeout** is armed so the UI can't hang forever.
4. n8n **verifies the secret** (rejects strangers), **checks idempotency** (ignores a duplicate `logId`), **fetches the author's full data** from the Bubble Data API (single source of truth).
5. A **Function node computes and verifies every number** (totals, pending, status, next-payout date) and builds a structured summary object.
6. The **AI node** receives the structured numbers + a strict prompt and returns **prose only** — greeting, per-book lines, breakdown, payout expectation, closing.
7. **Output:** log the email body back to Bubble (required); optionally send via SMTP to a test inbox (bonus).
8. n8n **callbacks** Bubble: set the `NotificationLog` to `success` (or `failed`) with timestamp, email body, and any error message. Bubble UI updates; button re-enables.

**Any failure** (AI down, Data API unreachable, timeout) → n8n's catch path sets `failed` + reason; Bubble surfaces it. Nothing breaks silently.

---

## 5. End-to-end flow — bulk trigger

- Admin clicks **Send to all authors with pending royalties**.
- Bubble selects eligible authors, then uses **"Schedule API workflow on a list"** with a small interval (e.g., 2–5s apart) → one webhook per author, **paced** so we don't hammer the LLM or trip rate limits (backpressure).
- Each author flows through the exact single-trigger path above (same webhook, same idempotency, same callback). One log row per author.

---

## 6. Security model

| Layer | Control |
|---|---|
| **Data isolation** | Bubble **privacy rules** (row-level): an author-role user can read only rows where `Author = currentUser.Author`. Admin-role reads all. Enforced server-side, not by hiding UI. Tested by logging in as different authors. |
| **Webhook auth** | n8n webhook is **not openly callable**. Bubble sends a shared secret header; preferred upgrade = **HMAC signature** of the body (Stripe/GitHub-style) that n8n recomputes and compares. |
| **Callback auth** | n8n → Bubble callback hits a backend API workflow that **also requires the secret** (so nobody can forge "Success"). |
| **Secrets** | LLM key + Bubble admin API token live **only in n8n credentials**, never in a Bubble client page or the exported workflow JSON. |
| **Least privilege** | n8n uses a scoped Bubble API token; authors never get admin pages/data. |

---

## 7. Reliability & correctness model

| Concern | Design |
|---|---|
| **Double-click / duplicate** | Idempotency key + "only when no pending/processing log exists" guard (optimistic concurrency control). n8n also ignores a repeated `logId`. |
| **State machine** | `NotificationLog.status`: `pending → processing → success | failed`. Conditional writes ("only when still pending") prevent lost updates. |
| **Error handling (n8n)** | Explicit error branch + workflow-level catch → always ends in a callback; transient AI/API errors get **one bounded retry with backoff**, then `failed`. |
| **Error handling (Bubble)** | Webhook call has a timeout; on no-response/error the UI shows an error state, not an infinite spinner. |
| **Correctness of money** | **All figures computed deterministically** (Bubble cached fields + re-verified in n8n). The LLM only writes words around numbers we already trust. |
| **Observability** | `NotificationLog` is the audit trail: who, when, status, error, email body — this is our logging story. |

---

## 8. Data-integrity model

- **Cached/derived fields** (`total_earned`, `total_paid`, `total_pending`, `status`) stored on Author/Book for fast reads (Bubble can't join or aggregate cheaply). Deliberate, documented denormalization.
- **Database trigger workflows** recompute those caches whenever an underlying `Payout`/`RoyaltyRecord` changes → always consistent, no manual refresh.
- **Nightly scheduled sweep** re-evaluates **time-derived** status: a book becomes *overdue* simply because days pass, with no data change to trigger on. A daily job flips green/yellow→red when thresholds cross.

---

## 9. Key decisions (the "justify your choice" log)

| # | Decision | Chosen | Why | Alternative (and why not) |
|---|---|---|---|---|
| D1 | How n8n gets author data | **Thin webhook (IDs only) → n8n fetches via Bubble Data API** | Single source of truth; fresh at send time; shows API-connector competence; small signed payload | Full payload in webhook → simpler but ships stale/large data and leaks more over the wire |
| D2 | Webhook security | **Shared secret header; HMAC if time permits** | Stops open calls; HMAC proves it's really Bubble | Open webhook = instant security fail |
| D3 | Duplicate protection | **Idempotency key + pending-log guard** | Satisfies the explicit idempotency requirement; safe retries | No guard → accidental double emails |
| D4 | Aggregates | **Cached derived fields + DB triggers + nightly sweep** | Fast reads on a slow free plan; correct time-based status | Live aggregation every page load → slow + recomputes constantly |
| D5 | AI role | **Prose only; math done by us** | Money accuracy; no hallucinated numbers | LLM does math → wrong royalty figures |
| D6 | n8n reachability | **Self-host + Cloudflare Tunnel** | Stable URL for days, free, no ngrok churn | ngrok free → URL changes, must stay running |
| D7 | Email output | **Log to Bubble (required) + optional SMTP to test inbox (bonus)** | Meets requirement; bonus if time | — |
| D8 | Entity model (flat data) | **Author → Book (authoritative math) + Payout projection; drop RoyaltyRecord** | Real dataset is flat per-book; `Payout` serves admin UI without double-counting | Summing a Payout table alongside Book fields risks double-counting |
| D9 | Minimum payout threshold | **₹1,000 author-level threshold in Config** | KB rule: accumulated pending < ₹1,000 rolls over to next quarter | Hard-coding or omitting threshold gives wrong payout expectations |

---

## 10. Open items / assumptions (resolve early)

- **[blocker]** Assignment 1 `bookleaf_sample_data.json` + Knowledge Base not yet in hand → schema field names and the **payout-cycle rule** (quarterly + 45-day window) are **parameterized** until confirmed. Email sent requesting them.
- **[assumption]** Royalty data may be flat-per-book or time-series per period — schema supports both (see LLD §Entities); confirm against JSON.
- **[assumption]** "Next payout date" uses a quarterly cycle + 45-day settlement; exact dates come from the KB. Modeled as **Config** values so the rule is editable, not hard-coded.

---

## 11. Division of labor

| Who | Builds |
|---|---|
| **Claude (orchestrator)** | This design; schema + privacy spec; math spec; n8n node graph + API contracts; AI prompt; README outline; reviews Antigravity's output. |
| **Antigravity (builder)** | Code artifacts: data-transform script (JSON → per-entity import files), the math/verification helper, the **n8n workflow JSON**, the README draft. |
| **You (in Bubble)** | Create data types, pages, privacy rules, workflows, API Connector calls by following the LLD click-spec; import data; wire relationships; record the demo. |

See `BUILD-PLAN.md` for sequencing and discrete workorders.
