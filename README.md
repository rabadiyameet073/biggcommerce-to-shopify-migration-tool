# BigCommerce → Shopify Migration Tool

A tool that runs on your own computer and copies a store's data from **BigCommerce** to **Shopify**:
brands, categories, products, customers and orders. You can move everything or only the records you pick.
You connect two stores, choose what to move, press start, and watch it happen. No coding, no CSV files,
no copy-pasting.

## Demo Video

[![Watch the BigCommerce → Shopify Migration Tool video (1:20)](./docs/bigcommerce-video-thumbnail.jpg)](./Bigcommerce.mp4)

*Click the preview above to open [`Bigcommerce.mp4`](./Bigcommerce.mp4) (1:20, 1080p, 60 fps).*

---

## 1. Vision

Moving a store from BigCommerce to Shopify should be something a store owner can do in an afternoon,
without paying an agency and without a developer. You point the tool at two stores, choose what to bring
over, and get a clear report of what arrived, what was skipped and what needs attention.

## 2. The problem it solves

Without a tool, moving a store means one of these:

- **Export and import CSV files by hand.** The formats don't match. Variants, images, collections and
  customer addresses break. Orders can't be imported through the Shopify admin at all.
- **Paid migration apps or agencies.** These are expensive, charged per record, and you can't see what is
  happening.
- **Writing scripts against two different APIs.** This needs a developer and has to handle rate limits,
  pagination, retries and duplicates.

The data also **depends on itself**, which breaks naive tools:

| Record    | Depends on            | Why it matters |
|-----------|-----------------------|----------------|
| Product   | Brand, Category       | The product's *Vendor* comes from its brand, and it must be placed in the collections made from its categories. |
| Order     | Customer, Products    | An order has to be attached to the right Shopify customer, or it ends up orphaned. |
| Customer  | (email is unique)     | Shopify allows one customer per email, so a customer who already exists must be reused, not duplicated. |

