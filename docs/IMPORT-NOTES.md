# CSV Import-Readiness Notes (Bubble.io)

> **Source files:** [authors.csv](file:///C:/Users/user/Desktop/bookleaf-royalty-build/data/transformed/authors.csv) (10 rows), [books.csv](file:///C:/Users/user/Desktop/bookleaf-royalty-build/data/transformed/books.csv) (18 rows), [payouts.csv](file:///C:/Users/user/Desktop/bookleaf-royalty-build/data/transformed/payouts.csv) (12 rows)  
> **Schema reference:** [LLD.md §1](file:///C:/Users/user/Desktop/bookleaf-royalty-build/docs/LLD.md#L7-L68)

---

## 1. Column → Bubble Field Mapping

### 1.1 `authors.csv` → `Author` (10 rows)

| CSV Column | Target Bubble Type & Field | Bubble Field Type | Key Role | Notes |
|---|---|---|---|---|
| `author_key` | `Author.author_key` | `text` | **Stable key** | Values: `auth_AUTH001` … `auth_AUTH010`. Add this field to `Author` for post-import relinking. |
| `name` | `Author.name` | `text` | — | Full name (e.g., `Priya Sharma`). |
| `city` | `Author.city` | `text` | — | Used for Admin city filter. |
| `email` | `Author.email` | `text` | — | Author contact email. |
| `phone` | `Author.phone` *(optional)* | `text` | — | Present in CSV (`+91-...`); add as `text` or skip during import if unused. |
| `joined_date` | `Author.joined_date` *(optional)* | `date` | — | Present in CSV (`YYYY-MM-DD`); add as `date` or skip during import if unused. |

*Post-import / Trigger-computed cache fields on `Author` (do not import from CSV):* `Books` (list of `Book`), `total_earned` (`number`), `total_paid` (`number`), `total_pending` (`number`), `payout_status` (`PayoutStatus` option set).

---

### 1.2 `books.csv` → `Book` (18 rows)

| CSV Column | Target Bubble Type & Field | Bubble Field Type | Key Role | Notes |
|---|---|---|---|---|
| `book_key` | `Book.book_key` | `text` | **Stable key** | Values: `book_BK001` … `book_BK018`. Add this field to `Book` for payout relinking. |
| `author_key` | `Book.import_author_key` | `text` | **Foreign key** | Temporary/helper text field holding `auth_AUTH001` … `auth_AUTH010` used to link `Book.Author` after import. |
| `title` | `Book.title` | `text` | — | Book title. |
| `isbn` | `Book.isbn` | `text` | — | Format `978-93-5XXXX-XX-X`. |
| `genre` | `Book.genre` | `text` | — | Genre label (e.g., `Literary Fiction`). |
| `status` | `Book.status` | `BookStatus` (option set) or `text` | — | See §3 for the 3 distinct values. |
| `publication_date` | `Book.publication_date` | `date` | — | ISO `YYYY-MM-DD`; **empty** for in-production books. |
| `mrp` | `Book.mrp` | `number` | — | `0` for in-production books. |
| `author_royalty_per_copy` | `Book.author_royalty_per_copy` | `number` | — | `0` for in-production books. |
| `print_partner` | `Book.print_partner` | `PrintPartner` (option set) or `text` | — | **Empty** for in-production books; see §3 for values. |
| `available_on` | `Book.available_on` | `list of Platform` (or `list of text`) | — | **Semicolon + space (`; `) separated**; **empty** for in-production books. See §2. |
| `copies_sold` | `Book.copies_sold` | `number` | — | Authoritative sales count (`0` for in-production). |
| `royalty_earned` | `Book.royalty_earned` | `number` | — | Authoritative earned amount (`0` for in-production). |
| `royalty_paid` | `Book.royalty_paid` | `number` | — | Authoritative paid amount (`0` if never paid or in-production). |
| `royalty_pending` | `Book.royalty_pending` | `number` | — | Authoritative pending amount (`earned - paid`). |
| `last_payout_date` | `Book.last_payout_date` | `date` | — | ISO `YYYY-MM-DD`; **empty** for never-paid and in-production books. |

*Post-import / Trigger-computed fields on `Book` (do not import from CSV):* `Author` (`Author` reference, linked via §4), `status_badge` (`StatusBadge` option set).

---

### 1.3 `payouts.csv` → `Payout` (12 rows)

| CSV Column | Target Bubble Type & Field | Bubble Field Type | Key Role | Notes |
|---|---|---|---|---|
| `payout_key` | `Payout.payout_key` | `text` | **Stable key** | Values like `pay_BK001_cumulative`. |
| `book_key` | `Payout.import_book_key` | `text` | **Foreign key** | Helper text field holding `book_BK001` … `book_BK017` used to link `Payout.Book`. |
| `author_key` | `Payout.import_author_key` | `text` | **Foreign key** | Helper text field holding `auth_AUTH001` … `auth_AUTH010` used to link `Payout.Author`. |
| `amount` | `Payout.amount` | `number` | — | Cumulative `royalty_paid` for that book. |
| `payout_date` | `Payout.payout_date` | `date` | — | ISO `YYYY-MM-DD`. |

*Post-import reference fields on `Payout` (linked via §4):* `Book` (`Book`), `Author` (`Author`).

---

## 2. Formatting Gotchas Observed in the CSVs

1. **`available_on` list separator is `; ` (semicolon + space):**
   - Example: `Amazon India; Flipkart; BookLeaf Store`
   - Bubble's CSV uploader expects a single delimiter for list fields (or you can import `available_on` into a temporary `available_on_raw` (`text`) field and split it in a one-time backend workflow using `:split by (; )` trimmed into `list of Platform` / `list of text`).
   - If using Bubble's CSV importer directly into a list field, set the list delimiter to `;` and ensure whitespace is trimmed, or use the `available_on_raw` split pattern to avoid leading spaces (`" Flipkart"`).
2. **ISO Dates (`YYYY-MM-DD`):**
   - All date columns (`authors.joined_date`, `books.publication_date`, `books.last_payout_date`, `payouts.payout_date`) use `YYYY-MM-DD`. Bubble's CSV importer parses ISO `YYYY-MM-DD` cleanly when mapped to `date`.
3. **In-Production Books (`book_BK013` and `book_BK015`):**
   - `book_BK013` (*Midnight in Mysore*, Sneha Kulkarni) and `book_BK015` (*Raising Roots*, Kavita Deshmukh) have:
     - **Empty** cells for `publication_date`, `print_partner`, `available_on`, and `last_payout_date`.
     - **`0`** (not empty) for `mrp`, `author_royalty_per_copy`, `copies_sold`, `royalty_earned`, `royalty_paid`, and `royalty_pending`.
   - Ensure your UI hides/omits `0` MRP/royalty figures when `status` contains `Production` (per `ROYALTY-MATH-SPEC.md`).
4. **Never-Paid Published Books (`book_BK005`, `book_BK010`, `book_BK016`, `book_BK018`):**
   - `last_payout_date` is **empty**, and `royalty_paid` is `0`. These 4 books have no rows in `payouts.csv` (12 payout rows + 4 never-paid published + 2 in-production = 18 books).

---

## 3. Distinct Values for Bubble Option Sets

Create these option sets in **Data → Option sets** before importing `books.csv` so the importer can match display names exactly:

### `BookStatus` (from `books.csv` `status`)
- `Published & Live`
- `In Production - Cover Design`
- `In Production - Typesetting`

### `PrintPartner` (from `books.csv` `print_partner`)
- `In-House`
- `Repro India`
- `Epitome Books`

### `Platform` (from `books.csv` `available_on`, split on `; `)
- `Amazon India`
- `Flipkart`
- `BookLeaf Store`
- `Amazon US`
- `Amazon UK`

*(Plus the workflow/UI option sets from `LLD.md §1`: `Role` (`author`, `admin`), `PayoutStatus` (`fully_paid`, `pending`, `overdue`), `StatusBadge` (`green`, `yellow`, `red`, `na`), `LogStatus` (`pending`, `processing`, `success`, `failed`).)*

---

## 4. Import Order & Post-Import Relink Recipe

### Step 1: Import in strict dependency order
1. Import `authors.csv` → `Author` (verify **10** records created).
2. Import `books.csv` → `Book` (verify **18** records created).
3. Import `payouts.csv` → `Payout` (verify **12** records created).

### Step 2: Rewire relationships (Backend API Workflow or one-time admin button)
Run a one-time backend workflow (or **Data → App Data → Bulk** / scheduled API workflow on a list):

1. **Link `Book.Author` (run on all 18 `Book`s):**
   - Action: `Make changes to Book`
   - `Author = Search for Authors (constraint: author_key = This Book's import_author_key):first item`
2. **Optional convenience link `Author.Books` (run on all 10 `Author`s):**
   - Action: `Make changes to Author`
   - `Books set list Search for Books (constraint: Author = This Author)`
3. **Link `Payout.Book` and `Payout.Author` (run on all 12 `Payout`s):**
   - Action: `Make changes to Payout`
   - `Book = Search for Books (constraint: book_key = This Payout's import_book_key):first item`
   - `Author = Search for Authors (constraint: author_key = This Payout's import_author_key):first item`
4. **Compute initial caches:**
   - Run `recompute_book_and_author_caches` (per `LLD.md §3.5` / `ROYALTY-MATH-SPEC.md`) across all `Book`s and `Author`s so `Book.status_badge`, `Author.total_earned`, `Author.total_paid`, `Author.total_pending`, and `Author.payout_status` are populated immediately.

### Step 3: Spot-Check
- Open **Data → App Data → All Books** and inspect `Midnight in Mysore` (`book_BK013`): `Author` should be `Sneha Kulkarni`, `status_badge` should be `na`.
- Inspect `Whispers of the Ganges` (`book_BK001`): `Author` should be `Priya Sharma`, `status_badge` should be `red`.
- Inspect `Payout` for `pay_BK001_cumulative`: `Book` = `Whispers of the Ganges`, `Author` = `Priya Sharma`, `amount` = `8400`.
