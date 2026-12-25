# Bubble.io Click-by-Click Build Runbook

> **Order of operations:** Option Sets → Data Types → Config Row → CSV Import & Relink → Privacy Rules → Author Portal → Admin Portal → Backend Workflows → Test Logins.  
> **References:** [LLD.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/LLD.md), [IMPORT-NOTES.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/IMPORT-NOTES.md), [ROYALTY-MATH-SPEC.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/ROYALTY-MATH-SPEC.md).

---

## 1. Option Sets
**Bubble UI:** **Data tab → Option sets**

Create each option set and add the exact options (Display):

1. **`Role`**
   - `author`
   - `admin`
2. **`BookStatus`**
   - `Published & Live`
   - `In Production - Cover Design`
   - `In Production - Typesetting`
3. **`PrintPartner`**
   - `In-House`
   - `Repro India`
   - `Epitome Books`
4. **`Platform`**
   - `Amazon India`
   - `Flipkart`
   - `BookLeaf Store`
   - `Amazon US`
   - `Amazon UK`
5. **`PayoutStatus`**
   - `fully_paid`
   - `pending`
   - `overdue`
6. **`StatusBadge`**
   - `green`
   - `yellow`
   - `red`
   - `na`
7. **`LogStatus`**
   - `pending`
   - `processing`
   - `success`
   - `failed`

---

## 2. Data Types & Fields
**Bubble UI:** **Data tab → Data types**

### 2.1 `User` (built-in)
Add these fields to `User`:
- `role` — type: `Role` (option set)
- `Author` — type: `Author` (data type)

### 2.2 `Author`
Create data type `Author` with fields:
- `author_key` — `text` *(stable key for CSV import/relink)*
- `name` — `text`
- `city` — `text`
- `email` — `text`
- `phone` — `text` *(optional, from CSV)*
- `joined_date` — `date` *(optional, from CSV)*
- `Books` — `List of Books` *(optional convenience link)*
- `total_earned` — `number` *(**cache**)*
- `total_paid` — `number` *(**cache**)*
- `total_pending` — `number` *(**cache**)*
- `payout_status` — `PayoutStatus` *(**cache**)*

### 2.3 `Book`
Create data type `Book` with fields:
- `book_key` — `text` *(stable key)*
- `import_author_key` — `text` *(foreign key helper for relinking)*
- `Author` — `Author` *(**canonical link**)*
- `title` — `text`
- `isbn` — `text`
- `genre` — `text`
- `status` — `BookStatus` (option set)
- `publication_date` — `date`
- `mrp` — `number`
- `author_royalty_per_copy` — `number`
- `print_partner` — `PrintPartner` (option set)
- `available_on` — `List of Platforms` (or `List of texts`) *(see `IMPORT-NOTES.md §2` for `; ` split)*
- `available_on_raw` — `text` *(optional helper if splitting `; ` post-import)*
- `copies_sold` — `number`
- `royalty_earned` — `number`
- `royalty_paid` — `number`
- `royalty_pending` — `number`
- `last_payout_date` — `date`
- `status_badge` — `StatusBadge` *(**cache**)*

### 2.4 `Payout` *(UI projection only — never summed for math)*
Create data type `Payout` with fields:
- `payout_key` — `text` *(stable key)*
- `import_book_key` — `text` *(foreign key helper)*
- `import_author_key` — `text` *(foreign key helper)*
- `Book` — `Book`
- `Author` — `Author`
- `amount` — `number`
- `payout_date` — `date`

### 2.5 `NotificationLog`
Create data type `NotificationLog` with fields:
- `Author` — `Author`
- `idempotencyKey` — `text`
- `status` — `LogStatus` (option set)
- `triggered_by` — `User`
- `triggered_at` — `date`
- `completed_at` — `date`
- `email_body` — `text`
- `error_message` — `text`

### 2.6 `Config`
Create data type `Config` with fields:
- `overdue_days` — `number`
- `payout_cycle` — `text`
- `settlement_window_days` — `number`
- `min_payout_threshold` — `number`
- `webhook_url` — `text`

---

