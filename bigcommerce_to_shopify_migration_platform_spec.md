# BigCommerce → Shopify Migration Platform
## Product Requirements, Technical Architecture, Data Mapping, Error Handling, and Cursor AI Build Specification

**Document purpose:** Build a reusable internal migration platform that supports multiple client projects and performs controlled BigCommerce-to-Shopify migrations using a React frontend and Python backend.

**Primary users:** Shopify development partners, migration engineers, QA engineers, project managers, and authorized administrators.

**UI direction:** Minimal, sharp, professional interface using React, TypeScript, Tailwind CSS, and shadcn/ui.

**Core principle:** Every eligible source record must end in exactly one approved outcome:

1. Successfully migrated and verified.
2. Intentionally transformed using an approved mapping rule.
3. Intentionally excluded with a documented reason.
4. Sent to manual review.
5. Failed with a complete error record and retry path.

A migration is not complete while blocking or unexplained records remain.

---

# 1. Product Goals

The platform must:

- Support multiple migration projects.
- Keep every client project logically isolated.
- Store separate BigCommerce and Shopify connections for each project.
- Validate credentials and required API capabilities before migration.
- Allow users to select only the modules included in the client scope.
- Automatically resolve and explain module dependencies.
- Audit the source store before importing anything.
- Export and preserve immutable BigCommerce source data.
- Normalize source data into platform-independent models.
- provide field-level source-to-destination mapping.
- Identify fields without direct Shopify equivalents.
- Allow custom mapping to metafields, metaobjects, tags, notes, custom attributes, external storage, or custom implementations.
- Run test, full, delta, and retry migrations.
- Store source-to-destination ID mappings.
- Be resumable and idempotent.
- Prevent accidental duplicate records or financial duplication.
- Suppress customer notifications during migration.
- Produce item-level success, failure, warning, and manual-review logs.
- Read migrated data back from Shopify and verify accuracy.
- Produce final reconciliation and sign-off reports.
- Preserve enough evidence to audit a completed migration later.
- Support future migration connectors without rewriting the complete platform.

---

# 2. Initial Scope

## 2.1 Source platform

- BigCommerce REST Management APIs
- BigCommerce Catalog APIs
- BigCommerce Customers APIs
- BigCommerce Orders APIs
- BigCommerce content APIs where available
- CSV fallback only for data that is unavailable or impractical through APIs
- Manual import support for app-specific data when an API is unavailable

## 2.2 Destination platform

- Shopify GraphQL Admin API
- Shopify bulk operations where safe and appropriate
- Shopify staged uploads for media and bulk input files
- Shopify metafields and metaobjects
- Shopify manual and automated collections
- Shopify B2B objects when the destination plan and client scope support them
- Shopify Functions or third-party apps for behavior that cannot be represented by standard objects

## 2.3 Migration modules

The first production version should support:

1. Store configuration audit
2. Brands
3. Categories and category hierarchy
4. Collections
5. Products
6. Product options and variants
7. Product custom fields and metafields
8. Product media
9. Product inventory and locations
10. Customers
11. Customer addresses
12. Customer groups
13. Customer custom fields and metafields
14. Customer store credit
15. Gift-card product
16. Issued gift certificates or gift cards
17. Orders
18. Order line items
19. Transactions
20. Fulfillments and tracking
21. Refunds
22. Pages
23. Blogs and articles
24. Navigation
25. URL redirects
26. Discounts, coupons, promotions, and price-list discovery
27. Reconciliation reports

Modules such as product reviews, subscriptions, loyalty, wishlists, saved payment methods, and third-party app data should use a connector or extension model.

---

# 3. Non-Goals for the First Version

Do not overengineer the first release.

The MVP does not need:

- Public Shopify App Store distribution
- Self-service client billing
- A marketplace of connectors
- Real-time two-way synchronization
- Automatic theme reconstruction
- Automatic recreation of every third-party app
- Automatic legal decisions about consent or tax mapping
- Automatic resolution of ambiguous customer duplicates
- Automatic execution of irreversible financial changes without approval
- Uncontrolled parallel imports
- A complex microservice architecture

Use a modular monolith with background workers. Split into services only when scale proves it necessary.

---

# 4. Recommended Technology Stack

## 4.1 Frontend

- React
- TypeScript
- Vite
- React Router
- Tailwind CSS
- shadcn/ui
- TanStack Query for server state
- TanStack Table for large data tables
- React Hook Form
- Zod for form validation
- Recharts or shadcn chart components for migration metrics
- WebSocket or Server-Sent Events for live job updates

## 4.2 Backend

- Python 3.12 or newer
- FastAPI
- Pydantic
- SQLAlchemy 2
- Alembic
- PostgreSQL
- Celery workers
- Redis as queue and short-lived coordination store
- httpx for async HTTP clients
- tenacity for retry policies
- orjson for high-volume JSON and JSONL
- boto3 or an S3-compatible SDK for object storage
- structlog for structured logs

FastAPI should handle web requests and orchestration. Long-running migrations must run in durable background workers, not inside HTTP request handlers.

## 4.3 Storage

- PostgreSQL: projects, configuration, mappings, statuses, checkpoints, approvals, errors, and audit records
- S3-compatible object storage: raw exports, normalized JSONL, bulk files, downloaded images, result files, and reports
- Redis: task queue, locks, short-lived progress state, and throttling coordination
- Encrypted secrets store: connection credentials and tokens


# 5. High-Level Architecture

```text
React Web Application
        |
        | HTTPS / REST / WebSocket
        v
FastAPI Application
        |
        +---------------- PostgreSQL
        |
        +---------------- Redis / Celery Queue
        |
        +---------------- Object Storage
        |
        v
Background Migration Workers
        |
        +---------------- BigCommerce APIs
        |
        +---------------- Shopify GraphQL Admin API
```

## 5.1 Architectural layers

### Presentation layer
React screens, forms, tables, mapping editor, run monitor, and reports.

### Application layer
Project workflows, dependency resolution, approvals, orchestration, and API endpoints.

### Connector layer
BigCommerce and Shopify API clients.

### Migration engine
Extract, normalize, validate, transform, load, verify, reconcile, and retry.

### Persistence layer
Database repositories, object-storage adapters, and secret storage.

### Reporting layer
Audit, mapping, success, failure, exception, delta, and reconciliation reports.

---

# 6. Multi-Project Model

Each client migration must be represented by a separate project.

## 6.1 Project data

A project contains:

- Client name
- Project name
- Internal project code
- Source platform
- Destination platform
- Source store URL
- Destination store URL
- Default timezone
- Source and destination currencies
- Migration owner
- Assigned team members
- Project status
- Selected modules
- Dependency decisions
- Mapping version
- Cutoff timestamps
- Launch date
- Data-retention date
- Notes
- Approval records

## 6.2 Project statuses

```text
DRAFT
CONNECTION_PENDING
CONNECTION_VALIDATED
AUDIT_RUNNING
AUDIT_COMPLETE
MAPPING_REQUIRED
READY_FOR_TEST
TEST_RUNNING
TEST_REVIEW
READY_FOR_FULL
FULL_RUNNING
DELTA_PENDING
DELTA_RUNNING
RECONCILIATION
COMPLETE
PAUSED
BLOCKED
ARCHIVED
```

## 6.3 Isolation requirements

- Every database table containing client data must include `project_id`.
- Object-storage paths must begin with the project UUID.
- Project users must be authorized before reading project data.
- Workers must verify project ownership before processing a job.
- Cross-project entity mappings are forbidden.
- Logs must include `project_id` and `migration_run_id`.
- Credentials must never be shared across projects unless explicitly configured.

---

# 7. Users and Roles

## 7.1 Roles

### Administrator
- Manage users
- Manage all projects
- View and update credentials
- Delete or archive projects
- Approve production migrations
- Configure retention and security settings

### Migration Engineer
- Create projects
- Configure modules
- Run audits
- Configure mappings
- Run test and production jobs
- Retry failures
- Export reports

### QA Reviewer
- Review previews
- Review errors
- Compare source and destination data
- Approve or reject test runs
- Cannot edit credentials

### Project Manager
- View progress
- View reports
- Add notes and approvals
- Cannot run destructive operations by default

