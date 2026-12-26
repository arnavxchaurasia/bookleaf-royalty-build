# UI Polish Workorder — BookLeaf Royalty Dashboard (Bubble)

> **Why this exists:** the app is functionally wired (login, portals, n8n trigger, privacy rules
> all work), but the screens are raw default Bubble: unlabeled `Type here…` inputs, buttons jammed
> into the top-left corner, no layout, no branding, blank index page. Bubble Proficiency is **25%**
> of the grade and explicitly rewards a *clean, intuitive UI*. This workorder makes the three pages
> (`login`, `author_portal`, `admin_portal`) and the `BadgeChip` reusable look like a real product —
> **no logic changes**, only layout, styling, labels, and states.
>
> **Scope rule:** do **not** touch any workflow, data source, privacy rule, or API call. If a step
> seems to require a logic change, STOP and flag it. This is cosmetic only.
>
> **References:** [BUBBLE-RUNBOOK.md](./BUBBLE-RUNBOOK.md) (page/element names),
> [LLD.md](./LLD.md), [DEMO-SCRIPT.md](./DEMO-SCRIPT.md).

---

## 0. Design tokens (define once, reuse everywhere)

BookLeaf's own brand is a warm, literary green. Use this palette across all pages so the app reads
as one system. In Bubble, set these as **Styles** (Design tab → *Styles* / *This element is a style*)
so a later color change is one edit, not fifty.

| Token | Hex | Use |
|---|---|---|
| `brand/primary` | `#1F5F4E` (deep green) | primary buttons, headers, active nav |
| `brand/primary-dark` | `#17493B` | button hover / pressed |
| `brand/accent` | `#C9A24B` (muted gold) | highlights, focus ring, "Built on Bubble" cover |
| `ink/900` | `#1A1A1A` | primary text |
| `ink/600` | `#555555` | secondary text, labels |
| `ink/300` | `#C9CDCB` | input borders, dividers |
| `surface/page` | `#F6F7F5` | page background |
| `surface/card` | `#FFFFFF` | cards, panels |
| `state/green` | `#1E8E5A` bg / `#FFFFFF` text | badge: Paid |
| `state/yellow` | `#D9A520` bg / `#1A1A1A` text | badge: Pending |
| `state/red` | `#C0392B` bg / `#FFFFFF` text | badge: Overdue |
| `state/na` | `#8A8F8C` bg / `#FFFFFF` text | badge: In Production |

**Typography:** one font family (Inter or Nunito Sans — both free in Bubble).
- Page title: 28px / 700
- Section header: 18px / 600
- Body: 15px / 400, `ink/900`
- Label / caption: 13px / 600, `ink/600`, letter-spacing 0.3px

**Spacing scale:** use multiples of 8 (8 / 16 / 24 / 32). Card padding 24. Field vertical gap 16.
**Corners:** inputs & buttons `radius 8`; cards `radius 12`. **Shadow:** cards get a soft shadow
(`0 2 8 rgba(0,0,0,0.06)`).

> Set **page background = `surface/page`** on all three pages first — kills the stark white default.

---

## 1. `login` page

**Current state:** `Log In` button pinned top-left overlapping two unlabeled `Type here…` boxes; no
title, no centering, no logo. Index (`/`) is blank.

**Target:** a centered sign-in card on the page background.

### 1.1 Layout
1. Put everything inside a **Group `CardLogin`**, centered on the page:
   - Width `380`, `surface/card` background, `radius 12`, soft shadow, padding `32`.
   - Center it: parent page as a **Column/Row container** with *align center* both axes, OR set
     `CardLogin` to a fixed width and use *Center the group horizontally* + top margin ~`120`.
2. Inside `CardLogin`, stack (vertical group, 16px gap):
   - **Logo / wordmark** — a Text "📖 **BookLeaf**" in `brand/primary`, 22px/700 (swap for an image
     if you have a logo asset). Center aligned.
   - **Subtitle** — Text "Author Royalty Dashboard", 14px, `ink/600`, center.
   - **Field: Email** — a **Label** Text "Email" (label style) ABOVE an input; input placeholder
     `you@email.com`, full width, `ink/300` border, radius 8, height 44, padding-left 12.
   - **Field: Password** — Label "Password" above the password input; placeholder `••••••••`.
   - **Button `Log In`** — full width, height 44, `brand/primary` bg, white text 15px/600, radius 8;
     hover → `brand/primary-dark`. (Keep its existing click workflow untouched.)
   - **Error text** (optional) — a Text below the button, red, hidden by default, shown on
     login-failure condition if one already exists. Do **not** add new workflow logic if absent.

### 1.2 Cover the Bubble badge (optional, free-plan constraint)
The "Built on Bubble" badge is forced on the free plan and **cannot be removed** — leave it. Do not
waste time hiding it; judges know it's a free-tier constraint.

### 1.3 Index page redirect (fixes the blank `/`)
The root page renders blank. Add a page-load guard on the **`index`** page (Workflow → *When page is
loaded*): `Go to page login` (unconditionally, or → `author_portal`/`admin_portal` when a user is
already logged in). This is the one allowed "logic" touch because today a judge landing on the root
URL sees a white screen. If you'd rather keep it pure-cosmetic, instead drop a centered
`CardLogin`-style panel with a "Go to sign in" button on `index`.

---

## 2. `author_portal` page

**Target:** a clean dashboard — top bar, totals summary cards, then a tidy list of book cards.

### 2.1 Top bar (Group `HeaderBar`, full width, height 64, `brand/primary` bg)
- Left: "📖 BookLeaf" wordmark in white, 18px/700.
- Right: `Current User's Author's name` (white, 14px) + a **Log Out** button (ghost/outline white).
  Reuse the existing logout workflow if one exists; otherwise a plain text link — no new logic.