## 3. Config Row
**Bubble UI:** **Data tab → App data → Config → New entry**

Create **one** `Config` record:
- `overdue_days`: `90`
- `payout_cycle`: `quarterly`
- `settlement_window_days`: `45`
- `min_payout_threshold`: `1000`
- `webhook_url`: *(leave blank until WO-N5/WO-N7)*

---

## 4. Import Data & Relink Relationships
**Bubble UI:** **Data tab → App data → Upload** (and **Bulk** or a one-time Backend Workflow)

Follow [IMPORT-NOTES.md](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/IMPORT-NOTES.md):
1. Upload `data/transformed/authors.csv` → `Author` (verify 10 rows).
2. Upload `data/transformed/books.csv` → `Book` (verify 18 rows; map `available_on` using `;` delimiter or into `available_on_raw` and split by `; `).
3. Upload `data/transformed/payouts.csv` → `Payout` (verify 12 rows).
4. Run a one-time bulk/backend workflow to relink:
   - On each `Book`: set `Author = Search for Authors (author_key = This Book's import_author_key):first item`.
   - On each `Payout`: set `Book = Search for Books (book_key = This Payout's import_book_key):first item`, `Author = Search for Authors (author_key = This Payout's import_author_key):first item`.
   - Compute initial `Book.status_badge` and `Author` caches (`total_earned`, `total_paid`, `total_pending`, `payout_status`).
5. **Spot-check:** In **App data → All Books**, open *Whispers of the Ganges* (`book_BK001`) → confirm `Author` = `Priya Sharma` and `status_badge` = `red`. Open *Midnight in Mysore* (`book_BK013`) → confirm `Author` = `Sneha Kulkarni` and `status_badge` = `na`.

---

## 5. Privacy Rules
**Bubble UI:** **Data tab → Privacy**

Enable **Data API** in **Settings → API** (check `Author`, `Book`, `Payout`, `NotificationLog` as needed; keep `Config` unchecked or admin-only).

For each data type, uncheck all permissions on **"Everyone else (default permissions)"** (default-deny), then add two rules:

1. **`Author`**
   - Rule `Author sees own`: `When Current User's role is author and This Author is Current User's Author` → check **View all fields**, **Find this in searches**.
   - Rule `Admin sees all`: `When Current User's role is admin` → check **View all fields**, **Find this in searches**.
2. **`Book`**
   - Rule `Author sees own`: `When Current User's role is author and This Book's Author is Current User's Author` → check **View all fields**, **Find this in searches**.
   - Rule `Admin sees all`: `When Current User's role is admin` → check **View all fields**, **Find this in searches**.
3. **`Payout`**
   - Rule `Author sees own`: `When Current User's role is author and This Payout's Author is Current User's Author` → check **View all fields**, **Find this in searches**.
   - Rule `Admin sees all`: `When Current User's role is admin` → check **View all fields**, **Find this in searches**.
4. **`NotificationLog`**
   - Rule `Admin sees all`: `When Current User's role is admin` → check **View all fields**, **Find this in searches**. *(Authors get no access.)*
5. **`Config`**
   - Rule `Admin sees all`: `When Current User's role is admin` → check **View all fields**, **Find this in searches**. *(Authors get no access.)*

> **Verification:** Test later in WO-N4 by logging in as two different authors and querying the Data API.

---

## 6. Author Portal Page (`author_portal`)
**Bubble UI:** **Design tab → Add a new page (`author_portal`)**

1. **Page guard (Workflow tab → Page is loaded):**
   - `When Page is loaded` → `Only when Current User is logged out or Current User's role is not author` → Go to `login` (or `admin_portal` if admin).
2. **Consolidated Totals Header** (bound to `Current User's Author`):
   - Author Name (`Current User's Author's name`)
   - Total Earned (`Current User's Author's total_earned`, formatted `₹#,##0`)
   - Total Paid (`Current User's Author's total_paid`)
   - Total Pending (`Current User's Author's total_pending`)
   - Overall Status pill (`Current User's Author's payout_status's Display`)
