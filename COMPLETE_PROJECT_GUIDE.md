# 📖 Complete BigCommerce to Shopify Migration Platform Guide

Welcome to the comprehensive, single-source guide for the **BigCommerce to Shopify Migration Platform**. This document covers what the application does, its core capabilities, the technical stack, the system architecture, the database schema, step-by-step setup guides, field mapping logic, and developer tools.

---

## 🧭 Table of Contents
1. [🌟 Project Overview & Capabilities](#-project-overview--capabilities)
2. [💻 Tech Stack & Architecture](#-tech-stack--architecture)
3. [📂 Workspace & Code Directory Structure](#-workspace--code-directory-structure)
4. [🗄️ SQLite Database Schema Reference](#️-sqlite-database-schema-reference)
5. [⚡ Setup & Execution Guide](#-setup--execution-guide)
6. [🔌 Shopify App API Integration Setup](#-shopify-app-api-integration-setup)
7. [🗺️ Product Field Mapping Registry](#️-product-field-mapping-registry)
8. [🛠️ Developer Utilities](#️-developer-utilities)

---

## 🌟 Project Overview & Capabilities

This platform is a local, high-performance, full-stack migration engine designed to download catalogs, customers, and order history from a source **BigCommerce store** using its REST Management API, transform the data structures into Shopify-compatible objects, and upload them safely using the **Shopify Admin API**.

### 🚀 Key Features

* **Multi-Project Isolation:** Run migrations for different client stores within the same platform. Each project gets its own settings, API keys, rules, execution logs, and mapping states.
* **5-Step Execution Workflow:** The engine preserves database integrity and relationships by migrating entities in order:
  1. **Brands ➔ Vendors:** Resolves BigCommerce Brand IDs to Names and caches them.
  2. **Categories ➔ Custom Collections:** Re-creates the category hierarchy and saves Shopify Collection ID mappings.
  3. **Products & Variants ➔ Products:** Creates products, variant combinations, weights, prices, inventory, downloads remote images, and links them to Collections and Vendors.
  4. **Customers ➔ Customers:** Migrates names, contact info, and address lists.
  5. **Orders ➔ Historical Orders:** Pulls past orders and formats them as invoices matching customers, statuses, and line items.
* **Resumability & Idempotency:** The platform saves every successfully migrated item mapping in the database (`BigCommerce ID ➔ Shopify ID`). If the migration is stopped and restarted, it skips already migrated items, saving time and preventing duplicates.
* **Smart Rate Limiting:** Includes built-in throttling (`asyncio.sleep()`) to match Shopify's REST API rate limit limits, avoiding `429 Too Many Requests` API lockouts.
* **Field Mapping Registry:** Lets managers direct source fields to standard Shopify inputs, tags, metadata fields, or exclude them completely from the process.

---

## 💻 Tech Stack & Architecture

```
                  ┌─────────────────────────────────────┐
                  │      React Frontend (Vite/CSS)      │
                  │   - Connection Configuration Panel  │
                  │   - Dashboard Counts & Statistics   │
                  │   - Progress Bars & Real-time Logs  │
                  └──────────────────┬──────────────────┘
                                     │ (REST API & Polling)
                                     ▼
                  ┌─────────────────────────────────────┐
                  │      FastAPI Backend (Python)       │
                  │   - Settings and Credentials Engine │
                  │   - Background Thread Workers       │
                  └──────────────────┬──────────────────┘
                                     │
            ┌─────────────────────────┴─────────────────────────┐
            ▼                                                   ▼
 ┌──────────────────────┐                             ┌──────────────────────┐
 │  BigCommerce REST    │                             │    SQLite Database   │
 │  - Catalog API (v3)  │                             │  - Credentials Store │
 │  - Customers (v3)    │                             │  - Job progress      │
 │  - Orders API (v2)   │                             │  - Real-time Logs    │
 └──────────┬───────────┘                             └──────────────────────┘
            │ (Fetch Page-by-Page)
            ▼
 ┌───────────────────────────────────────────────────────────────────────────┐
 │                          Data Mapping & Transform Layer                   │
 │  - Brands ───► Vendors                                                    │
 │  - Categories ───► Custom Collections (Saves ID Mappings)                 │
 │  - Products + Variants + Images ───► Shopify Products (Linked to Colls)   │
 │  - Customers + Addresses ───► Shopify Customers                           │
 │  - Orders + Line Items + Statuses ───► Historical Shopify Orders          │
 └────────────────────────────────────┬──────────────────────────────────────┘
                                      │ (Controlled rate limiting ~0.5s - 0.8s)
                                      ▼
                          ┌──────────────────────┐
                          │   Shopify Admin API  │
                          │   - Rest Admin API   │
                          │   - /custom_colls    │
                          │   - /products        │
                          │   - /customers       │
                          │   - /orders          │
                          └──────────────────────┘
```

The application is built as a lightweight, decoupled local app:

### Backend
* **Python 3.11+**
* **FastAPI:** Handles the REST APIs, streams console logs, and handles background worker processes for long migrations.
* **SQLAlchemy & SQLite:** Stores migration records and credentials in a local `migration.db` database.
* **HTTPX:** Serves as the asynchronous HTTP engine for talking to BigCommerce and Shopify API endpoints.

### Frontend
* **Vite + React (JavaScript):** Provides a high-fidelity dashboard.
* **Vanilla CSS:** Beautiful, premium layout utilizing a custom styling engine in [frontend/src/App.css](file:///d:/biggcommerce/frontend/src/App.css) with glassmorphism, responsive grids, and dark modes.

---

## 📂 Workspace & Code Directory Structure

Understanding the layout of this repository:

* 📦 **Root Directory**
  * [start_platform.bat](file:///d:/biggcommerce/start_platform.bat) - 1-click startup script that builds the frontend assets and starts the FastAPI server.
  * [check_db.py](file:///d:/biggcommerce/check_db.py) - Quick utility script to read active projects and job statuses directly from SQLite.
  * [fix_db.py](file:///d:/biggcommerce/fix_db.py) - Utility script to reset/override project status values for testing.
  * [README.md](file:///d:/biggcommerce/README.md) - General overview of the repository.
  * [bigcommerce_to_shopify_migration_platform_spec.md](file:///d:/biggcommerce/bigcommerce_to_shopify_migration_platform_spec.md) - Large system requirement document.
  * [field_mapping_guide.md](file:///d:/biggcommerce/field_mapping_guide.md) - Detailed guide explaining product field mappings.
  * [shopify_setup_guide.md](file:///d:/biggcommerce/shopify_setup_guide.md) - Guide for creating Shopify Custom Apps and tokens.
* 📂 **[backend](file:///d:/biggcommerce/backend)** - FastAPI Python Backend
  * [backend/database.py](file:///d:/biggcommerce/backend/database.py) - SQLite connection config and database session creators.
  * [backend/models.py](file:///d:/biggcommerce/backend/models.py) - SQLAlchemy database model declarations and Pydantic schemas.
  * [backend/main.py](file:///d:/biggcommerce/backend/main.py) - Main FastAPI setup containing REST controllers, OAuth callbacks, database setup scripts, and endpoints.
  * 📂 **[backend/services](file:///d:/biggcommerce/backend/services)** - Business Logic Layer
    * [bigcommerce_service.py](file:///d:/biggcommerce/backend/services/bigcommerce_service.py) - Handles querying BigCommerce's Catalog, Customers, and Orders REST APIs.
    * [shopify_service.py](file:///d:/biggcommerce/backend/services/shopify_service.py) - Handles parsing inputs and sending creation commands to Shopify's Admin REST endpoints.
    * [migration_service.py](file:///d:/biggcommerce/backend/services/migration_service.py) - The orchestrator script coordinating background thread loops, progress updates, mapping lookups, and log streaming.
* 📂 **[frontend](file:///d:/biggcommerce/frontend)** - React Vite Frontend
  * [frontend/package.json](file:///d:/biggcommerce/frontend/package.json) - Node scripts and packages configuration.
  * 📂 **[frontend/src](file:///d:/biggcommerce/frontend/src)**
    * [frontend/src/main.jsx](file:///d:/biggcommerce/frontend/src/main.jsx) - Client mounting root script.
    * [frontend/src/App.jsx](file:///d:/biggcommerce/frontend/src/App.jsx) - Main Single Page Application representing the wizard.
    * [frontend/src/App.css](file:///d:/biggcommerce/frontend/src/App.css) - Global UI styles, dark theme, interactive animations, and color palettes.

---

## 🗄️ SQLite Database Schema Reference

The local engine relies on SQLite (`migration.db`) to track progress. These tables are defined in [backend/models.py](file:///d:/biggcommerce/backend/models.py):

### 1. `projects` Table
Manages the isolated workspaces for various client migrations.
* **Fields:** `id` (INT), `project_name` (TEXT), `project_code` (TEXT), `source_platform` (TEXT), `destination_platform` (TEXT), `timezone` (TEXT), `source_currency` (TEXT), `destination_currency` (TEXT), `status` (TEXT), `lifecycle_status` (TEXT - JSON mapping completed modules), `notes` (TEXT), `created_at` (DATETIME).

### 2. `connections` Table
Stores credentials details for the APIs.
* **Fields:** `id` (INT), `project_id` (INT), `platform` (TEXT: bigcommerce/shopify), `bc_store_hash` (TEXT), `bc_client_id` (TEXT), `bc_access_token` (TEXT), `sf_store_name` (TEXT), `sf_access_token` (TEXT), `is_valid` (BOOL).

### 3. `mapping_rules` Table
Product-specific field translation parameters.
* **Fields:** `id` (INT), `project_id` (INT), `entity_type` (TEXT), `source_field` (TEXT), `destination_type` (TEXT: DIRECT/TAG/METAFIELD/EXCLUDED/MANUAL_REVIEW), `destination_field` (TEXT), `mapping_status` (TEXT: approved/pending).

### 4. `entity_mappings` Table
Matches BigCommerce keys to Shopify keys to handle idempotency.
* **Fields:** `id` (INT), `project_id` (INT), `entity_type` (TEXT), `source_id` (TEXT), `destination_id` (TEXT), `mapping_metadata` (TEXT - JSON properties), `created_at` (DATETIME).

### 5. `migration_jobs` Table
Stores telemetry about active and historic migration jobs.
* **Fields:** `id` (INT), `project_id` (INT), `status` (TEXT: PENDING/RUNNING/COMPLETED/FAILED/CANCELLED), `run_type` (TEXT), `total_records` (INT), `processed_records` (INT), `total_errors` (INT), `total_warnings` (INT), `total_skipped` (INT), `started_at` (DATETIME), `completed_at` (DATETIME).

### 6. `logs` Table
A stream of events generated during execution, rendered in real time on the React frontend.
* **Fields:** `id` (INT), `job_id` (INT), `level` (TEXT: INFO/WARNING/ERROR/SUCCESS), `message` (TEXT), `created_at` (DATETIME).

---

## ⚡ Setup & Execution Guide

Follow these steps to run the application on your computer:

### 📋 Prerequisites
1. **Python 3.11+** installed (add it to your environment system PATH).
2. **Node.js 18+** installed.

---

### 🛠️ Execution Methods

#### Method A: One-Click Startup (Recommended)
We provide a simple startup script that prepares assets and runs both servers simultaneously:
1. Double-click or run [start_platform.bat](file:///d:/biggcommerce/start_platform.bat) in your command shell.
2. The script will automatically:
   * Build the React frontend production assets.
   * Open your default browser to `http://localhost:8000`.
   * Start the FastAPI backend.

---

#### Method B: Manual Server Control
If you want to debug or edit code on the fly:

1. **Activate Python Virtual Environment & Install Modules:**
   ```powershell
   # Activate environment (Windows PowerShell)
   .venv\Scripts\activate
   
   # Install dependencies
   pip install -r requirements.txt
   ```

2. **Configure & Run Vite Frontend in Dev Mode:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   *The frontend dev server will launch on `http://localhost:5173/`.*

3. **Start FastAPI Backend Server:**
   ```powershell
   # Open a new terminal in the root directory
   .venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
   ```
   *The backend APIs will now listen on `http://localhost:8000`.*

---

## 🔌 Shopify App API Integration Setup

To link your target Shopify store to the Migration Engine, you must generate a **Shopify Admin API Access Token**.

> [!WARNING]
> Do **not** confuse the **API Secret Key** (`shpss_...` or `shpsb_...`) with the **Admin API Access Token** (`shpat_...`). The API Secret Key is used only for OAuth signatures and lacks authorization to update product or customer catalogs. You must paste the **Access Token** starting with `shpat_` into the engine's dashboard.

### 🔑 Step-by-Step Custom App Token Generation

1. **Open Shopify Admin:** Log in to your target store dashboard (e.g., `https://my-store.myshopify.com/admin`).
2. **Go to App Settings:**
   * Click **Settings** (gear icon in the bottom-left corner).
   * Select **Apps and sales channels** from the left panel.
   * Click the **Develop apps** button in the top right.
   * Click **Create an app**.
3. **App Details:** Name the application (e.g., `StoreMigrate`) and confirm your email.
4. **Configure Admin API Access Scopes:**
   Under **Overview**, click **Configure Admin API scopes** and enable **Read and Write** checkboxes for these scopes:
   * `write_products` & `read_products` (catalog migration)
   * `write_customers` & `read_customers` (customer lists)
   * `write_orders` & `read_orders` (sales history)
   * `write_inventory` & `read_inventory` (inventory numbers)
   * `write_merchant_managed_fulfillment_orders` & `read_merchant_managed_fulfillment_orders` (fulfillment tags)
5. **Install & Reveal Token:**
   * Click **Install App** in the top-right corner.
   * Go to the **API credentials** tab.
   * Under **Admin API access token**, select **Reveal token once** and copy it immediately.
6. **Connect the Engine:** Paste this token (`shpat_...`) and your subdomain name into Step 2 of the Migration Engine wizard.

---

## 🗺️ Product Field Mapping Registry

The engine contains a flexible field translation system, helping you clean and direct BigCommerce product attributes into Shopify's database structure.

### 🔄 Data Destination Modes

1. **DIRECT:** Standard built-in properties are written to matching core fields in Shopify.
2. **METAFIELD:** Extra attributes (like custom dimensions or warranty pages) are automatically packaged into custom Shopify metafield definitions (e.g., namespace `custom`, key `warranty`).
3. **TAG:** Converts text keywords or attributes into searchable frontend catalog tags (e.g., `brand:nike`, `search_keywords`).
4. **EXCLUDED:** Excludes obsolete properties (like legacy view counts) to keep the target database clean.
5. **MANUAL_REVIEW:** Flags complex items (like customizable options or bulk discounts) with a special tag (e.g., `MIGRATION-MANUAL-REVIEW:option_name`) so store owners can check them after import.

### 📋 Default Translation Configurations

| BigCommerce Source Field | Translation Type | Destination Field | Output Description |
| :--- | :--- | :--- | :--- |
| **Name** | `DIRECT` | `title` | Core Title of the Shopify Product |
| **Description** | `DIRECT` | `body_html` | Rich HTML description content |
| **Brand** | `DIRECT` | `vendor` | Product Vendor metadata field |
| **Warranty** | `METAFIELD` | `custom.warranty` | Saved in metafield registry |
| **Width** | `METAFIELD` | `custom.width` | Saved in metafield registry |
| **Search Keywords** | `TAG` | `search_keywords` | Added as catalog tag values |
| **View Count** | `EXCLUDED` | *N/A* | Skipped during migration |

```mermaid
graph TD
    A[BigCommerce Raw Product Data] -->|Extract & Normalize| B(Canonical Product Model)
    B --> C{Read Mapping Registry Rules}
    
    C -->|Rule: DIRECT| D[Standard Shopify Field Payload]
    C -->|Rule: METAFIELD| E[Shopify Metafields List]
    C -->|Rule: TAG| F[Shopify Product Tags]
    C -->|Rule: EXCLUDED| G[Ignored / Dropped]
    C -->|Rule: MANUAL_REVIEW| H[Add Review Tag to Product]
    
    D --> I[Combine into Final Shopify Payload]
    E --> I
    F --> I
    H --> I
    
    I -->|Run Mutation / POST| J[Shopify Store Live Product]
```

---

## 🛠️ Developer Utilities

The repository includes several simple command-line tools to query database state or force values without opening the full UI:

### 1. Database Inspector Tool
Run the script [check_db.py](file:///d:/biggcommerce/check_db.py) to output current states:
```powershell
.venv\Scripts\python.exe check_db.py
```
*Outputs current configuration and states of the last 5 migration runs.*

### 2. Manual Project Reset Tool
Run the script [fix_db.py](file:///d:/biggcommerce/fix_db.py) to force-complete a project lifecycle in the database:
```powershell
.venv\Scripts\python.exe fix_db.py
```
*Resets the workflow states when troubleshooting frontend page loops or mock runs.*

---

*For further API questions, check the backend models file: [backend/models.py](file:///d:/biggcommerce/backend/models.py) or services: [backend/services/migration_service.py](file:///d:/biggcommerce/backend/services/migration_service.py).*