### Read-only Auditor
- View immutable reports and audit logs
- Cannot modify migration data

---

# 8. Project Creation Wizard

## Step 1: Basic details

Fields:

- Client name
- Project name
- Source store domain
- Destination store domain
- Project owner
- Timezone
- Target launch date
- Migration notes

## Step 2: BigCommerce connection

Fields:

- Store hash
- Access token
- Client ID, when required
- API base URL, generated automatically
- Optional channel ID
- Optional storefront URL

## Step 3: Shopify connection

Recommended production approach:

- OAuth installation for a reusable multi-client platform
- Custom distribution or appropriate partner-managed installation
- Avoid manually storing long-lived tokens when OAuth can be used

Development fallback:

- Shopify store domain
- Admin API token
- API version

## Step 4: Validate connections

The application must perform real capability checks.

## Step 5: Select migration modules

Display modules with dependency information.

## Step 6: Confirm project

Create the project only after both connections are valid, or allow saving as a draft when access is pending.

---

# 9. Connection and Capability Validation

Credential validation must not be a single “token works” request. It must confirm all capabilities needed by selected modules.

## 9.1 BigCommerce validation

Perform:

1. Validate store hash format.
2. Call a store-information endpoint.
3. Confirm the returned store matches the expected client.
4. Call one read endpoint for every selected module.
5. Record HTTP status and rate-limit headers.
6. Record accessible channels and category trees.
7. Detect multi-storefront usage.
8. Detect accessible inventory locations.
9. Detect missing permissions.
10. Produce a capability matrix.

Example capability checks:

| Module | Validation check |
|---|---|
| Products | Read a product page |
| Categories | Read category trees |
| Brands | Read brands |
| Customers | Read a masked customer sample |
| Orders | Read a masked order sample |
| Inventory | Read inventory locations or inventory records |
| Pages | Read pages |
| Blogs | Read blog posts |
| Gift certificates | Read gift-certificate resources when available |
| Customer groups | Read customer groups |
| Price lists | Read price lists and assignments |

The validator should not assume that a token has a capability only because authentication succeeded. It should call the actual endpoint and classify the response.

## 9.2 Shopify validation

Perform:

1. Query `shop` and verify the store identity.
2. Record the actual API version returned in the response header.
3. Query the current app installation and granted access scopes.
4. Compare granted scopes with selected modules.
5. Test protected customer-data availability when customers or orders are selected.
6. Read locations when inventory is selected.
7. Detect Shopify plan capabilities relevant to B2B or advanced catalog requirements.
8. Confirm the application can query products, customers, orders, files, and other selected resources.
9. Do not create real records merely to test write access.
10. Use scope inspection and a test-store certification process for mutation permissions.

## 9.3 Capability statuses

```text
AVAILABLE
MISSING_SCOPE
PROTECTED_DATA_BLOCKED
PLAN_LIMITATION
ENDPOINT_UNAVAILABLE
TOKEN_INVALID
STORE_MISMATCH
TEMPORARILY_UNAVAILABLE
NOT_TESTED
```

## 9.4 Validation result UI

Display:

- Platform
- Connection status
- Store name
- Store domain
- Granted scopes
- Required scopes
- Missing scopes
- Protected-data status
- Plan limitations
- Rate-limit status
- Last validated time
- Revalidate button

Do not expose tokens after they are saved.

---

# 10. Module Selection and Dependency Engine

## 10.1 Dependency types

### Hard dependency
The selected module cannot run without the dependency.

### Recommended dependency
The module can run without it, but accuracy or completeness is reduced.

### Deferred dependency
The module can be exported now but imported only after another module.

### Alternative dependency
A fallback can be selected, such as importing historical order lines as custom lines when products are unavailable.

## 10.2 Module dependency matrix

| Module | Hard dependencies | Recommended dependencies | Notes |
|---|---|---|---|
| Brands | None | Metafield definitions | Vendor mapping can run independently |
| Categories/Collections | None | Navigation | Hierarchy stored separately |
| Products | Brands when vendor mapping is selected | Categories, metafields | Product can exist without collections |
| Product variants | Products | Options | Created with or after product |
| Product media | Products | Variants | Variant media needs variant mapping |
| Inventory | Products and variants, Shopify locations | BigCommerce locations | Requires inventory-item IDs |
| Customers | None | Customer groups, metafields | Can be migrated before orders |
| Customer addresses | Customers | Orders for recent default address | Multiple addresses supported |
| Customer groups | Customers for membership | Collections/products for access and pricing | Rules may be deferred |
| Store credit | Customers | Currency audit | Financial operation |
| Gift-card product | Products | Media | Separate from issued cards |
| Issued gift cards | Optional customer mapping | Gift-card product | Remaining balance is primary |
| Orders | Customers and products/variants | Discounts, gift cards, inventory | Custom-line fallback may be allowed |
| Transactions | Orders | Gateway mapping | Imported as historical data |
| Fulfillments | Orders and mapped line items | Locations | Customer notification must remain off |
| Refunds | Orders, lines, transactions | Fulfillments | Must preserve financial totals |
| Pages | None | Files/media | Independent |
| Blogs/articles | Blog container | Files/media | Author mapping may be custom |
| Navigation | Collections/pages/blogs | Products | Create after destination handles exist |
| Redirects | Destination resources | All content modules | Final paths must be known |
| Reviews | Products and customers | Destination review app | Connector-specific |
| Price lists | Products/variants and customer groups/B2B companies | Shopify plan capability | Advanced module |
| Discounts/coupons | Products/collections/customer segments | Orders for historic usage analysis | Recreated rules, not merely copied |

## 10.3 Dependency behavior in the UI

When a user selects a module:

1. Evaluate dependency rules.
2. Automatically select hard dependencies.
3. Display recommended dependencies.
4. Show deferred operations.
5. Allow an approved fallback when one exists.
6. Show plan or API limitations.
7. Save the dependency decision and user who approved it.

Example:

```text
User selects Orders
→ Select Customers
→ Select Products and Variants
→ Recommend Gift Cards, Discounts, Fulfillments, Refunds
→ Offer “Use custom order lines for unmapped products”
→ Block production order migration until a dependency strategy is approved
```

---

# 11. Migration Lifecycle

Every project should follow the same controlled lifecycle.

## Phase 1: Connect

- Add BigCommerce credentials
- Add Shopify connection
- Validate identities and capabilities
- Store encrypted connection records

## Phase 2: Audit

- Export counts
- Discover fields and features
- Detect custom fields, metafields, modifiers, rules, and app data
- Identify volumes and risks
- Generate source-audit report

## Phase 3: Select scope

- Choose migration modules
- Resolve dependencies
- Record exclusions
- Approve module scope

## Phase 4: Export

- Export immutable BigCommerce raw data to JSONL
- Store page checkpoints and hashes
- Generate export manifest

## Phase 5: Normalize

- Convert BigCommerce records to canonical internal models
- Preserve raw source IDs and source values
- Normalize currencies, decimals, dates, phones, countries, provinces, and addresses

## Phase 6: Map

- Apply direct mappings
- Configure custom mappings
- Create metafield definitions
- Configure tags, metaobjects, and external strategies
- Approve unmapped fields

## Phase 7: Validate

- Run record-level and relationship validation
- Find duplicates, missing parents, invalid values, and unsupported structures
- Block production migration while blocking issues remain

## Phase 8: Dry run

- Generate Shopify payloads without sending mutations
- Display data previews
- Generate counts and expected changes
- Review selected samples

## Phase 9: Test migration

- Import a representative subset
- Suppress all notifications
- Read back Shopify data
- Compare source, normalized, and destination values
- Obtain QA approval

## Phase 10: Full migration

- Export or freeze a source snapshot
- Run modules in dependency order
- Track every record
- Retry transient failures
- Quarantine permanent errors

## Phase 11: Delta migration

- Export records created or updated after the initial cutoff
- Reapply idempotent updates
- Reconcile final inventory and financial balances

## Phase 12: Cutover

- Freeze source changes
- Run final delta
- Import redirects
- Publish approved resources
- Switch domain and integrations

## Phase 13: Reconciliation

- Compare counts and values
- Resolve failures
- Produce sign-off report

## Phase 14: Archive