3. **My Books Repeating Group:**
   - Data source: `Search for Books` with constraint `Author = Current User's Author`.
   - Each cell displays:
     - **Metadata:** `title`, `isbn`, `genre`, `status's Display`, `publication_date` (hide if empty), `mrp` (hide if `status` contains `Production`), `available_on` (hide if empty).
     - **Royalty Overview** (hide group when `Current cell's Book's status's Display contains "Production"`): `copies_sold`, `royalty_earned`, `royalty_paid`, `royalty_pending`, `last_payout_date` (fallback `"none"`).
     - **Status Badge element** bound to `Current cell's Book's status_badge`:
       - Conditional formatting:
         - `status_badge is green` → Green background, text `"Paid"`
         - `status_badge is yellow` → Yellow background, text `"Pending"`
         - `status_badge is red` → Red background, text `"Overdue"`
         - `status_badge is na` → Gray background, text `"In Production"`

---

## 7. Admin Portal Page (`admin_portal`)
**Bubble UI:** **Design tab → Add a new page (`admin_portal`)**

1. **Page guard (Workflow tab → Page is loaded):**
   - `When Page is loaded` → `Only when Current User is logged out or Current User's role is not admin` → Go to `login` (or `author_portal`).
2. **Filters & Search Bar:**
   - `Input Search` (text: search by author name)
   - `Dropdown City` (choices: `Search for Authors:each item's city:unique elements`)
   - `Dropdown PayoutStatus` (choices: all `PayoutStatus` options)
3. **All-Authors Repeating Group:**
   - Data source: `Search for Authors` with constraints (`Ignore empty constraints` checked):
     - `name contains Input Search's value`
     - `city = Dropdown City's value`
     - `payout_status = Dropdown PayoutStatus's value`
   - Columns: `name`, `city`, `total_earned`, `total_paid`, `total_pending`, `payout_status's Display`, and a **View / Send** button.
4. **Bulk Trigger Button ("Send to All Eligible Authors"):**
   - `When Button Bulk Send is clicked`:
     - `Do: Schedule API Workflow on a list` → Type: `Author`, List: `Search for Authors (total_pending > 0)`, API Workflow: `trigger_one`, Interval (seconds): `3`, `author = This Author`.
5. **Author Detail Group / Popup** (shown when clicking an author row):
   - Reuse the Author Portal's Book repeating group & totals layout, bound to `Parent group's Author` instead of `Current User's Author`.
   - **"Generate & Send Royalty Summary" button:**
     - Conditional: disable / show `"Sending…"` when `Search for NotificationLogs (Author = Parent group's Author, status is pending or status is processing):count > 0`.
     - Workflow (`When Button Generate & Send is clicked`):
       - `Only when`: `Search for NotificationLogs (Author = Parent group's Author, status is in {pending, processing}):count is 0`
       - Step 1: `Create a new NotificationLog`: `Author = Parent group's Author`, `status = pending`, `idempotencyKey = Parent group's Author's unique id & "-" & Current date/time:rounded down to hour`, `triggered_by = Current User`, `triggered_at = Current date/time`.
       - Step 2: `API Connector - Trigger n8n`: `authorId = Parent group's Author's unique id`, `logId = Result of step 1's unique id`, `nonce = Calculate RandomString`.
       - Step 3 (error handling): Add `An unhandled error occurs` / API error check → `Make changes to NotificationLog (Result of step 1)`: `status = failed`, `error_message = "Webhook call failed or timed out"`, and show error alert.
6. **Notification Log Repeating Group:**
   - Data source: `Search for NotificationLogs` (sorted by `triggered_at` descending).
   - Columns: `Author's name`, `status's Display`, `triggered_at`, `completed_at`, `error_message`, and a button/popup to view `email_body`.

---

## 8. Backend Workflows
**Bubble UI:** **Settings → API** (check **"Enable Workflow API and backend workflows"**) → **Backend workflows** (page dropdown)

