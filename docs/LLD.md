# Low-Level Design — Author Royalty Dashboard

> Companion to `HLD.md`. This is the build spec: data model, privacy rules, Bubble workflows, integration contracts, n8n node graph, and the AI prompt. Fields marked **[confirm vs JSON]** finalize once the dataset arrives.
>
> **See `PROD-DESIGN.md`** for the production-grade layering (domain / ports / adapters), the `Money`-in-paise decision, the `PayoutSchedule` strategy that removes the `payout_cycle` hard-code, and the admin CRUD (New Author / New Book / Record Payout) that makes the app manageable. Where the two differ, `PROD-DESIGN.md` wins.

---

## 1. Data model (Bubble data types)

Designed to 3NF logically, with **documented** cached fields for read performance. "Field of type X" = a Bubble link (reference).

### 1.1 `User` (Bubble built-in, extended)
| Field | Type | Notes |
|---|---|---|
| email / password | built-in | authentication |
| `role` | option set `Role` (`author`, `admin`) | drives privacy + routing |
| `Author` | Author | links a login to its author record (null for admins) |

### 1.2 `Author`
| Field | Type | Notes |
|---|---|---|
| `name` | text | |
| `city` | text | admin filter |
| `email` | text | [confirm vs JSON] |
| `Books` | list of Book | optional convenience; canonical link is Book→Author |
| **cache** `total_earned` | number | derived; recomputed by trigger |
| **cache** `total_paid` | number | derived |
| **cache** `total_pending` | number | derived (= earned − paid) |
| **cache** `payout_status` | option set `PayoutStatus` (`fully_paid`,`pending`,`overdue`) | author-level roll-up for admin filter |

### 1.3 `Book` (authoritative source of royalty math)
| Field | Type | Notes |
|---|---|---|
| `Author` | Author | **canonical relationship** |
| `title`,`isbn`,`genre` | text | |
| `status` | text / option (`Published & Live`, `In Production - Cover Design`, `In Production - Typesetting`, …) | classified by substring (`production` → `in_production`) |
| `publication_date` | date | nullable for in-production |
| `mrp` | number | |
| `author_royalty_per_copy` | number | per-copy royalty |
| `print_partner` | text/option (`In-House`,`Repro India`,`Epitome Books`) | |
| `available_on` | list of text / option | platform availability |
| `copies_sold` | number | mapped from `total_copies_sold` |
| `royalty_earned` | number | mapped from `total_royalty_earned` |
| `royalty_paid` | number | mapped from `royalty_paid` |
| `royalty_pending` | number | derived/cross-checked (`earned − paid`) |
| `last_payout_date` | date | mapped from `last_royalty_payout_date` |
| **cache** `status_badge` | option set `StatusBadge` (`green`,`yellow`,`red`,`na`) | per-book indicator |

### 1.4 `Payout` *(D1 UI projection only — never summed for math)*
| Field | Type | Notes |
|---|---|---|
| `Book` / `Author` | link | one row per book with `royalty_paid > 0` |
| `amount` | number | cumulative `royalty_paid` for that book |
| `payout_date` | date | `last_royalty_payout_date` |
> **D1:** The real dataset has flat per-book totals and no per-period `RoyaltyRecord` ledger. `Payout` is populated as a lightweight projection for the admin "payout history" UI; all math reads `Book` fields directly.

### 1.6 `NotificationLog` (the state machine + idempotency)
| Field | Type | Notes |
|---|---|---|
| `Author` | Author | who it was for |
| `idempotencyKey` | text (unique by convention) | `authorId + "-" + roundedHour` or UUID |
| `status` | option set `LogStatus` (`pending`,`processing`,`success`,`failed`) | |
| `triggered_by` | User | admin who clicked |
| `triggered_at` | date | |
| `completed_at` | date | set by callback |
| `email_body` | text (long) | the generated email (verifiable output) |
| `error_message` | text | on failure |

### 1.7 `Config` (single row — editable rules, no hard-coding)
| Field | Type | Notes |
|---|---|---|
| `overdue_days` | number | default 90 |
| `payout_cycle` | text | `quarterly` |
| `settlement_window_days` | number | default 45 |
| `min_payout_threshold` | number | default 1000 (₹1,000 minimum payout; below this rolls over) |
| `webhook_url` | text | n8n Cloudflare Tunnel URL |
| (secrets live in n8n, **not here**) | | |