- Revoke or rotate credentials
- Apply data-retention policy
- Export final audit package
- Archive the project

---

# 12. Immutable Export Design

## 12.1 Storage paths

```text
projects/{project_uuid}/
├── runs/{run_uuid}/
│   ├── raw/
│   │   ├── products.jsonl
│   │   ├── variants.jsonl
│   │   ├── categories.jsonl
│   │   ├── customers.jsonl
│   │   ├── orders.jsonl
│   │   └── ...
│   ├── normalized/
│   ├── payloads/
│   ├── bulk-results/
│   ├── reports/
│   └── manifest.json
```

## 12.2 Export manifest

Include:

- Project ID
- Run ID
- Source store identity
- Export start and finish times
- Source cutoff time
- API versions
- Entity counts
- File names
- File sizes
- SHA-256 hashes
- Pagination checkpoints
- Failed source requests
- Export status

## 12.3 Rules

- Raw files are write-once.
- Never modify raw source records.
- Correct transformations in normalized files, not raw files.
- Every normalized record must point to its raw source file and line.
- Every Shopify payload must point to its normalized record and mapping version.
- Every report must include the run and mapping version.

---

# 13. Canonical Data Models

Create platform-independent Pydantic models.

Examples:

```text
CanonicalBrand
CanonicalCategory
CanonicalProduct
CanonicalProductOption
CanonicalVariant
CanonicalMedia
CanonicalInventoryLevel
CanonicalCustomer
CanonicalCustomerAddress
CanonicalCustomerGroup
CanonicalStoreCredit
CanonicalGiftCard
CanonicalOrder
CanonicalOrderLine
CanonicalDiscount
CanonicalTransaction
CanonicalFulfillment
CanonicalRefund
CanonicalPage
CanonicalBlog
CanonicalArticle
CanonicalRedirect
```

Every canonical model should include:

```text
source_platform
source_store_id
source_entity_id
source_parent_id
source_created_at
source_updated_at
source_payload_hash
source_reference
mapping_version
warnings
custom_data
```

Use Python `Decimal` for all money and quantity calculations. Never use binary floating-point for financial values.

---

# 14. Mapping Engine

## 14.1 Mapping types

```text
DIRECT
TRANSFORM
LOOKUP
CONSTANT
CONDITIONAL
METAFIELD
METAOBJECT
TAG
NOTE
CUSTOM_ATTRIBUTE
EXTERNAL_ONLY
APP_CONNECTOR
UNSUPPORTED
EXCLUDED
MANUAL_REVIEW
```

## 14.2 Mapping registry fields

```text
project_id
module
source_field
source_type
destination_type
destination_field
mapping_type
transformer_name
configuration_json
display_location
required
approved_by
approved_at
version
```

## 14.3 Destination options for unmatched fields

The mapping UI must let the engineer choose:

- Standard Shopify field
- Shopify metafield
- Shopify metaobject
- Customer or product tag
- Product vendor
- Product type
- Collection membership
- Order note
- Order custom attribute
- Line-item custom attribute
- Private migration database only
- External app connector
- Exclude with reason
- Manual review

## 14.4 Where custom data can be printed or displayed

| Data type | Recommended destination | Display location |
|---|---|---|
| Product specification | Product metafield | Product page section |
| Product warranty | Product metafield | Product accordion |
| Brand logo/description | Brand metaobject | Brand page or product page |
| Parent category | Collection metafield | Navigation or collection template |
| Customer group | Tag + metafield | Shopify customer admin |
| Customer verification status | Tag + metafield | Customer admin or custom app |
| Address type | Customer JSON metafield | Internal admin UI |
| Original order status | Order metafield/tag | Shopify order admin |
| Multiple coupon codes | Order metafield/custom attribute | Order admin |
| Deleted product source data | Custom order line attributes | Historical order |
| Internal source IDs | Migration metafields | Admin only |
| Sensitive audit data | Encrypted migration storage | Tool only, not storefront |

---

# 15. Product Mapping

## 15.1 Direct and transformed mapping

| BigCommerce field | Shopify destination | Mapping |
|---|---|---|
| Product ID | `migration.bigcommerce_product_id` metafield | Custom |
| Name | Product title | Direct |
| Description | Description HTML | Direct |
| Brand ID/name | Product vendor | Lookup/transform |
| Categories | Manual collection memberships | Lookup |
| SKU | Variant SKU | Conditional |
| Price | Variant price | Transform |
| Sale price | Variant price | Conditional |
| Retail price | Compare-at price | Conditional |
| Cost price | Inventory-item unit cost | API operation |
| UPC/GTIN | Variant barcode | Direct |
| MPN | Variant metafield | Custom |
| Weight | Variant weight | Direct |
| Width | Product/variant metafield | Custom |
| Height | Product/variant metafield | Custom |
| Depth | Product/variant metafield | Custom |
| Tax class | Tax mapping/metafield | Custom |
| Visibility | Product status/publication | Transform |
| Featured flag | Tag or metafield | Custom |
| Warranty | Product metafield | Custom |
| Availability text | Product metafield | Custom |
| Page title | SEO title | Direct |
| Meta description | SEO description | Direct |
| Meta keywords | Metafield | No native equivalent |
| Search keywords | Metafield/tags/search config | Custom |
| Custom URL | Product handle + redirect | Transform |
| Created date | Migration metafield | Cannot backdate native timestamp |
| Modified date | Migration metafield | Custom |
| Total sold | Audit metafield | Historical reference only |
| View count | Audit metafield | Historical reference only |
| Custom fields | Product metafields | Configurable |
| Product metafields | Shopify metafields | Configurable |

## 15.2 Price transformation

Default proposal:

```text
If sale_price is active and greater than zero:
    Shopify price = sale_price
    Shopify compare_at_price = normal price or approved retail price
Else:
    Shopify price = normal price
    Shopify compare_at_price = retail price only when it is greater than price
```

The audit must confirm the BigCommerce storefront pricing behavior before this rule is approved.

## 15.3 Options, variants, and modifiers

| BigCommerce structure | Shopify strategy |
|---|---|
| Variant option | Product option |
| Variant option value | Shopify option value |
| Variant | Shopify variant |
| Variant image | Variant-media relationship |
| Modifier that does not create a SKU | Line-item property, custom theme UI, or options app |
| Complex rule | Custom validation, Shopify Function, or app |
| Variant custom field | Variant metafield |
| Bulk pricing rule | Shopify B2B volume pricing or Discount Function |
| Minimum/maximum quantity | B2B quantity rules or Cart Validation Function |

The audit must identify products that exceed the currently supported Shopify product-option or variant limits. Do not assume every BigCommerce configuration can fit the destination model.

## 15.4 Product import workflow

1. Resolve brand vendor.
2. Resolve collection memberships.
3. Create metafield definitions.
4. Create or update product.
5. Create options and variants.
6. Save product and variant mappings immediately.
7. Set cost and inventory-item attributes.
8. Upload media.
9. Associate variant media.
10. Add products to manual collections.
11. Publish only after verification when configured.
12. Read back and verify.

---

# 16. Categories and Collections

## 16.1 Strategy

Create one manual Shopify collection for every approved BigCommerce category.

Shopify collections are flat. Preserve the BigCommerce hierarchy separately and recreate the browsing hierarchy through navigation and optional landing pages.

## 16.2 Mapping

| BigCommerce category field | Shopify destination |
|---|---|
| Category ID | Collection metafield |
| Name | Collection title |
| Description | Collection description |
| Image | Collection image |
| URL | Handle + redirect |
| Parent ID | Collection metafield |
| Category path | Collection metafield |
| Tree ID | Collection metafield |
| Depth | Collection metafield |
| Sort order | Manual ordering/navigation config |
| Product assignments | Manual collection membership |
| SEO title | Collection SEO title |
| SEO description | Collection SEO description |
| Meta keywords | Collection metafield |
| Visibility | Publication/navigation rule |
| Custom fields/metafields | Collection metafields |

## 16.3 Parent-child rules

Example:

```text
Men
└── Shoes
    └── Running Shoes
```

Destination:

```text
Collection: Men
Collection: Shoes
Collection: Running Shoes
```

Hierarchy metadata:

```text
parent_source_id
category_path
category_depth
tree_id
```

