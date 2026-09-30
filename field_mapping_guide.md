# 🗺️ Beginner's Guide: BigCommerce → Shopify Product Field Mapping

## 1. What is Product Field Mapping?

When you migrate a store from **BigCommerce** to **Shopify**, you are moving a database of products. The problem is that BigCommerce and Shopify speak different languages. They store product information differently.

For example:

* BigCommerce calls the product name **"Name"**, but Shopify calls it **"title"**.
* BigCommerce calls the product description **"Description"**, but Shopify calls it **"body_html"**.

**Product Field Mapping** is the bridge that translates fields from BigCommerce to Shopify. It tells the migration program:
> *"When you read field **X** from BigCommerce, put it in location **Y** in Shopify."*

---

## 2. The 5 Mapping Rules (Destination Types)

Not all fields fit cleanly into standard Shopify fields. To handle this, the platform provides **5 mapping options**.

### 1️⃣ Direct Field Mapping (`DIRECT`)

* **When to use:** When Shopify has a standard, built-in field that matches the BigCommerce field.
* **How it works:** Maps directly one-to-one.
* **Examples:**
  * BigCommerce `"Name"` ➡️ Shopify `"title"`
  * BigCommerce `"Description"` ➡️ Shopify `"body_html"`
  * BigCommerce `"Brand"` ➡️ Shopify `"vendor"`
  * BigCommerce `"Price"` ➡️ Shopify `"price"`

---

### 2️⃣ Shopify Metafield (`METAFIELD`)

* **When to use:** When BigCommerce has information that Shopify has **no standard field** for (like product dimensions or warranty info).
* **How it works:** Shopify lets you create custom fields called **Metafields**. A metafield is stored inside a namespace and key format, like `namespace.key` (most commonly `custom.fieldname`).
* **Examples:**
  * BigCommerce `"Warranty"` ➡️ Shopify `custom.warranty`
  * BigCommerce `"Width"` ➡️ Shopify `custom.width`
  * BigCommerce `"Height"` ➡️ Shopify `custom.height`

---

### 3️⃣ Shopify Tag (`TAG`)

* **When to use:** When you want a value to become search-friendly tags on the product page.
* **How it works:** Converted into simple tags attached to the product, often prefixed by the field name so you know where it came from.
* **Examples:**
  * BigCommerce `"Search Keywords"` (e.g., `"running shoes, sport, nike"`) ➡️ Shopify Tags: `"running shoes"`, `"sport"`, `"nike"`.
  * Can also map like `prefix:value` (e.g., `brand:nike`).

---

### 4️⃣ Exclude Field (`EXCLUDED`)

* **When to use:** When you do **not** want to migrate a particular piece of data to Shopify.
* **How it works:** The migration engine reads the field but ignores it during payload construction.
* **Examples:**
  * View Count (e.g., `"This product was viewed 140 times"` - which is irrelevant for the new Shopify store).
  * Internal legacy notes or old database IDs.

---

### 5️⃣ Flag for Manual Review (`MANUAL_REVIEW`)

* **When to use:** When a field contains complex rules (like custom pricing rules or nested options) that automated scripts cannot safely convert without human verification.
* **How it works:** The migration engine tags the product in Shopify with a special flag (e.g., `MIGRATION-MANUAL-REVIEW:FieldName`) so a developer or store manager can check it manually after the import completes.
* **Examples:**
  * Complex bulk pricing tables or dynamic modifiers.

---

## 3. How the Data Flows (The Big Picture)

Here is a visual diagram showing how a single product flows through the mapping registry during migration:

```mermaid
graph TD
    A[BigCommerce Raw Product Data] -->|Extract & Normalize| B(Canonical Product Model)
    B --> C{Read Mapping Registry Rules}
    
    C -->|Rule: DIRECT| D[Standard Shopify Field Payload]
    C -->|Rule: METAFIELD| E[Shopify Metafields List]
    C -->|Rule: TAG| F[Shopify Product Tags]
    C -->|Rule: EXCLUDED| G[Ignored / Dropped]
    C -->|Rule: MANUAL_REVIEW| H[Add Review Tag to Product]
    
    D --> I[Combine into Final Shopify GraphQL Payload]
    E --> I
    F --> I
    H --> I
    
    I -->|Run Mutation| J[Shopify Store Live Product]
```

