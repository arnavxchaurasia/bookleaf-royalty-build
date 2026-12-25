# Demo Recording Script & Submission Checklist

> **Target length:** 3–5 minutes (aim for **4:00**).  
> **Setup before hitting Record:** n8n running + Cloudflare Tunnel active + Bubble app open in two browser profiles/incognito windows (Author A & Admin).

---

## 1. Shot List (4-Minute Budget)

| Time | Shot | Screen Action | Spoken-Line Cue |
|---|---|---|---|
| **0:00 – 0:45** *(45s)* | **1. Author Portal & Privacy** | Log in as **Priya Sharma** (`auth_AUTH001`) on `author_portal`. Show consolidated totals (`₹19,908` earned, `₹16,338` paid, `₹3,570` pending). Scroll **My Books**: point out `Whispers of the Ganges` (**RED** badge) and `The Saffron Diaries` (**GREEN** badge). Briefly show `Farhan Sheikh` (`auth_AUTH008`) in a second incognito window to prove row-level privacy isolation. | *"Here is the Author Portal. Logged in as Priya Sharma, she only sees her own books and totals—row-level Bubble privacy rules block any other author's data, which we also verify by logging in as Farhan Sheikh."* |
| **0:45 – 1:45** *(60s)* | **2. Admin Portal: List, Filters & Detail** | Switch to **Admin** session on `admin_portal`. Show all 10 authors with summary stats. Filter by **City** (e.g., `Bangalore`), filter by **Payout Status** (`overdue`), and search by **Name** (`Sneha`). Click **Sneha Kulkarni** to open her detail view—point out her 2 published **RED** books and `Midnight in Mysore` (**N/A – In Production**, no numbers). | *"On the Admin Portal, we see all 10 authors with cached totals. Admins can filter by city, payout status, or search by name. Opening Sneha Kulkarni shows both her overdue published books and her in-production title with no fabricated figures."* |
| **1:45 – 2:30** *(45s)* | **3. Trigger Single Summary + Idempotency** | Click **Generate & Send Royalty Summary** for Sneha Kulkarni. Show the button disable / `"Sending…"` state and the new `NotificationLog` row appear as `pending`. | *"Clicking Generate & Send creates a single NotificationLog with an idempotency key and fires a thin webhook with only the authorId and logId to n8n—blocking double-clicks while pending."* |
| **2:30 – 3:15** *(45s)* | **4. n8n Execution Live** | Switch to the **n8n** tab → **Executions**. Open the running/completed execution. Briefly hover/show: `2a. Verify Auth` → `4–5. Fetch Author & Books` → `7. Compute + Verify Math` (deterministic oracle) → `8. AI Node` (prose only) → `12. Callback Bubble Success` (and point out `13` / `14a` error branches). | *"In n8n, the workflow verifies the secret, fetches fresh data from Bubble's Data API, deterministically recomputes all math in the Code node, and passes verified numbers to the LLM for prose-only email generation—with explicit error branches."* |
| **3:15 – 4:00** *(45s)* | **5. Callback Result & Generated Email** | Switch back to Bubble `admin_portal` → **Notification Log** list. Show Sneha's log flipped to **Success** with `completed_at` timestamp. Open `email_body` popup and read/scroll the generated email (exact numbers, `2027-02-14` expected payout, in-production note). | *"The n8n callback updates the NotificationLog to Success and stores the generated email—every figure matches the deterministic oracle, with zero hallucinated numbers or dates."* |

---

## 2. Final Submission Checklist

- [ ] **Bubble Editor Access:** Shared with `musavir@bookleafpub.in` as collaborator.
- [ ] **Live App URL + Logins:**
  - Live Bubble URL added to [README.md §1](file:///C:/Users/user/Desktop/bookleaf-royalty-build/README.md).
  - 1 Author login + 1 Admin login tested and documented in [README.md §1](file:///C:/Users/user/Desktop/bookleaf-royalty-build/README.md).
- [ ] **n8n Workflow Export:** [royalty-summary.workflow.json](file:///C:/Users/user/Desktop/bookleaf-royalty-build/n8n/royalty-summary.workflow.json) verified clean per [SECURITY-SCRUB.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/SECURITY-SCRUB.md) (no embedded secrets).
- [ ] **README Complete:** Both `[Pending Bubble Build]` placeholders in [README.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/README.md) (§1 and §7) filled in via WO-N8.
- [ ] **Screen Recording (3–5 min):** Covers Author Portal, Admin Portal, Generate & Send trigger, n8n execution, and NotificationLog flipping to Success with generated email.
- [ ] **Privacy Verified:** Confirmed via two distinct author logins (UI + Data API) per [TEST-PLAN.md §2](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/TEST-PLAN.md).