Navigation:

```text
Men
└── Shoes
    └── Running Shoes
```

## 16.4 Product membership modes

### Exact mode
A product belongs only to collections directly assigned in BigCommerce.

### Ancestor roll-up mode
A product assigned to a child category is also added to approved parent collections.

The user must select the mode per project. The preview must display resulting collection counts before import.

## 16.5 Deep hierarchy

When the source hierarchy is deeper than the destination menu design:

- Flatten selected levels
- Create separate menus
- Use collection landing pages
- Use a mega-menu implementation
- Preserve the complete hierarchy in metafields
- Require client approval before transformation

---

# 17. Brands and Vendors

## 17.1 Required mapping

```text
BigCommerce brand name → Shopify product vendor
```

## 17.2 Optional brand content

The Shopify vendor field cannot store:

- Logo
- Description
- Original brand ID
- SEO title
- SEO description
- Original URL
- Additional brand metadata

Create a Brand metaobject with:

```text
source_brand_id
name
handle
description
logo
seo_title
seo_description
original_url
custom_data
```

Optionally create an automated vendor collection.

---

# 18. Product Media

## 18.1 Mapping

| BigCommerce media field | Shopify destination |
|---|---|
| Image ID | Mapping table |
| URL | Uploaded product media |
| Alt/description | Alt text |
| Sort order | Media position |
| Thumbnail flag | Featured media |
| Variant relationship | Variant-media mapping |
| Video URL | Video or external video media |
| Source hash | Migration database |

## 18.2 Media workflow

1. Fetch source file.
2. Validate response code.
3. Validate MIME type.
4. Validate file size.
5. Calculate SHA-256.
6. Detect duplicates.
7. Store temporary encrypted copy.
8. Upload through staged upload when appropriate.
9. Wait for Shopify media processing.
10. Verify status and ordering.
11. Associate media with variants.
12. Record failures independently from the product.

## 18.3 Partial failure

A product may be successfully created while media fails.

Use statuses:

```text
PRODUCT_VERIFIED
MEDIA_PARTIAL_FAILURE
MEDIA_RETRY_PENDING
```

Do not recreate the product to retry media.

---

# 19. Inventory

## 19.1 Requirements

- Audit all BigCommerce inventory locations.
- Map each source location to a Shopify location.
- Block migration when a source location has no approved destination.
- Preserve inventory tracking configuration.
- Use Shopify inventory-item IDs, not only SKUs.
- Make inventory updates idempotent.
- Run final inventory delta immediately before launch.

## 19.2 Mapping

| BigCommerce | Shopify |
|---|---|
| Location ID | Shopify location ID |
| Product/variant ID | Shopify inventory item through variant mapping |
| SKU | Verification key |
| Available quantity | Shopify available quantity |
| Tracking flag | Inventory tracking |
| Warning level | Metafield or external report |
| Safety stock | Custom rule/metafield |
| Bin number | Variant/location metadata |

## 19.3 Inventory ledger

```text
project_id
run_id
source_location_id
shopify_location_id
source_variant_id
shopify_inventory_item_id
sku
source_quantity
destination_before
adjustment_or_set_value
destination_after
idempotency_key
status
```

## 19.4 Cutover

1. Pause inventory-changing integrations.
2. Record cutoff time.
3. Export final BigCommerce inventory.
4. Apply quantities.
5. Read back all quantities.
6. Compare `SKU + location + quantity`.
7. Resolve every mismatch.
8. Enable Shopify selling.

---

# 20. Customers

## 20.1 Mapping

| BigCommerce field | Shopify destination |
|---|---|
| Customer ID | Customer metafield + mapping table |
| First name | First name |
| Last name | Last name |
| Email | Email |
| Phone | Phone |
| Company | Address company and optional customer metafield |
| Notes | Merge into note or source-note metafield |
| Customer group ID | Customer metafield |
| Customer group name | Customer tag + metafield |
| Store credit | Separate Shopify store-credit operation |
| Tax-exempt category | Approved tax mapping + source metafield |
| Created date | Source-created-at metafield |
| Modified date | Source-updated-at metafield |
| Origin channel | Metafield |
| Channel IDs | JSON metafield |
| Customer attributes | Customer metafields |
| Registration form fields | Customer metafields |
| Marketing consent | Only explicit compatible consent |
| Force password reset | Audit-only or excluded |
| Password | Cannot be imported directly |

## 20.2 Customer matching

Priority:

1. Existing source-ID metafield
2. Existing mapping table
3. Exact normalized email
4. Exact unique normalized phone, only with approved rule
5. Create new customer
6. Ambiguous match goes to manual review

Never match by name alone.

## 20.3 Existing Shopify merge policy

Default proposal:

| Field | Rule |
|---|---|
| Name | Fill blank destination values; flag conflicting nonblank values |
| Email | Identity field; do not overwrite conflicts |
| Phone | Fill blank; review conflicts |
| Notes | Preserve destination note and append/store source note |
| Tags | Add migration tags; never replace all tags |
| Addresses | Add missing unique addresses; never delete automatically |
| Metafields | Change only migration-owned namespaces |
| Marketing consent | Use the latest explicit lawful state |
| Tax | Apply only approved mappings |
| Store credit | Apply through ledger |

---

# 21. Customer Addresses

## 21.1 Mapping

| BigCommerce address field | Shopify address field |
|---|---|
| First name | First name |
| Last name | Last name |
| Company | Company |
| Address line 1 | Address 1 |
| Address line 2 | Address 2 |
| City | City |
| State/province | Province |
| Country | Country code |
| Postal code | ZIP |
| Phone | Phone |
| Address ID | Mapping table |
| Residential/commercial type | JSON metafield or migration database |
| Address custom fields | JSON metafield |

## 21.2 Address fingerprint

Use normalized fields to detect duplicates:

```text
first_name
last_name
company
address1
address2
city
province_code
country_code
postal_code
phone
```

## 21.3 Default-address rule

1. Explicit BigCommerce default, if reliably available.
2. Most recent valid shipping address from order history.
3. First complete valid address.
4. No default address.

Store the rule used for each customer.

---

# 22. Customer Groups and Customer-Specific Rules

Shopify has no direct standard equivalent to BigCommerce B2C customer groups.

## 22.1 Membership mapping

```text
BigCommerce group
→ Shopify customer tag
→ Shopify dynamic customer segment
→ Original group ID/name metafields
```

Examples:

```text
BC-GROUP-WHOLESALE
BC-GROUP-AD
BC-GROUP-VERIFICATION
BC-GROUP-REJECTED
```

## 22.2 Rule mapping

| BigCommerce feature | Shopify solution |
|---|---|
| Internal grouping | Tag + segment |
| Default registered group | Flow or migration assignment |
| Guest group | Custom storefront/discount behavior |
| Storewide group discount | Segment-targeted discount |
| Category-level group discount | Collection discount or Shopify Function |
| Product-level group discount | Product discount or Shopify Function |
| Category access | B2B Catalog or custom access control |
| Product visibility | B2B Catalog or custom storefront logic |
| Group price list | Shopify B2B Catalog/price list |
| Variant fixed prices | Catalog prices |
| Quantity pricing | B2B volume pricing or Function |
| Approval status | Tags + metafields + workflow |
| Rejected status | Tags + custom account behavior |

Group membership may be migrated before products. Group pricing and access rules must wait until products, collections, and plan capabilities are available.

---

# 23. Store Credit

Store credit is a financial migration and requires explicit approval.

## 23.1 Workflow

1. Export exact BigCommerce balance and currency.
2. Match or create Shopify customer.
3. Read current Shopify balance.
4. Calculate the required difference.
5. Apply only the difference.
6. Suppress notification.
7. Read balance again.
8. Store transaction and verification result.

## 23.2 Ledger

```text
source_customer_id
shopify_customer_id
currency
source_balance
destination_before
adjustment
destination_after
transaction_reference
notification_disabled
status
```

Never blindly credit the full source amount on a retry.

---

# 24. Customer Password and Login Strategy

## 24.1 Same password

BigCommerce passwords or password hashes cannot be exported and imported into the normal Shopify customer profile.

## 24.2 Recommended solution