### 8.1 `trigger_one` (API Workflow)
- **When:** API Workflow `trigger_one` is called (parameter: `author` of type `Author`).
- **Only when:** `Search for NotificationLogs (Author = author, status is in {pending, processing}):count is 0`
- **Do:**
  1. `Create a new NotificationLog`: `Author = author`, `status = pending`, `idempotencyKey = author's unique id & "-" & Current date/time:rounded down to hour`, `triggered_by = Current User`, `triggered_at = Current date/time`.
  2. `API Connector - Trigger n8n`: `authorId = author's unique id`, `logId = Result of step 1's unique id`, `nonce = Calculate RandomString`.

### 8.2 `n8n_callback` (Public API Workflow, secret-checked)
- **When:** API Workflow `n8n_callback` is called.
  - Check **"Expose as a public API workflow"** and **"This workflow can be run without authentication"** (auth is enforced via `X-Secret` header or `secret` param).
  - Parameters: `logId` (`text`), `status` (`text`), `emailBody` (`text`), `errorMessage` (`text`), `completedAt` (`date` or `text`).
  - Header check: `Get data from page URL / Request header "X-Secret"` (or pass `secret` parameter) equals your `WEBHOOK_SECRET`.
- **Only when:** `Request header X-Secret is <YOUR_WEBHOOK_SECRET>` (else terminate / return 403).
- **Do:**
  1. `Make changes to a thing`: `Search for NotificationLogs (unique id = logId):first item`
     - `status = Get option LogStatus (matching status text: success / failed)`
     - `email_body = emailBody`
     - `error_message = errorMessage`
     - `completed_at = Current date/time` (or parsed `completedAt`)

### 8.3 `recompute_on_payout` (Database Trigger Event)
- **When:** Database trigger `When Payout now` (`Payout before change is empty or Payout after change is not empty`).
- **Do:**
  1. `Make changes to Book (Payout's Book)`: recompute `royalty_pending = royalty_earned - royalty_paid` (min 0), `last_payout_date`, and `status_badge` (`na` if in production; `green` if `royalty_pending = 0`; `red` if `(Current date/time - (last_payout_date or publication_date)):days > Search for Configs:first item's overdue_days`; else `yellow`).
  2. `Make changes to Author (Payout's Author)`: recompute `total_earned`, `total_paid`, `total_pending` by summing `Search for Books (Author = Payout's Author)`, and set `payout_status` (`overdue` if any book has `status_badge = red`, `pending` if `total_pending > 0`, else `fully_paid`).

### 8.4 `nightly_overdue_sweep` (Recurring Event / Scheduled API Workflow)
- **When:** Recurring workflow `nightly_overdue_sweep` scheduled daily at `02:00`.
- **Do:**
  1. `Schedule API Workflow on a list` across all `Book`s where `status_badge is yellow`: re-evaluate `status_badge` using `Current date/time` vs `Config.overdue_days` (flips `yellow` → `red` when `> 90` days).
  2. `Schedule API Workflow on a list` across all `Author`s: recompute `payout_status` from their `Book`s' `status_badge`s.

---

## 9. Test Logins
**Bubble UI:** **Data tab → App data → All Users → New entry** (or sign up via a temporary signup form)

Create at least:
1. **Author A:** `email = priya.sharma@email.com` (or test email), `role = author`, `Author = Priya Sharma (auth_AUTH001)`.
2. **Author B:** `email = farhan.sheikh@email.com` (or test email), `role = author`, `Author = Farhan Sheikh (auth_AUTH008)`. *(Needed for WO-N4 privacy isolation test.)*
3. **Admin:** `email = admin@bookleaf-test.local`, `role = admin`, `Author = (empty)`.

---

## 10. Admin CRUD — Managing Authors, Books & Payouts
**Bubble UI:** **Design tab → `admin_portal`** (add an **"Admin Actions"** tab or modal popups) + **Reusable elements**

> Bubble is the source of truth after initial CSV seeding. All day-2 changes must go through these forms/workflows so cached aggregates and `status_badge`s stay consistent without manual recomputation. Prefer an `archived` (`yes/no`, default `no`) flag over hard-deleting records.