---

## 2. Privacy rules (row-level — the security test)

| Data type | author-role user | admin-role user | everyone else |
|---|---|---|---|
| Author | view **only** `This Author = currentUser.Author` | view all | none |
| Book | view only where `Book.Author = currentUser.Author` | all | none |
| RoyaltyRecord / Payout | only where parent's Author = currentUser.Author | all | none |
| NotificationLog | (none for authors) | all | none |
| Config | none | admin (or app-admin only) | none |

Rule of thumb: **default-deny**, then grant the owner and admin. Verified by logging in as Author A and confirming Author B's data is unreachable (both in UI and via the Data API).

---

## 3. Bubble workflows

### 3.1 Client — Admin single trigger (`Generate & Send`)
```
When button clicked:
  1. Only when: no NotificationLog exists for This Author with status = pending/processing   ← idempotency guard
  2. Create NotificationLog: Author=This Author, status=pending,
       idempotencyKey = This Author's id & "-" & (Current date/time rounded to hour),
       triggered_by=Current User, triggered_at=Current date/time
  3. API Connector call "Trigger n8n" with body {authorId, logId=result of step 2, nonce}
       header: X-Signature / X-Secret
  4. Set button state = loading; show "Sending…"
  (Bubble API call timeout → on error: set log.status=failed, error="no response", show error toast)
```

### 3.2 Client — Admin bulk trigger
```
When bulk button clicked:
  1. Search Authors where total_pending > 0  (eligible)
  2. Schedule API Workflow on a list  (list = eligible authors, interval 3s)
        → backend workflow "trigger_one(author)" which runs steps 1–3 of 3.1 per author
```

### 3.3 Backend — `trigger_one(author)` (API workflow)
Same as 3.1 steps 1–3, server-side, so bulk is paced and idempotent.

### 3.4 Backend — `n8n_callback` (public API workflow, secret-protected)
```
Params: logId, status, emailBody, errorMessage, completedAt, secret
  1. Only when secret valid (else 403)
  2. Make changes to NotificationLog (logId):
       status=status, email_body=emailBody, error_message=errorMessage, completed_at=completedAt
```

### 3.5 Backend — DB trigger `recompute_on_payout`
```
When Payout / RoyaltyRecord is created or changed:
  recompute the parent Book caches (copies_sold, royalty_earned/paid/pending, last_payout_date, status_badge)
  then recompute the Author caches (totals + payout_status)
```

### 3.6 Backend — scheduled `nightly_overdue_sweep`
```
Daily (e.g., 02:00):
  For each Book: recompute status_badge using TODAY (catches time-crossed overdue)
  Recompute Author.payout_status
```

---

## 4. Integration contracts

### 4.1 Bubble → n8n (webhook)
```
POST  {Config.webhook_url}
Headers:
  Content-Type: application/json
  X-Secret: <shared secret>              # floor
  X-Signature: hex(HMAC_SHA256(body, secret))   # preferred
Body:
  { "authorId": "...", "logId": "...", "nonce": "..." }
```

### 4.2 n8n → Bubble Data API (fetch)
```
GET {bubbleDataApiBase}/Author/{authorId}        (Bearer <bubble admin token>)
GET {bubbleDataApiBase}/Book?constraints=[{key:"Author",constraint_type:"equals",value:authorId}]
GET …/Payout?constraints=[... by book/author ...]
```

### 4.3 n8n → Bubble (callback)
```
POST {bubbleBase}/api/1.1/wf/n8n_callback
Headers: X-Secret: <shared secret>
Body: { "logId","status":"success|failed","emailBody","errorMessage","completedAt" }
```

---

## 5. n8n workflow — node by node