Use Shopify Customer Accounts with passwordless email one-time codes.

Migration behavior:

- Create customer profiles silently.
- Do not send invitations.
- Do not send password-reset emails.
- Do not send welcome emails.
- After launch, the customer enters the existing email address and receives a login code.

## 24.3 Alternative legacy activation

When legacy customer accounts are intentionally used:

- Migrate customer profiles without invitation.
- Complete migration and QA.
- Send activation invitations in controlled batches.
- Customer creates a new password.
- Track bounces and activation status.

## 24.4 Optional same-password bridge

Only evaluate this when legacy password-based accounts are mandatory and BigCommerce credential validation is available.

Flow:

```text
Customer enters existing credentials
→ Secure backend validates against BigCommerce
→ Locate migrated Shopify customer
→ Activate/set the Shopify account using the entered password
→ Never store or log password
```

This adds security and operational risk and should not be included in the MVP unless contractually required.

---

# 25. Notification Suppression

No customer should be notified merely because data was migrated.

## 25.1 Prohibited actions during migration

Do not call customer invitation, recovery, invoice-send, or notification mutations unless a separate approved communication run is started.

## 25.2 Explicit order settings

- Order receipt off
- Fulfillment receipt off
- Fulfillment customer notification off
- Gift-card notification off
- Store-credit notification off

## 25.3 External automations

Audit and pause or exclude migrated records from:

- Shopify Flow
- Klaviyo
- Omnisend
- Mailchimp
- Loyalty apps
- Review apps
- Subscription apps
- SMS apps
- WhatsApp apps
- Zapier
- Make
- CRM webhooks
- Custom customer-created and order-created webhooks

## 25.4 Migration tags

```text
MIGRATION-BIGCOMMERCE
MIGRATION-RUN-{short_run_id}
```

Connected automations should exclude these tags until the communication strategy is approved.

## 25.5 Safety stop

If the monitoring system detects an unexpected customer email or message:

1. Pause all migration workers.
2. Activate a circuit breaker.
3. Record the event.
4. Require administrator approval before resuming.

---

# 26. Gift Cards

Separate:

1. Gift-card product
2. Existing issued gift certificates

## 26.1 Gift-card product

| Source | Destination |
|---|---|
| Product title | Shopify gift-card product title |
| Description | Product description |
| Denominations | Variants |
| Images | Product media |
| SEO | Product SEO |
| Visibility | Product status/publication |

## 26.2 Issued certificates

| BigCommerce data | Shopify strategy |
|---|---|
| Certificate ID | Ledger/mapping |
| Code | Shopify code when allowed and approved |
| Original value | Audit value |
| Remaining balance | Spendable Shopify balance |
| Expiry | Expiration date |
| Status | Active/deactivated |
| Recipient | Customer association where possible |
| Message | Note/metafield |
| Created date | Audit metafield |
| Redemption history | External ledger/order history |

For partially used certificates, the recommended default is to create the destination gift card with the remaining spendable balance and preserve the original amount and usage history in the audit ledger.

Never log complete gift-card codes.

---

# 27. Orders

## 27.1 Required source package

Export for every order:

- Main order
- Customer reference
- Billing address
- All shipping addresses
- Products
- Product options and modifiers
- Consignments
- Shipping method and shipping quote
- Coupons
- Promotions
- Discounts
- Fees
- Taxes
- Customer message
- Staff notes
- Shipments
- Tracking
- Transactions
- Refunds
- Metafields
- Source channel
- Currency data

## 27.2 Mapping

| BigCommerce order field | Shopify destination |
|---|---|
| Order ID | Order metafield + mapping |
| Order number | Original-number metafield and approved naming strategy |
| Customer ID | Shopify customer mapping |
| Email | Order email |
| Phone | Order phone |
| Created date | Processed date where supported |
| Modified date | Order metafield |
| Status | Shopify financial/fulfillment states + original-status metafield |
| Currency | Order currency |
| Billing address | Billing address |
| Shipping address | Shipping address |
| Products | Variant lines or custom lines |
| SKU | Variant match and line attribute |
| Options/modifiers | Line custom attributes |
| Quantity | Quantity |
| Unit price | Historical line price |
| Shipping method | Shipping line |
| Shipping amount | Shipping price |
| Tax | Order/line tax data |
| Coupon | Native discount code where possible |
| Multiple coupons | Metafield/custom attributes |
| Group discount | Preserve calculated historical amount |
| Fees | Custom line or order metadata |
| Customer message | Order note |
| Staff note | Private metafield |
| PO number | PO field or metafield |
| Source channel | Source field/metafield |
| Transaction ID | Transaction data and source metadata |
| Tracking | Fulfillment tracking |
| Refunds | Shopify refunds |
| Metafields | Shopify order metafields |

## 27.3 Product matching

Priority:

1. Source variant mapping
2. Exact approved SKU match
3. Product mapping with option resolution
4. Custom historical line

Do not create fake sellable catalog products merely to represent deleted historical items unless the client approves it.

## 27.4 Financial authenticity

For each order:

```text
line subtotal
- discounts
+ shipping
+ handling
+ wrapping
+ fees
+ tax
= final total
```

Use `Decimal`.

Record:

- Source total
- Calculated normalized total
- Destination total
- Difference
- Approved tolerance
- Verification status

Default desired tolerance: exact currency-minor-unit match. Any difference should be visible and approved.

## 27.5 Historical discounts

The objective is to preserve the historical financial result, not rerun today’s promotion engine.

When Shopify cannot represent all source discounts natively:

- Use approved historical line prices
- Store original coupon codes
- Store promotion IDs
- Store discount allocations
- Store customer-group discount details
- Ensure the final total matches

## 27.6 Order status mapping

Create a project-specific table:

```text
source_status
shopify_financial_status
shopify_fulfillment_status
shopify_closed_or_cancelled_behavior
original_status_tag
approved_by
```

Do not guess ambiguous statuses.

---

# 28. Transactions, Fulfillments, and Refunds

## 28.1 Transactions

Map:

- Gateway
- Source transaction ID
- Authorization code
- Type
- Status
- Amount
- Currency
- Processed date
- Test flag
- Safe receipt metadata

Never store full card data or CVV.

## 28.2 Fulfillments

Migrate:

- Fulfilled quantities
- Source shipment ID
- Location
- Carrier
- Tracking number
- Tracking URL
- Shipment date
- Fulfillment status

Customer notification must remain disabled.

## 28.3 Refunds

Migrate:

- Full or partial refund
- Refunded line quantities
- Refunded shipping
- Duties or fees where applicable
- Refund reason
- Refund date
- Refund transaction
- Restock behavior when approved

Use a refund ledger so retries cannot duplicate money movements.

---

# 29. Pages, Blogs, and Articles

## 29.1 Pages

| BigCommerce | Shopify |
|---|---|
| Page ID | Migration metafield |
| Title | Page title |
| Body | Body HTML |
| URL | Handle + redirect |
| SEO title | SEO title |
| Meta description | SEO description |
| Visibility | Publication |
| Created/modified dates | Audit metafields |
| Custom template | Template suffix mapping |
| Parent page | Navigation or custom hierarchy metafield |

## 29.2 Blogs and articles

| BigCommerce | Shopify |
|---|---|
| Blog container | Shopify blog |
| Post ID | Article metafield |
| Title | Article title |
| Body | Content HTML |
| Summary | Excerpt |
| Author | Author mapping |
| Published date | Publication date where supported |
| Tags | Article tags |
| Image | Article image |
| URL | Handle + redirect |
| SEO | Article SEO |
| Comments | Separate decision/app-dependent |

## 29.3 HTML cleanup

The transformation pipeline should:

- Preserve valid semantic HTML
- Remove BigCommerce-specific scripts
- Replace source-domain media URLs
- Update internal links using the redirect/resource mapping
- Flag embedded forms and app shortcodes
- Flag unsupported widgets for manual review

---

# 30. Discounts, Coupons, Promotions, and Price Lists

Treat these as behavior migration, not basic object copying.

## 30.1 Coupon mapping

