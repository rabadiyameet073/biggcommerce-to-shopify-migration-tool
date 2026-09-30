# 🛍️ Shopify Store Connection Guide

This document details the two methods available for connecting a Shopify store to the **BigCommerce to Shopify Migration Platform** (`D:\biggcommerce`) and step-by-step instructions on how to create, configure, and save the credentials.

---

## 🔌 Method A: Universal Custom App Access Token (Recommended)

This is the **Universal method** because it bypasses all Partner account restrictions and can connect **any** Shopify store instantly (including new development stores). 

### How it works
You generate a standard Admin API Access Token directly inside the target Shopify store admin panel. This token starts with the prefix `shpat_` and gives the migration engine direct permission to write products, customers, and orders to your catalog.

### Step-by-Step Configuration

1. **Access App Development:**
   - Log into your Shopify Store Admin Panel (e.g., `https://your-store.myshopify.com/admin`).
   - Click **Settings** (gear icon in the bottom-left corner).
   - In the sidebar menu, click **Apps and sales channels**.
   - Click the **Develop apps** button at the top right, then click **Create an app**.

2. **Name & Assign Developer:**
   - App Name: `StoreMigrate` or `MigrationEngine`.
   - App developer email: Select your email and click **Create app**.

3. **Configure API Scopes:**
   - Click **Configure Admin API scopes**.
   - Search for and check both **Read** and **Write** permissions (two checkboxes each) for the following scopes:
     - `write_products` & `read_products` (To import catalogs & collections)
     - `write_customers` & `read_customers` (To import customer directories)
     - `write_orders` & `read_orders` (To import historical order records)
     - `write_inventory` & `read_inventory` (To import product stock numbers)
     - `write_merchant_managed_fulfillment_orders` & `read_merchant_managed_fulfillment_orders` (To manage historical fulfillment status mappings)
   - Click **Save** in the top-right corner.

4. **Install & Extract Token:**
   - Click the **Install app** button in the top-right corner, then confirm the installation in the modal.
   - Go to the **API credentials** tab.
   - Under the **Admin API access token** section, click **Reveal token once**.
   - **Important:** Copy this token immediately (starts with `shpat_...`). For security reasons, Shopify will only show it **once**. 
   - *Note: Do NOT copy the API Secret Key (starts with `shpss_...`) by mistake; client secret keys are only for OAuth signatures and will fail direct API authentication.*

5. **Test and Save in Web UI:**
   - Open the web browser wizard (default at `http://localhost:5173/` or `http://localhost:8000/`).
   - In the **Shopify Connection** form, enter:
     - **Store Name / Domain**: `your-store.myshopify.com`
     - **Admin Access Token**: Paste the `shpat_...` token.
   - Click **Test Token**. If the backend successfully authenticates, it will query the store's details and show a green **Connected** checkmark.

---

## 🔗 Method B: Shopify Partner / Public App (One-Click OAuth Flow)

This method is for developers who want to support a one-click OAuth flow (using a **Client ID** and **Client Secret**) to connect multiple stores within the same Shopify Partner organization.

### How it works
1. The user inputs their Shopify store name in the frontend and clicks **Connect Shopify via OAuth**.
2. The frontend sends credentials to the backend which redirects the browser to Shopify's OAuth authorization page.
3. Once authorized, Shopify redirects back to the FastAPI backend callback route (`/api/shopify/callback`) with a temporary authorization `code`.
4. The backend exchanges this `code` along with the `Client ID` and `Client Secret` for a permanent token, storing it in the project database.

### Step-by-Step Setup in Shopify Partners

1. **Register the Partner App:**
   - Go to your [Shopify Partners Dashboard](https://partners.shopify.com/) and navigate to **Apps**.
   - Click **Create app** > **Create app manually**.
   - Name your application (e.g. `BigCommerce Migrator`).

2. **Configure Redirect URIs:**
   - Go to your App settings and locate the URLs configuration:
     - **App URL**: `http://localhost:8000` (FastAPI backend server location)
     - **Allowed redirection URL**: `http://localhost:8000/api/shopify/callback`

3. **Get API Credentials:**
   - Copy the generated **Client ID** and **Client Secret** keys.

4. **Update Project Environment Variables:**
   - Open the `.env` configuration file in `D:\biggcommerce\.env` and set:
     ```env
     SHOPIFY_CLIENT_ID=your_shopify_client_id
     SHOPIFY_CLIENT_SECRET=your_shopify_client_secret
     APP_URL=http://localhost:8000
     SHOPIFY_REDIRECT_URI=http://localhost:8000/api/shopify/callback
     ```

5. **Run the One-Click Connection:**
   - Start the platform servers (`start_platform.bat`).
   - In the browser wizard, type the store domain name (e.g., `your-store.myshopify.com`) and click **Connect Shopify via OAuth**.
   - Consent to the access scopes, and you'll be redirected back to the platform dashboard with a fully connected store.

---

## 🗄️ Database Storage Architecture (SQLite)

Once the connection is established via either method, the credentials and validation results are persisted in the **`connections`** table of the SQLite database (`migration.db`).

### Schema Definition (`backend/models.py`):
```python
class ConnectionModel(Base):
    __tablename__ = "connections"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    platform = Column(String, nullable=False)  # "bigcommerce" or "shopify"

    # Shopify fields
    sf_store_name = Column(String, nullable=True)     # e.g., "my-test-store"
    sf_access_token = Column(String, nullable=True)   # The shpat_... token
    sf_api_version = Column(String, nullable=True)

    # Validation state
    validation_status = Column(String, default="NOT_TESTED")  # "VALID", "INVALID", "NOT_TESTED"
    granted_scopes = Column(JSON, default=list)
    store_name_display = Column(String, nullable=True)
    store_domain = Column(String, nullable=True)              # your-store.myshopify.com
    last_validated_at = Column(DateTime, nullable=True)
    validation_error = Column(Text, nullable=True)
```

### Backend Connection Testing Flow (`backend/main.py`):
When validating credentials, the FastAPI server makes an HTTP GET request to check the token's validity:
```python
url = f"https://{store_name}/admin/api/2024-04/shop.json"
headers = {
    "X-Shopify-Access-Token": access_token,
    "Content-Type": "application/json"
}
```
* **Success (200 OK):** The credentials are saved, and the connection status is set to `VALID`.
* **Unauthorized (401):** The user inputted an invalid token, or they pasted a Client Secret instead of an Access Token.
* **Forbidden (403):** The scopes configured in the Custom App do not have adequate access permissions.
* **Not Found (404):** The store domain name is typoed or does not exist.