```
1  Webhook (POST)                         ── receives {authorId, logId, nonce} + headers
2  Function: verify signature             ── recompute HMAC / compare secret; IF invalid → Respond 401 + stop
3  Function/IF: idempotency               ── (optional) track seen logIds in static data / Bubble; dup → stop 200
4  HTTP Request: fetch Author             ── Bubble Data API (Bearer admin token from n8n credentials)
5  HTTP Request: fetch Books              ── by Author
6  HTTP Request: fetch Payouts/Royalty    ── by Book/Author
7  Function: COMPUTE + VERIFY MATH        ── per ROYALTY-MATH-SPEC.md; build structured summary object
8  AI node (Chat model)                   ── system+user prompt (§6); returns PROSE ONLY
9  IF: AI ok?
     ├─ true →  10 Function: assemble email (subject+body)
     │          11 (bonus) SMTP node: send to test inbox
     │          12 HTTP: callback Bubble status=success + emailBody
     └─ false → 13 HTTP: callback Bubble status=failed + errorMessage
14 Error Trigger / workflow catch         ── any node throws → callback failed (never silent)
   Retry policy on nodes 4–8: 1 retry, backoff ~2s, for transient errors only.
```

Node hygiene for the grade: **name every node** by what it does, keep the two branches visually separate, and show the error path explicitly.

---

## 6. AI prompt spec (prose only + Knowledge Base context)

**System:**
> You are BookLeaf Publishing's author-relations assistant. Write a warm, empathetic, professional royalty-summary email.
>
> BookLeaf Policy Context (reference only — never recalculate or invent numbers/dates):
> - Royalty split: 80% of net profit to the author, 20% to BookLeaf (net profit = MRP − printing cost − platform commission − shipping).
> - Payout schedule: calculated quarterly and paid within 45 days of the quarter ending, via bank transfer.
> - Minimum payout threshold: ₹1,000 accumulated across the author's books; balances below ₹1,000 roll over to the next quarterly cycle.
> - Production stages: Manuscript Received → Editing → Cover Design → Typesetting → Proofreading → ISBN Assignment → Printing → Distribution Setup → Published & Live.
>
> Communication Tone:
> - Authors are partners, not customers to manage. Be empathetic, specific (use exact numbers, dates, and statuses provided), and clear.
> - If royalties are delayed or overdue (badge RED / status overdue), own it directly without corporate deflection and state a clear next step.
> - **You are given final, verified figures — never recalculate, never invent numbers or dates.** Output plain email text only (greeting → body → closing). No markdown, no preamble.

**User (template, filled from the Function node's structured object):**
```
Author: {{name}}
Consolidated: earned {{total_earned}}, paid {{total_paid}}, pending {{total_pending}}
Overall status: {{payout_status}}
Next payout expectation: {{next_payout_sentence}}   # computed, or "" 
Books:
{{#each books}}
 - {{title}} ({{status}}): copies {{copies_sold}}, earned {{royalty_earned}}, paid {{royalty_paid}}, pending {{royalty_pending}}, last payout {{last_payout_date|or "none"}}
{{/each}}
In production (status only, no figures): {{in_production_titles}}

Write the email. Requirements:
- Personal greeting using the author's name.
- One short line per PUBLISHED book with its figures.
- A clear total earned / paid / pending breakdown.
- If pending > 0, state when the next payout is expected (use the sentence above; do not compute your own date).
- If fully paid, give a positive acknowledgement.
- If any books are in production, add a brief status note (no numbers).
- Warm, professional closing signed "The BookLeaf Team".
```

Edge cases are handled by *what we put in the object* (empty figures for in-production, a "fully paid" flag, a prebuilt payout sentence) — the model just renders prose. See `ROYALTY-MATH-SPEC.md`.

---

## 7. Error-handling matrix

| Failure | Detection | Behavior |
|---|---|---|
| Bad/missing secret | n8n node 2 | 401, stop, nothing logged as success |
| Duplicate trigger | Bubble guard + n8n node 3 | no second email; log stays single |
| Bubble Data API unreachable | nodes 4–6 throw | retry once → else callback `failed` + reason |
| LLM API fails/times out | node 8 / IF | retry once → else callback `failed` |
| n8n never responds | Bubble API timeout | UI error state; log can be reconciled to `failed` |
| SMTP fails (bonus) | node 11 | still callback `success` for the log (email body saved); note SMTP error |

---

## 8. Confirm-against-dataset checklist
- [ ] Exact field names/types in the JSON → map to §1.
- [ ] Royalty = per-period records or flat per-book? → keep/skip §1.4.
- [ ] Book `status` values (production vs published naming).
- [ ] Whether "paid" is a Payout history or a single number per book.
- [ ] KB: exact quarterly cycle dates + 45-day window → fill `Config`.