| BigCommerce | Shopify |
|---|---|
| Code | Discount code |
| Title | Discount title |
| Percentage/fixed amount | Native amount-off discount where equivalent |
| Free shipping | Free-shipping discount |
| Minimum subtotal | Minimum requirement |
| Product restrictions | Product/variant eligibility |
| Category restrictions | Collection eligibility |
| Customer group | Customer segment eligibility |
| Start/end date | Schedule |
| Total usage limit | Destination usage limit |
| Once per customer | Applies-once rule |
| Combination rules | Shopify combination configuration |
| Historical use count | Audit and remaining-limit calculation |
| Historic customer redemption | External tracking or order-derived logic |

## 30.2 Complex promotions

Use:

- Native Shopify discount when equivalent
- Shopify Function for complex dynamic conditions
- B2B catalog pricing for company/customer pricing
- Third-party app connector when the behavior is app-specific

## 30.3 Price lists

BigCommerce group/channel price lists may require:

- Shopify B2B companies
- Company locations
- Catalog assignment
- Fixed variant prices
- Percentage adjustments
- Quantity rules
- Volume pricing

Price-list import must be blocked until products and variants are mapped and destination plan capability is confirmed.

---

# 31. Redirects and SEO

Create redirects after destination handles are final.

Sources:

- Product URLs
- Category URLs
- Brand URLs
- Page URLs
- Blog URLs
- Article URLs
- Existing BigCommerce redirects

Validation:

- No loops
- No duplicate source paths
- No missing destination
- No route conflict
- No redirect to unpublished resources unless approved
- Preserve query-string behavior only when required

Produce:

```text
source_path
destination_path
entity_type
source_id
destination_id
status
verification_result
```

---

# 32. Database Design

Minimum tables:

```text
users
roles
user_roles
projects
project_members
connections
connection_validations
project_modules
module_dependencies
module_configurations
mapping_versions
field_mappings
migration_runs
migration_jobs
migration_items
entity_mappings
migration_checkpoints
migration_errors
migration_logs
manual_review_items
approvals
audit_events
artifacts
destination_snapshots
inventory_ledger
store_credit_ledger
gift_card_ledger
refund_ledger
notification_incidents
```

## 32.1 Entity mappings

Unique constraint:

```text
(project_id, entity_type, source_id)
```

Store:

```text
project_id
entity_type
source_id
destination_id
source_unique_key
destination_unique_key
mapping_status
first_run_id
last_run_id
metadata_json
```

## 32.2 Migration item uniqueness

Use a deterministic operation key:

```text
project_id + entity_type + source_id + operation + mapping_version
```

This supports idempotency.

---

# 33. Background Job Design

## 33.1 Job hierarchy

```text
Migration Run
└── Module Job
    └── Batch Job
        └── Item Operation
```

## 33.2 Task types

```text
validate_connection
audit_module
export_module
normalize_module
validate_records
build_payloads
run_test_import
run_full_import
run_delta_import
verify_module
reconcile_module
retry_failed_items
generate_report
cleanup_expired_artifacts
```

## 33.3 Locks

Use project/module locks to prevent:

- Two full product imports running simultaneously
- Inventory and product creation racing
- Two store-credit jobs crediting the same customer
- Two order jobs creating the same order
- Credentials being replaced during an active run

## 33.4 Pause and resume

Workers must:

- Check pause state between items or batches
- Save checkpoints
- Stop safely
- Resume from the last committed checkpoint
- Never assume a timed-out request failed without checking Shopify

---

# 34. Shopify Bulk Operations

Use bulk operations for large, suitable datasets.

Rules:

- Bulk input must be JSONL.
- Store input file hash.
- Store bulk-operation ID.
- Monitor completion through polling or webhook.
- Download result JSONL immediately.
- Store result file because hosted result links expire.
- Parse every output line.
- Map errors back to input records.
- Split files below platform size/time limits.
- Do not use bulk staging for sensitive customer data without an approved security review.
- Prefer controlled synchronous or batched mutations for highly sensitive data, financial operations, and operations requiring immediate read-back.

Recommended bulk candidates:

- Products
- Collections
- Selected metafields
- Non-sensitive large updates

Recommended non-bulk or tightly controlled candidates:

- Store credit
- Gift-card balances
- Refunds
- Sensitive customer operations
- Operations requiring sequential dependencies

---

# 35. Error Handling

## 35.1 Error classes

```text
VALIDATION_ERROR
AUTHENTICATION_ERROR
AUTHORIZATION_ERROR
RATE_LIMIT_ERROR
NETWORK_ERROR
PLATFORM_ERROR
USER_INPUT_ERROR
DUPLICATE_ERROR
DEPENDENCY_ERROR
MAPPING_ERROR
DATA_INTEGRITY_ERROR
FINANCIAL_MISMATCH
MEDIA_ERROR
NOTIFICATION_INCIDENT
UNKNOWN_ERROR
```

## 35.2 Outcome types

```text
SUCCESS
SUCCESS_WITH_WARNING
PARTIAL_SUCCESS
SKIPPED
MANUAL_REVIEW
RETRY_PENDING
PERMANENT_FAILURE
BLOCKED
```

## 35.3 Retryable cases

- Network timeout
- Connection reset
- HTTP 429
- Shopify throttle error
- HTTP 500, 502, 503, or 504
- Temporary media-processing failure
- Temporary BigCommerce API failure

## 35.4 Non-retryable without correction

- Invalid credentials
- Missing scope
- Protected-data denial
- Invalid email
- Invalid country/province
- Duplicate ambiguous customer
- Unsupported product structure
- Invalid metafield definition
- Missing dependency mapping
- Financial mismatch
- Unknown tax mapping
- Unsupported currency
- Invalid gift-card state

## 35.5 Retry policy

Default:

```text
maximum_attempts = 5
initial_delay_seconds = 2
backoff = exponential
jitter = enabled
maximum_delay_seconds = 60
```

Before retrying a create:

1. Check mapping table.
2. Search Shopify using source ID, SKU, email, or approved external identifier.
3. Confirm whether the prior request succeeded.
4. Retry only when creation did not occur.

## 35.6 Circuit breakers

Pause a project when:

- Authentication fails
- Ten consecutive platform requests fail
- Error rate exceeds configured threshold
- Duplicate destination records are detected
- Financial reconciliation fails repeatedly
- Inventory mismatches exceed threshold
- A notification incident is detected
- Protected customer data becomes unavailable
- Storage or database durability is uncertain

---

# 36. Rate-Limit Management

## Shopify

- Read calculated query cost from every GraphQL response.
- Read available capacity and restore rate.
- Dynamically reduce concurrency.
- Never send a query above allowed cost.
- Respect input-array limits.
- Prefer bulk operations for high-volume eligible imports.
- Keep separate throttling state per project/store.

## BigCommerce

- Read rate-limit headers.
- Respect endpoint-specific concurrency.
- Apply token-bucket or leaky-bucket throttling.
- Back off before reaching zero remaining requests.
- Use pagination and batch endpoints where supported.
- Store checkpoints after each successful page.

---

# 37. Logging and Audit

## 37.1 Structured log event

```json
{
  "timestamp": "2026-06-16T10:30:00Z",
  "level": "INFO",
  "project_id": "uuid",
  "run_id": "uuid",
  "job_id": "uuid",
  "entity_type": "product",
  "source_id": "456",
  "destination_id": "gid://shopify/Product/789",
  "operation": "create",
  "step": "shopify_mutation",
  "status": "SUCCESS",
  "attempt": 1,
  "duration_ms": 640,
  "payload_hash": "sha256:...",
  "request_id": "masked"
}
```

## 37.2 Do not log

- API tokens
- Passwords
- Customer access codes
- Full email addresses
- Full phone numbers
- Complete addresses
- Card data
- CVV
- Complete gift-card codes
- Unredacted financial gateway payloads

## 37.3 Reports

### Success report
- Entity
- Source ID
- Destination ID
- Operation
- Source hash
- Destination hash
- Verification result
- Completed time

### Failure report
- Entity
- Source ID
- Destination ID
- Failed step
- Error type
- Error code
- Safe message
- Attempts
- Retryable
- Manual action

### Partial-success report
Example:

```text
Product created
Variants created
Four of five images created
One media item failed
Final status: PARTIAL_SUCCESS
```

### Manual-review report
- Conflict type
- Source summary
- Possible destination matches
- Recommended action
- User decision
- Resolution time