This tool handles those dependencies for you (see [How a migration works](#5-how-a-migration-works)).

## 3. What it does

- **Projects.** Each project is one move from one BigCommerce store to one Shopify store. You can keep
  several projects side by side.
- **Store connections** with a "Test connection" button, so you know your keys work before anything moves.
- **Live counts** of what is in the BigCommerce store.
- **Data browser.** Look through products, categories, brands, customers and orders, tick the ones you
  want, and migrate only those.
- **Scope selection.** Choose which kinds of data to move: brands, categories, products, customers, orders.
- **Field mapping rules.** Decide where extra product fields go in Shopify: a standard field, a tag, a
  metafield, or excluded.
- **Live progress** with per-type counters, a log of every record, and a Cancel button.
- **Results page** with errors, warnings and skipped counts. You can also export the products as CSV.
- **Safe re-runs.** The tool remembers every record it created in Shopify. Running again skips those and
  only retries what failed, so you never get duplicates.

### What gets moved, and how

| BigCommerce | Shopify | Notes |
|---|---|---|
| Brands | Product **Vendor** | Shopify has no brand object; the brand name becomes the vendor. |
| Categories | **Custom collections** | Products are added to the collections for their categories. |
| Products | **Products** | Title, description, price, compare-at price, SKU, barcode, weight, options and variants (up to 3 options, Shopify's limit), and images (Shopify downloads them from BigCommerce). |
| Customers | **Customers** | Name, email, phone, addresses. **Passwords cannot be moved** (no platform allows it), so customers set a new one with Shopify's account invite or password reset. No email is sent during migration. |
| Orders | **Orders** | Line items, totals, tax, billing address, paid or refunded status, original order date. Each order is attached to its customer and tagged `bc-migration`. **No receipts are emailed, no payment is taken, and inventory is not changed.** |

Not moved: inventory levels, gift cards, store credit, discounts, pages, blogs, navigation, redirects and
themes. These appear in the scope list for planning, but the tool does not copy them yet.

## 4. Setup guide (local computer)

> **This project runs locally only.** Ignore anything about deploying, hosting, Vercel, Postgres, MongoDB
> or Supabase. Everything runs on `http://localhost:8000` and data is kept in one file, `migration.db`,
> in this folder.

### 4.1 Install these once

1. **Python 3.10 or newer**: <https://www.python.org/downloads/>. On Windows, tick
   **"Add python.exe to PATH"** in the installer.
2. **Node.js (LTS)**: <https://nodejs.org/>. This is only used to build the web page.
3. **This project**: download the ZIP from GitHub and unzip it, or run
   `git clone https://github.com/rabadiyameet073/biggcommerce-to-shopify-migration-tool.git`.

### 4.2 Start the tool

**Windows (easiest):** double-click **`start_platform.bat`** in the project folder.

The first run takes a few minutes. It:
1. creates a Python environment in `.venv` and installs the packages from `requirements.txt`,
2. installs the web page packages (`frontend/node_modules`),
3. builds the web page,
4. starts the server and opens **http://localhost:8000** in your browser.

Keep the black window open while you use the tool. Close it to stop the tool.

**Manual start (any OS)**, from the project folder:

```bash
python -m venv .venv
# Windows:      .venv\Scripts\activate
# macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
npm install --prefix frontend
npm run build --prefix frontend
python -m uvicorn backend.main:app --port 8000
```

Then open <http://localhost:8000>.

A `.env` file is **not** needed. See `.env.example` only if you want to change the database location, the
Shopify API version, or turn on the optional "Connect with Shopify" login.

### 4.3 Get your BigCommerce API keys (read-only)

1. In BigCommerce admin go to **Settings → API → Store-level API accounts → Create API account**
   (type: *V2/V3 API token*).
2. Give it a name and set these scopes to **read-only**: *Products*, *Customers*, *Orders*,
   *Information & settings*. Write access is not needed: the tool never changes your BigCommerce store.
3. Save. Copy the **Client ID**, the **Access token**, and the **API path**. The store hash is the part
   after `/stores/` in the path (for example `abc123xyz`). Keep the downloaded file safe; the token is
   shown only once.

### 4.4 Get your Shopify credentials

Shopify no longer lets you create new "custom apps" inside the store admin. New apps are made in the
**Shopify Dev Dashboard**, which gives you a **Client ID** and **Client secret**. The tool accepts either
of these:

**A. Client ID + Client secret (new apps, the default in the tool)**
1. Open the Dev Dashboard (<https://dev.shopify.com>), signed in with the account that owns the store,
   and click **Create app**.
2. Under **Versions**, add these Admin API scopes, then release the version:
   `write_products`, `read_products`, `write_customers`, `read_customers`, `write_orders`, `read_orders`,
   `read_inventory`.
3. Click **Install app** and install it on your store.
4. On the app's **Settings** page, copy the **Client ID** and **Client secret**.
5. In the tool, choose **"Client ID and Client secret"** and paste both. The tool trades them for a
   short-lived access token and renews it automatically. This only works for an app that belongs to the
   same organization as the store.

**B. Admin API access token (older custom apps)**
If you already have a custom app from the store admin (*Settings → Apps and sales channels → Develop
apps*), choose **"Admin API access token"** and paste its token, which starts with `shpat_`. Don't paste
the API secret key (`shpss_...`) here; use option A for client secrets.

You also need your store address (`your-store.myshopify.com`).

**Tip:** do a first run into a Shopify **development or test store** before using your live store.

### 4.5 Do a migration

1. Open <http://localhost:8000> → **Create first project** (or **New project**) → enter a name.
2. **BigCommerce step:** paste the store hash, Client ID and access token, then **Test Connection**.
   It must show as connected.
3. **Shopify step:** paste the store address and your Client ID + secret (or `shpat_` token), then
   **Test Token**.
4. **Modules step:** choose what to move (brands, categories, products, customers, orders).
5. **Confirm**, then open the project:
   - **Start migration** moves everything you selected, **or**
   - open the **data browser**, tick specific products, customers or orders, and migrate only those.
6. Watch the progress page. When it finishes, the results page shows created, skipped and failed counts
   and the full log.
7. If something failed, the log says why (for example *"HTTP 422: title is invalid"*). Fix it and run the
   migration again. Records already in Shopify are skipped.

You can close the browser during a migration; it keeps running while the black server window is open.
If you close the server window mid-migration, that job is marked *interrupted* on the next start. Just
start the migration again and it continues where it left off, because completed records are skipped.

## 5. How a migration works

Stages always run in dependency order:

1. **Brands** are read and kept as vendor names.
2. **Categories** become custom collections.
3. **Products** are created with their vendor and placed in their collections.
4. **Customers** are created. If Shopify already has that email, the existing customer is linked instead.
5. **Orders** are created and attached to their customer.

Every record that reaches Shopify is saved in `migration.db` (project + Shopify store + BigCommerce ID →
Shopify ID). That record lets the tool:

- **skip duplicates** on every re-run;
- **resolve dependencies when you migrate a selection.** Migrating one product also creates the
  collection it belongs to if it isn't there yet. Migrating one order first creates (or finds) the customer
  who placed it.
- **start fresh against a different Shopify store.** The record is per Shopify store, so pointing the
  project at another store moves everything again.

Rate limits: both stores limit how fast you can call them. The tool paces itself and, when told to slow
down (HTTP 429) or when a server has a temporary error, waits and retries automatically. A large store
therefore takes a while, roughly 1–2 records per second.

## 6. Project structure

```
backend/
  main.py                    API: projects, connections, scope, mappings, preview, migrate, status, CSV
  database.py                SQLite connection (migration.db in the project root)
  models.py                  Tables: projects, connections, migration_jobs, logs, entity_mappings, mapping_rules
  services/
    bigcommerce_service.py   Reads BigCommerce (V3 catalog/customers, V2 orders), with retry on rate limits
    shopify_service.py       Writes to Shopify Admin REST API, with retry and readable errors
    migration_service.py     The migration job: dependency order, duplicate protection, cancel, logging
frontend/                    React (Vite) web app; built into frontend/dist and served by the backend
tests/                       End-to-end tests against fake stores (no real store is ever called)
start_platform.bat           One-click setup and start on Windows
```

## 7. Tests

```bash
python -m pytest tests -q
```

The tests drive the real API and migration engine against **fake** BigCommerce and Shopify stores, and the
real Shopify client against a mocked network (client ID/secret exchange, rate-limit retry, safe order fields). They
cover a full migration, re-running without duplicates, selected products bringing their collections,
selected orders bringing their customer, reusing an existing Shopify customer, failed records being
reported and retried, refusing to start without tested connections, a bad Shopify token, and an
interrupted job not blocking the project.

## 8. Good to know

- **Your keys stay on your computer.** They are stored in `migration.db` in this folder, which is never
  committed to Git (`.gitignore`). Anyone who can open that file can read them, so don't share it. When
  you're done, delete the project in the tool, or delete the API account in BigCommerce and the app in
  Shopify.
- The tool is meant for **one person on one computer**. It has no logins. Don't expose port 8000 to the
  internet.
- **Start over:** stop the tool and delete `migration.db`. A fresh empty one is created on the next start.
  This only clears the tool's memory, not anything already in Shopify.
- **Undo in Shopify:** migrated orders are tagged `bc-migration`. Products, collections and customers can
  be bulk-deleted from the Shopify admin if you need to redo a test.

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `python` or `npm` not found | Install Python/Node.js (4.1) and reopen the terminal. On Windows, re-run the Python installer and tick "Add to PATH". |
| Page says "the web app has not been built yet" | Run `start_platform.bat`, or `npm install --prefix frontend` then `npm run build --prefix frontend`. |
| Port 8000 already in use | Close the other program, or start with `--port 8001` and open `http://localhost:8001`. |
| BigCommerce test fails | Check the store hash (only the part after `/stores/`), Client ID and token, and that the API account has the read scopes. |
| Shopify "rejected the Client ID / Client secret" | Copy both again from the app's Settings page; make sure the app is installed on this store and belongs to the same organization. |
| Shopify "HTTP 401" | Wrong `shpat_` token, or you pasted the `shpss_` secret into the token option (use option A instead). |
| Shopify "HTTP 403" | The app is missing a scope from 4.4. Add it and reinstall the app, then use the new token. |
| "A migration is already in progress" | Wait for it, or press Cancel on the progress page. |
| Some records failed | Read the reason in the log, fix it, and run again. Only the failed ones are retried. |