### 2.2 Totals summary (Group `TotalsRow`, 3–4 stat cards in a row, 16px gap, below header)
Each stat = a small card (`surface/card`, radius 12, padding 20, soft shadow) with:
- caption label (`ink/600`, 13px/600 uppercase) and a big number (`ink/900`, 24px/700).
- Cards: **Total Earned** (`…total_earned` formatted `₹#,##0`), **Total Paid**, **Total Pending**,
  and **Status** (a `BadgeChip` reusable bound to `…payout_status`).
- Keep the exact same data bindings already in place; only wrap them in styled cards.

### 2.3 My Books repeating group → book **cards**, not a raw list
For each cell (set cell height ~`180`, add 16px gap between cells, cell = `surface/card` card style):
- **Row 1:** `title` (18px/600, `ink/900`) on the left; a `BadgeChip` (bound to `status_badge`) on
  the right.
- **Row 2 (caption):** `genre` · `isbn` · `status's Display` in `ink/600` 13px, separated by " · ".
- **Row 3 (figures, hidden for In-Production books — keep existing condition):** four mini-stats
  `Copies Sold`, `Earned`, `Paid`, `Pending`, each as label+value, laid in a row.
- **Row 4:** `Last payout: …last_payout_date` (fallback "none") in `ink/600` 13px.
- Keep every data expression and the existing "hide when Production" conditionals **unchanged** —
  you are only restyling the container and text.

### 2.4 Empty state
If an author has 0 visible books, show a centered muted message "No books yet." (Add via a Text with
condition `RepeatingGroup's list:count is 0`, if not already present — cosmetic only.)

---

## 3. `admin_portal` page

**Target:** same header + a filter bar + an authors table + the notification log, all on cards.

### 3.1 Header: reuse `HeaderBar` (title "BookLeaf · Admin").

### 3.2 Filter bar (Group `FilterBar`, card style, padding 16, row layout, 12px gap)
- Style the existing `Input Search` (placeholder "Search author name…", height 40, radius 8, border
  `ink/300`), `Dropdown City`, `Dropdown PayoutStatus` to match. Add a small label above each or use
  placeholders. **Keep their existing choices/data bindings.**
- Add a "Clear" ghost button only if a reset workflow already exists; otherwise skip.

### 3.3 Authors repeating group → table styling
- Give the RG a header row (a static Group above it): columns **Author · City · Earned · Paid ·
  Pending · Status · Action**, label style, `ink/600`.
- Each cell: alternating row tint (even rows `surface/page`), 12px vertical padding, `ink/300` bottom
  border. `payout_status` shown via `BadgeChip`. The **View / Send** button → `brand/primary`, small.
- Do not change the search constraints or the row click workflow.

### 3.4 Author detail popup `Popup Book` / detail group
- Give the popup a card look (radius 12, padding 24, white, shadow), a clear title
  `Parent group's Author's name`, and reuse the `author_portal` totals + book-card styling.
- Style the **"Generate & Send Royalty Summary"** button as the primary CTA. Keep its workflow and
  its disable/"Sending…" conditional **exactly** as built.
- Style the **Record Payout** popup inputs (Amount, Payout Date) with labels + the shared input style.

### 3.5 Notification Log repeating group
- Header row: **Author · Status · Triggered · Completed · Message**.
- `status` rendered as a small colored pill: success → `state/green`, failed → `state/red`,
  pending/processing → `state/yellow`. (A `BadgeChip` variant, or inline conditionals — cosmetic.)
- `email_body` stays behind the existing "view" button/popup.

---

## 4. `BadgeChip` reusable element

Make this the single styled component every badge/pill uses, so colors are consistent.
- Container: auto-width, height 26, radius 13 (pill), padding-x 10, center text 12px/600.
- Bind to the passed option (`status_badge` or `payout_status`) via the reusable's existing
  data/content. Conditionals:
  - `green` → bg `state/green`, text white, label **Paid**
  - `yellow` → bg `state/yellow`, text `ink/900`, label **Pending**
  - `red` → bg `state/red`, text white, label **Overdue**
  - `na` → bg `state/na`, text white, label **In Production**
- Keep whatever property/parameter the reusable already exposes; only restyle.

---

## 5. Acceptance checklist (how "done" is judged)

- [ ] All three pages use `surface/page` background (no stark white).
- [ ] `login`: centered card, logo/wordmark, **labeled** Email + Password fields, full-width primary
      button; no element overlaps; button no longer in the corner.
- [ ] Root URL (`/`) no longer shows a blank screen (redirects to login or shows a panel).
- [ ] `author_portal`: header bar, 3–4 totals stat cards, book list rendered as cards with styled
      `BadgeChip`s; figures still hidden for In-Production books.
- [ ] `admin_portal`: header, styled filter bar, authors table with header row + status pills,
      styled detail popup, styled notification log with colored status pills.
- [ ] `BadgeChip` colors match the token table on both portals.
- [ ] **Zero** workflow / data source / privacy-rule / API changes (except the single `index`
      redirect in §1.3). Issue Checker still shows **0 errors**.
- [ ] Re-run the DEMO-SCRIPT happy path: trigger Priya's summary → NotificationLog still flips to
      `success`. (Proves styling didn't break bindings.)

---

## 6. Order of execution (fastest path)

1. Define Styles/tokens (§0) — colors + two text styles + input style + button style.
2. `BadgeChip` (§4) — do this early; portals depend on it.
3. `login` (§1) — biggest visible win, smallest surface.
4. `author_portal` (§2).
5. `admin_portal` (§3).
6. Acceptance pass (§5) + one happy-path trigger to confirm nothing broke.