## 37.4 Audit events

Record:

- Credential added or replaced
- Connection validated
- Scope changed
- Module selected
- Dependency override
- Mapping changed
- Approval granted
- Migration started, paused, resumed, cancelled
- Retry executed
- Financial operation executed
- Report downloaded
- Project archived

---

# 38. Verification and Reconciliation

A successful API response is not final verification.

## 38.1 Read-back verification

For each migrated record:

1. Read destination data.
2. Convert it to a canonical comparison shape.
3. Compare approved fields.
4. Classify every difference.
5. Mark verified only when required fields match.

## 38.2 Difference classifications

```text
MATCH
EXPECTED_TRANSFORMATION
EXPECTED_EXCLUSION
WARNING
MISMATCH
BLOCKING_MISMATCH
```

## 38.3 Module checks

### Products
- Count
- Variants
- SKU
- Price
- Compare-at price
- Cost
- Barcode
- Weight
- Vendor
- Collections
- Media
- Metafields
- SEO
- Status

### Collections
- Count
- Product membership
- Parent metadata
- Navigation
- SEO
- Redirect

### Customers
- Count
- Identity mapping
- Contact data
- Addresses
- Default address
- Group tags
- Consent
- Tax
- Store credit
- Custom fields

### Orders
- Count
- Original number
- Customer
- Lines
- Quantity
- Prices
- Discounts
- Shipping
- Fees
- Taxes
- Total
- Transactions
- Fulfillments
- Refunds

### Inventory
- SKU
- Location
- Quantity

## 38.4 Reconciliation formula

```text
Eligible source records
=
Verified destination records
+ Approved exclusions
+ Approved manual resolutions
```

No blocking failures may remain.

---

# 39. UI Information Architecture

## 39.1 Global shell

Use shadcn/ui:

- Sidebar
- Breadcrumb
- Command menu
- User menu
- Project switcher
- Notification center
- Environment badge
- Global search

## 39.2 Screens

### Projects
- Card or table view
- Status
- Progress
- Last activity
- Owner
- Launch date
- Create project button

### Project overview
- Connection health
- Selected modules
- Audit summary
- Current run
- Blocking issues
- Counts
- Recent activity

### Connections
- BigCommerce form
- Shopify connection
- Scope matrix
- Validation details
- Revalidate action
- Secret rotation

### Modules
- Selectable cards
- Dependency warnings
- Hard/recommended labels
- Cost/volume estimate
- Scope status
- Plan limitation alerts

### Source audit
- Counts by module
- Feature discovery
- Duplicate summary
- Unsupported structures
- Custom fields
- Download audit report

### Mapping center
- Source field
- Sample source values
- Destination field
- Mapping type
- Transformer
- Display location
- Status
- Approval

### Data preview
- Source
- Normalized
- Shopify payload
- Expected destination
- Warnings

### Validation issues
- Filters
- Severity
- Module
- Error code
- Bulk resolution
- Manual review drawer

### Run configuration
- Run type
- Modules
- Filter/sample
- Batch size
- Concurrency
- Notification protection
- Dry run
- Approval checklist

### Live run monitor
- Overall progress
- Module progress
- Throughput
- Success/failure/retry
- API throttle
- Worker status
- Pause/resume/cancel

### Entity explorer
- Search by source ID, destination ID, SKU, email hash, order number
- Timeline of operations
- Raw/normalized/destination comparison
- Retry operation
- Manual resolution

### Errors and retries
- Retryable
- Permanent
- Manual review
- Retry selected
- Export report

### Reconciliation
- Source/destination counts
- Value differences
- Financial totals
- Inventory differences
- Sign-off controls

### Reports
- Audit
- Mapping
- Success
- Failure
- Manual review
- Delta
- Reconciliation
- Final archive

## 39.3 shadcn/ui components

Use:

- Card
- Table
- Data table with TanStack Table
- Tabs
- Accordion
- Alert
- Badge
- Button
- Dialog
- Sheet
- Drawer
- Dropdown Menu
- Tooltip
- Progress
- Skeleton
- Command
- Select
- Checkbox
- Radio Group
- Form
- Input
- Textarea
- Switch
- Calendar
- Popover
- Breadcrumb
- Sidebar
- Pagination
- Chart
- Toast/Sonner

Keep the UI light, clean, and data-focused. Avoid decorative gradients and excessive animation.

---

# 40. Backend API Design

Suggested endpoints:

```text
POST   /api/projects
GET    /api/projects
GET    /api/projects/{project_id}
PATCH  /api/projects/{project_id}

POST   /api/projects/{project_id}/connections/bigcommerce
POST   /api/projects/{project_id}/connections/shopify
POST   /api/projects/{project_id}/connections/{connection_id}/validate
GET    /api/projects/{project_id}/capabilities

GET    /api/projects/{project_id}/modules
PUT    /api/projects/{project_id}/modules
GET    /api/projects/{project_id}/dependencies

POST   /api/projects/{project_id}/audits
GET    /api/projects/{project_id}/audits/{audit_id}
GET    /api/projects/{project_id}/audit-summary

GET    /api/projects/{project_id}/mappings
PUT    /api/projects/{project_id}/mappings/{mapping_id}
POST   /api/projects/{project_id}/mappings/validate
POST   /api/projects/{project_id}/mappings/approve

POST   /api/projects/{project_id}/runs
GET    /api/projects/{project_id}/runs
GET    /api/projects/{project_id}/runs/{run_id}
POST   /api/projects/{project_id}/runs/{run_id}/pause
POST   /api/projects/{project_id}/runs/{run_id}/resume
POST   /api/projects/{project_id}/runs/{run_id}/cancel

GET    /api/projects/{project_id}/items
GET    /api/projects/{project_id}/items/{item_id}
POST   /api/projects/{project_id}/items/{item_id}/retry
POST   /api/projects/{project_id}/items/bulk-retry

GET    /api/projects/{project_id}/errors
PATCH  /api/projects/{project_id}/errors/{error_id}

POST   /api/projects/{project_id}/reconciliation
GET    /api/projects/{project_id}/reconciliation/{id}

GET    /api/projects/{project_id}/reports
POST   /api/projects/{project_id}/reports/{report_type}
GET    /api/projects/{project_id}/artifacts/{artifact_id}/download

GET    /api/projects/{project_id}/events/stream
```

Use pagination for all potentially large endpoints.

---

# 41. Security Requirements

## 41.1 Credentials

- Encrypt tokens at rest.
- Never return complete tokens to the frontend after save.
- Use token fingerprints for identification.
- Rotate credentials.
- Maintain access audit logs.
- Revoke source and destination tokens after the project retention period.

## 41.2 Customer and order data

- Treat customer and order data as protected data.
- Encrypt object-storage buckets.
- Use private buckets.
- Use short-lived signed download URLs.
- Mask PII in logs and list screens.
- Restrict raw-data downloads by role.
- Apply configurable retention.
- Support project data deletion.
- Do not use production PII in automated unit-test fixtures.

## 41.3 Application

- HTTPS
- Secure cookies
- CSRF protection where relevant
- Strong session handling
- RBAC
- Rate limiting
- Input validation
- Content Security Policy
- Dependency scanning
- Secret scanning
- Database backups
- Audit logs
- No credentials in client-side JavaScript

---

# 42. Testing Strategy

## 42.1 Unit tests

- Field transformers
- Money calculations
- Date conversion
- Address normalization
- Dependency resolver
- Mapping registry
- Hashing
- Retry classification
- Idempotency keys
- Status mapping
- Notification flags

## 42.2 Connector tests

Use mocked BigCommerce and Shopify responses for:

- Pagination
- Rate limits
- 401/403
- 429
- 5xx
- GraphQL top-level errors
- GraphQL user errors
- Partial responses
- Bulk operation failures

## 42.3 Integration tests

Use development stores:

- Create and verify sample products
- Create collections
- Upload media
- Set inventory
- Create customers silently
- Create historical orders without notifications
- Apply store credit with a controlled test account
- Create gift cards without notification
- Import fulfillments and refunds

## 42.4 Migration test matrix

Include:

