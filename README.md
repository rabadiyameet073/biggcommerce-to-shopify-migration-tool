# 🚀 BigCommerce to Shopify Migration Engine

Welcome to the **BigCommerce to Shopify Migration Engine** workspace. This repository contains a local full-stack platform designed to pull products, categories, brands, customers, and order histories directly from a BigCommerce store via API, transform the entities into Shopify-compliant formats, and import them seamlessly into your Shopify store.

---

## 📊 Architecture & Data Flow

Below is the conceptual architecture showing how data is fetched, mapped, queued, and uploaded:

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

---

## 🛠️ Step-by-Step Migration Process

The engine carries out the migration in 5 sequential steps to ensure relational data integrity (e.g. products correctly linked to their categories and set to their correct brand vendor):

### Step 1: Establish & Validate Connections
1. The user inputs BigCommerce credentials (API Path/Store Hash, Client ID, Access Token) and Shopify credentials (myshopify.com store subdomain, Admin Access Token).
2. The FastAPI backend sends lightweight verification requests to verify credentials:
   - BigCommerce: queries `/v3/catalog/products?limit=1`.
   - Shopify: queries `/admin/api/2024-04/shop.json`.
3. If both are successful, the backend queries counts for products, categories, brands, customers, and orders, sending the metadata back to the frontend to build a pre-migration dashboard.

### Step 2: Migrate Brands ➔ Shopify Vendors
- BigCommerce maintains a distinct table of Brands.
- Shopify maps brands directly to the `vendor` attribute on each product.
- The engine fetches all BigCommerce brands, storing a local map of `Brand ID ➔ Brand Name` to enrich product definitions in Step 4.

### Step 3: Migrate Categories ➔ Shopify Custom Collections
- BigCommerce store categories are fetched.
- For each category, the engine issues a `POST` request to Shopify's `/admin/api/2024-04/custom_collections.json` endpoint to create a matching custom collection.
- The engine maps and stores the relation: `BigCommerce Category ID ➔ Shopify Collection ID` so that products can be successfully cataloged during product migration.

### Step 4: Migrate Products (Options, Variants, Images)
- Products are fetched page-by-page from BigCommerce, including associated images, options, and variants.
- **Option mapping**: BigCommerce variant options are mapped to Shopify options (Shopify supports up to 3 options: `option1`, `option2`, `option3`).
- **Image mapping**: Image URLs from BigCommerce are cataloged and passed to Shopify for background media downloading.
- **Association**: Once the product is created on Shopify, the product's BigCommerce category IDs are looked up in our mapping table, and secondary calls are made to Shopify's `/admin/api/2024-04/collects.json` API to assign the product to its collections.

### Step 5: Migrate Customers & Addresses
- Customer directories are pulled from BigCommerce.
- Associated billing/shipping addresses are extracted and formatted as sub-records.
- Shopify is queried with a `/customers.json` creation command.
- *Note: Customer passwords cannot be transferred because they are securely hashed by BigCommerce. Customers will need to do a password recovery on Shopify.*

### Step 6: Migrate Orders & Line Items
- Historical orders are fetched from BigCommerce.
- Associated order line item names, prices, SKUs, and quantities are parsed.
- Statuses (e.g. Completed, Pending, Refunded) are translated to Shopify-equivalent financial and fulfillment states.
- The orders are imported historically in Shopify.

---

## 📋 API Field Mapping Reference

| BigCommerce Attribute | Shopify API Destination | Mapping details / Translation rules |
| :--- | :--- | :--- |
| **Category Name** | `custom_collection.title` | Direct string translation. |
| **Brand Name** | `product.vendor` | Brand ID is resolved to Brand Name. |
| **Product Name** | `product.title` | Direct string translation. |
| **Product Description** | `product.body_html` | Rich Text / HTML markup matches. |
| **Product Image URL** | `product.images[].src` | URL passed to Shopify for remote fetch. |
| **Variant Price** | `product.variants[].price` | Fallback to parent price if variant price is null. |
| **Variant Weight** | `product.variants[].weight` | Standard decimal weight. |
| **Customer Email** | `customer.email` | Serves as unique user ID. |
| **Customer Addresses** | `customer.addresses[]` | Mapped as address arrays. |
| **Order Status ID** | `order.financial_status` / `order.fulfillment_status` | Status code translation (e.g., Status `Completed` ➔ paid / fulfilled). |

---

## ⚡ Setup & Execution Guide

### Prerequisites
1. **Python 3.11+** installed on your machine.
2. **Node.js 18+** installed on your machine.

### Local Development Setup

1. **Activate Backend & Install Packages**:
   ```powershell
   # Activate virtual environment (Windows)
   .venv\Scripts\activate
   
   # Install dependencies
   pip install -r requirements.txt
   ```

2. **Run Vite Frontend Installation**:
   ```powershell
   cd frontend
   npm install
   ```

3. **Start Servers**:
   - Run the FastAPI backend:
     ```powershell
     # Run from root directory
     .venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
     ```
   - Run the Vite React frontend:
     ```powershell
     # In a separate terminal shell inside the frontend/ directory
     npm run dev
     ```

### Production Mode (Serving Frontend directly from Backend)
You can bundle the frontend code so that FastAPI hosts the entire interface on a single port (`http://localhost:8000`), preventing any CORS conflicts:

1. **Build Vite assets**:
   ```powershell
   cd frontend
   npm run build
   ```
2. **Start Backend**:
   ```powershell
   # Run from root directory
   .venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000
   ```
3. Open your browser and navigate to: **`http://localhost:8000`**

---

## 🛡️ API Rate Limiting Guard
To prevent triggering Shopify's standard API rate limit (2 requests per second for standard REST API / leak bucket algorithm), the migration service includes a built-in throttler (`asyncio.sleep()`) after each creation call. This ensures your migration runs smoothly without receiving `429 Too Many Requests` status codes.