### 10.1 Reusable Input Components
- Create reusable element **`AuthorForm`** (inputs: `name`, `email`, `city`, `phone`) and **`BookForm`** (inputs: `Author` dropdown, `title`, `isbn`, `genre`, `status` (`BookStatus`), `mrp`, `author_royalty_per_copy`, `print_partner` (`PrintPartner`), `available_on` (`Platform` multi-select), `publication_date`).
- Both **Create** and **Edit** popups reuse these components (pass `Current Thing` when editing; leave empty when creating).
- Add an `archived` (`yes/no`, default `no`) field on `Author` and `Book`; filter Repeating Groups with `archived is "no"`.

### 10.2 New Author Workflow
- **When:** `Button Save Author` is clicked (in Create mode).
- **Only when:** `Search for Authors (email = Input Email's value):count is 0` *(unique email guard — otherwise show alert `"An author with this email already exists"`).*
- **Do:**
  1. `Create a new Author`: `name`, `email`, `city`, `phone`, `author_key = "auth_" & Calculate RandomString`, `total_earned = 0`, `total_paid = 0`, `total_pending = 0`, `payout_status = fully_paid`, `archived = no`.
  2. *(Optional login invite)* `Assign a temp password / Create an account for someone else`: `email = Input Email's value`, `role = author`, `Author = Result of step 1`, then send password-reset/welcome email.
  3. Hide popup & reset inputs.
- **Verification:** Create a test author → confirm they appear in the `admin_portal` author list with `₹0` totals and `fully_paid`.

### 10.3 New Book Workflow
- **When:** `Button Save Book` is clicked (in Create mode).
- **Only when:** `Dropdown Author's value is not empty` and `Input Title's value is not empty`.
- **Do:**
  1. `Create a new Book`:
     - `Author = Dropdown Author's value`
     - `book_key = "book_" & Calculate RandomString`
     - `title`, `isbn`, `genre`, `status = Dropdown Status's value`, `print_partner`, `available_on`, `archived = no`
     - **Conditional figures** (when `Dropdown Status's value's Display does not contain "Production"`): set `publication_date`, `mrp`, `author_royalty_per_copy`, `copies_sold = 0`, `royalty_earned = 0`, `royalty_paid = 0`, `royalty_pending = 0`, `status_badge = green`.
     - **When In Production:** leave `publication_date`, `mrp`, `author_royalty_per_copy` empty, set `copies_sold = 0`, `royalty_earned = 0`, `royalty_paid = 0`, `royalty_pending = 0`, `status_badge = na`.
  2. Hide popup & reset inputs.
- **Verification:** Add an `In Production - Cover Design` book to an existing author → confirm it appears on their `author_portal` with the **In Production (`na`)** badge and no numeric figures.

### 10.4 Record Payout Workflow *(fires `recompute_on_payout`)*
- **When:** `Button Record Payout` is clicked (inside a Book's action menu or Author Detail row).
- **Only when:** `Input Amount's value > 0` AND `Input Amount's value <= Parent group's Book's royalty_pending` *(guards against negative or over-payment; show warning toast `"Amount exceeds pending royalties"` if `> royalty_pending`).*
- **Do:**
  1. `Make changes to Book (Parent group's Book)`:
     - `royalty_paid = This Book's royalty_paid + Input Amount's value`
     - `last_payout_date = Input Payout Date's value` *(default `Current date/time`)*
  2. `Create a new Payout`:
     - `payout_key = "pay_" & Parent group's Book's book_key & "_" & Current date/time:extract UNIX`
     - `Book = Parent group's Book`
     - `Author = Parent group's Book's Author`
     - `amount = Input Amount's value`
     - `payout_date = Input Payout Date's value`
     *(This triggers the `recompute_on_payout` DB trigger in §8.3, which automatically updates `Book.royalty_pending`, `Book.status_badge`, `Author.total_paid`, `Author.total_pending`, and `Author.payout_status`.)*
  3. Hide popup & reset inputs.
- **Verification:** Record a `₹500` payout on an overdue book (or pay its full pending balance) → confirm the author's `total_pending`, `royalty_pending`, and `status_badge` update on `author_portal` automatically without any manual refresh.