---

## 4. How the Code Works (Under the Hood)

Let's look at how this is implemented in your project's codebase.

### A. The Database Table (`mapping_rules`)

Every mapping rule is saved in the database. In [backend/models.py](file:///d:/biggcommerce/backend/models.py#L83-L99), the table is defined as **`MappingRuleModel`**:

```python
class MappingRuleModel(Base):
    __tablename__ = "mapping_rules"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), index=True)
    entity_type = Column(String)       # Always "product" for this module
    source_field = Column(String)      # e.g., "Warranty"
    destination_type = Column(String)  # DIRECT, TAG, METAFIELD, EXCLUDED, MANUAL_REVIEW
    destination_field = Column(String) # e.g., "custom.warranty"
    mapping_status = Column(String)    # "approved" or "pending"
```

---

### B. The Default Mapping Rules

When a new project is created, the system pre-populates it with standard mapping rules. These are defined in [backend/main.py](file:///d:/biggcommerce/backend/main.py#L495-L514):

```python
DEFAULT_PRODUCT_MAPPINGS = [
    {"entity_type": "product", "source_field": "Name", "destination_type": "DIRECT", "destination_field": "title", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Description", "destination_type": "DIRECT", "destination_field": "body_html", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Brand", "destination_type": "DIRECT", "destination_field": "vendor", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Width", "destination_type": "METAFIELD", "destination_field": "custom.width", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Search Keywords", "destination_type": "TAG", "destination_field": "search_keywords", "mapping_status": "approved"},
    # ... and so on
]
```

---

### C. Processing Rules in the Migration Engine

When the migration job runs, the system processes these rules in [backend/services/shopify_service.py](file:///d:/biggcommerce/backend/services/shopify_service.py#L175-L232):

```python
# Extract the value from BigCommerce product
val = get_bc_field_value(src_field)

if dest_type == "EXCLUDED":
    continue  # Do nothing, skip it!

elif dest_type == "TAG":
    # Add as Tag in Shopify
    tag_prefix = dest_field or src_field.replace(" ", "_").lower()
    custom_tags.append(f"{tag_prefix}:{val}")

elif dest_type == "METAFIELD":
    # Split "custom.warranty" into namespace="custom" and key="warranty"
    namespace, key = key_path.split(".", 1) if "." in key_path else ("custom", key_path)
    metafields.append({
        "namespace": namespace,
        "key": key,
        "value": val,
        "type": "single_line_text_field"
    })

elif dest_type == "MANUAL_REVIEW":
    # Flag product for inspection later
    custom_tags.append(f"MIGRATION-MANUAL-REVIEW:{src_field.replace(' ', '_')}")

elif dest_type == "DIRECT":
    # Direct mappings overwrite variables that go straight into Shopify's root fields
    if src_lower == "name":
        title = val
    elif src_lower == "description":
        body_html = val
    # ...
```

---

## 5. Summary Cheat Sheet

| BigCommerce Field | Target Type | Destination Field / Key | How Shopify Stores It |
| :--- | :--- | :--- | :--- |
| **Name** | `DIRECT` | `title` | Converted to main Product Title |
| **Description** | `DIRECT` | `body_html` | Main Product Description |
| **Brand** | `DIRECT` | `vendor` | Brand Vendor field |
| **Warranty** | `METAFIELD` | `custom.warranty` | Custom Metafield attribute |
| **Width** | `METAFIELD` | `custom.width` | Custom Metafield attribute |
| **Search Keywords** | `TAG` | `search_keywords` | Converted to Tag filters |
| **View Count** | `EXCLUDED` | *N/A* | Skipped completely |
| **Ambiguous Option** | `MANUAL_REVIEW` | *N/A* | Tagged with `MIGRATION-MANUAL-REVIEW:OptionName` |