- Simple product
- Multi-variant product
- Product modifiers
- Complex rule
- Multiple categories
- Deep category tree
- Multiple images
- Digital product
- Zero inventory
- Multi-location inventory
- Customer with one address
- Customer with multiple addresses
- Duplicate email
- Existing Shopify customer
- Customer group
- Store credit
- Guest order
- Registered order
- Deleted product line
- Multiple discounts
- Partial fulfillment
- Partial refund
- Gift-card payment
- Multi-currency order
- Invalid address
- Failed image
- API throttle

## 42.5 Notification test

Before every production run:

1. Use internal test email and phone.
2. Run customer, order, fulfillment, credit, and gift-card tests.
3. Check Shopify notifications.
4. Check connected marketing platforms.
5. Confirm no customer message was sent.
6. Save approval result.

---

# 43. Production Run Controls

Required checklist:

- Connections valid
- Required scopes available
- Protected data available
- Mapping version approved
- Blocking validation issues zero
- Notification safety approved
- Source snapshot completed
- Destination snapshot completed for updates
- Dependency modules complete
- Test run approved
- Backups complete
- Run owner assigned
- Pause/rollback plan approved

Production run stages:

```text
Stage 1: small representative batch
Stage 2: medium batch
Stage 3: larger batch
Stage 4: remaining records
```

Require review between stages.

---

# 44. Rollback and Compensation

## New records

Delete only records:

- Created by the selected migration run
- With no dependent live transactions
- Confirmed safe to delete

## Existing records

Restore only migration-owned changes from destination snapshots.

## Financial operations

Use compensating entries:

- Store-credit debit/credit
- Gift-card adjustment
- Refund correction where platform rules permit

Never assume deleting a record reverses a financial operation.

## Orders

Historical order rollback may be limited. Treat production order import as an approved irreversible operation unless a tested deletion strategy is available.

---

# 45. MVP Delivery Phases

## Phase 1: Foundation

- Authentication and roles
- Project management
- Connection storage
- BigCommerce validation
- Shopify validation
- Module selection
- Dependency engine
- PostgreSQL schema
- Celery worker
- Structured logs

## Phase 2: Audit and mapping

- Source audit
- Raw export
- Object storage
- Canonical models
- Mapping center
- Validation center
- Dry-run preview

## Phase 3: Catalog migration

- Brands
- Categories/collections
- Products
- Variants
- Media
- Inventory
- Verification and reports

## Phase 4: Customer migration

- Customers
- Addresses
- Groups
- Metafields
- Consent handling
- Store credit
- Notification protection

## Phase 5: Order migration

- Orders
- Lines
- Discounts
- Transactions
- Fulfillments
- Refunds
- Financial reconciliation

## Phase 6: Content and SEO

- Pages
- Blogs
- Articles
- Navigation
- Redirects

## Phase 7: Advanced behavior

- Coupons
- Promotions
- Price lists
- B2B catalogs
- Third-party connectors
- Gift cards
- Reviews and loyalty connectors

---

# 46. Acceptance Criteria

The platform is production-ready when:

- Multiple projects can run without data leakage.
- Connection validation detects missing scopes and capabilities.
- Module dependencies are automatically resolved.
- Raw exports are immutable and hash-verified.
- Every migrated entity has a source-to-destination mapping.
- Jobs resume after worker or server interruption.
- Repeated jobs do not create duplicates.
- Transient errors retry safely.
- Permanent errors are visible and exportable.
- Customer notifications remain suppressed.
- Financial operations use ledgers and idempotency.
- Read-back verification works.
- Reconciliation reports prove source-to-destination coverage.
- All blocking failures can be resolved or approved as exclusions.
- Credentials and PII are encrypted and access-controlled.
- Final reports can be downloaded as CSV/JSON/Markdown.

---

# 47. Cursor AI Implementation Rules

Use these instructions while building the application.

## Before coding

1. Read this entire specification.
2. Prepare a short task TODO.
3. Identify affected frontend, backend, worker, database, and connector modules.
4. Identify unclear requirements.
5. Ask a focused question when a requirement materially changes data integrity or architecture.
6. Do not guess financial, tax, consent, customer-matching, or destructive-operation rules.

## Development behavior

- Use production-ready code.
- Avoid overengineering.
- Keep modules small and explicit.
- Reuse existing utilities before adding abstractions.
- Use strict TypeScript.
- Use Pydantic models for backend input/output.
- Use migrations for all database changes.
- Keep platform connectors separate from migration logic.
- Keep source extraction separate from destination loading.
- Preserve raw data.
- Make every worker task idempotent.
- Add structured error handling.
- Never swallow exceptions.
- Never log credentials or full PII.
- Do not send customer notifications.
- Use `Decimal` for money.
- Add tests for every transformer and financial calculation.
- Do not produce a long completion summary unless requested.

## Required implementation order

```text
Project model
→ Credentials and validation
→ Module registry and dependency engine
→ Audit/export
→ Canonical models
→ Mapping engine
→ Validation
→ Job engine
→ Catalog migration
→ Customer migration
→ Order migration
→ Verification/reconciliation
```

## Definition of done for each task

- Code complete
- Database migration included
- API schema updated
- UI states handled
- Loading, empty, success, and error states included
- Permission checks included
- Logs included
- Retry behavior included where relevant
- Tests included
- No notification side effects
- Documentation updated

---

# 48. Suggested Repository Structure

```text
migration-platform/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   │   ├── projects/
│   │   │   │   ├── connections/
│   │   │   │   ├── modules/
│   │   │   │   ├── audits/
│   │   │   │   ├── mappings/
│   │   │   │   ├── runs/
│   │   │   │   ├── errors/
│   │   │   │   └── reports/
│   │   │   ├── hooks/
│   │   │   ├── lib/
│   │   │   └── types/
│   │   └── package.json
│   └── api/
│       ├── app/
│       │   ├── api/
│       │   ├── core/
│       │   ├── connectors/
│       │   │   ├── bigcommerce/
│       │   │   └── shopify/
│       │   ├── migrations/
│       │   │   ├── catalog/
│       │   │   ├── customers/
│       │   │   ├── orders/
│       │   │   ├── content/
│       │   │   └── shared/
│       │   ├── models/
│       │   ├── schemas/
│       │   ├── repositories/
│       │   ├── services/
│       │   ├── workers/
│       │   ├── reports/
│       │   └── tests/
│       ├── alembic/
│       └── pyproject.toml
├── packages/
│   ├── api-contract/
│   └── shared-config/
├── infrastructure/
│   ├── docker/
│   ├── compose/
│   └── deployment/
├── docs/
└── README.md
```

---

# 49. Important Platform Constraints to Keep Configurable

Do not hardcode limits or assumptions that can change.

Create a capability registry for:

- Shopify API version
- Shopify access scopes
- Shopify plan features
- Product option and variant limits
- Bulk operation concurrency and file limits
- GraphQL input limits
- Protected customer-data availability
- BigCommerce rate limits
- BigCommerce multi-storefront behavior
- Supported currencies
- Available locations
- Supported gift-card operations
- B2B availability

Store the observed capability snapshot with every migration run.

---

# 50. Final Recommended Build Approach

Build a controlled internal migration platform, not a single-use script.

The first release should focus on:

1. Projects
2. Secure connections
3. Capability validation
4. Module dependency selection
5. Immutable exports
6. Canonical data models
7. Mapping and validation
8. Resumable worker jobs
9. Catalog migration
10. Customer migration
11. Order migration
12. Read-back verification
13. Reconciliation reports

Do not start with every advanced connector. Build the core migration engine so reviews, loyalty, subscriptions, and other platforms can be added later without changing the project, run, mapping, error, and reporting architecture.

---

# 51. Official Documentation Notes

During implementation, verify every mutation, field, access scope, API limit, and version against the current official documentation. The platform should pin a stable Shopify API version per project and store the API version returned by Shopify. API capabilities must be validated dynamically because platform limits and fields change over time.

Primary documentation families:

- Shopify GraphQL Admin API
- Shopify API versioning and limits
- Shopify bulk operations
- Shopify protected customer data
- Shopify app distribution and access scopes
- BigCommerce REST Management APIs
- BigCommerce Catalog, Customers, Orders, Inventory, and Content APIs
- shadcn/ui component documentation
- FastAPI documentation
