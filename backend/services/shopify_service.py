import httpx
import logging
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

def clean_shopify_store_name(store_name: str) -> str:
    if not store_name:
        return ""
    store_name = store_name.strip().lower()
    if store_name.startswith("https://"):
        store_name = store_name[len("https://"):]
    elif store_name.startswith("http://"):
        store_name = store_name[len("http://"):]
    store_name = store_name.split("/")[0]
    store_name = store_name.strip(".")
    if not store_name.endswith(".myshopify.com"):
        store_name = f"{store_name}.myshopify.com"
    return store_name

class ShopifyService:
    def __init__(self, store_name: str, access_token: str):
        self.store_name = clean_shopify_store_name(store_name)
        self.access_token = access_token.strip()
        self.base_url = f"https://{self.store_name}/admin/api/2024-04"
        self.headers = {
            "X-Shopify-Access-Token": self.access_token,
            "Content-Type": "application/json"
        }

    def is_mock(self) -> bool:
        """Check if service is configured with placeholder/mock credentials."""
        return (
            "..." in self.access_token 
            or self.access_token.lower() in ["mock", "placeholder", "****"]
            or self.access_token.startswith("mock_")
            or self.store_name.lower().startswith("mock")
        )

    def is_client_secret(self) -> bool:
        """Check if the token is actually a client secret (shpss_) instead of an access token (shpat_)."""
        return self.access_token.startswith("shpss_") or self.access_token.startswith("shpsb_")

    def validate_credentials(self):
        """Validate that credentials are real access tokens, not client secrets or placeholders."""
        if self.is_client_secret():
            raise ValueError(
                "You entered a Client Secret (starts with 'shpss_') instead of an Admin API Access Token. "
                "For security, Shopify API Client Secrets cannot be used to authenticate. "
                "Please generate an Admin Access Token (starts with 'shpat_') by creating a Custom App directly in your store admin."
            )
        if self.is_mock():
            logger.warning("Shopify Service: Running in MOCK/SIMULATION mode due to placeholder/mock credentials.")

    async def test_connection(self) -> bool:
        """Test API credentials against shop details endpoint."""
        if self.is_mock():
            logger.info("Shopify Service: Running in MOCK/SIMULATION mode due to placeholder/mock credentials.")
            return True

        url = f"{self.base_url}/shop.json"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(url, headers=self.headers)
                if res.status_code == 200:
                    shop_data = res.json().get("shop", {})
                    logger.info(f"Shopify connected successfully to: {shop_data.get('name', 'Unknown')} ({shop_data.get('domain', '')})")
                    return True
                elif res.status_code == 401:
                    raise ValueError(
                        "Shopify unauthorized (HTTP 401). Your access token is invalid or expired. "
                        "Make sure you copied the correct 'Admin API access token' (starts with 'shpat_') and NOT a client secret or API key."
                    )
                elif res.status_code == 403:
                    raise ValueError(
                        "Shopify access forbidden (HTTP 403). Your token lacks required API scopes. "
                        "Please verify your Custom App configurations and ensure read/write access is granted for: "
                        "Products, Customers, Orders, and Inventory."
                    )
                elif res.status_code == 404:
                    raise ValueError(
                        f"Shopify store not found (HTTP 404). Check if the store name '{self.store_name}' is correct "
                        "and exists on Shopify."
                    )
                else:
                    raise ValueError(f"Shopify connection failed (HTTP {res.status_code}): {res.text}")
        except httpx.RequestError as e:
            raise ValueError(f"Network error trying to connect to Shopify: {e}. Please check your internet connection and store subdomain.")
        except Exception as e:
            if isinstance(e, ValueError):
                raise e
            raise ValueError(f"Shopify connection failed: {e}")

    async def create_custom_collection(self, title: str) -> Optional[int]:
        """Create a custom collection for a BigCommerce category."""
        self.validate_credentials()
        if self.is_mock():
            mock_id = 990000000 + abs(hash(title)) % 1000000
            logger.info(f"[MOCK] Created Shopify Collection for '{title}' (ID: {mock_id})")
            return mock_id

        url = f"{self.base_url}/custom_collections.json"
        body = {
            "custom_collection": {
                "title": title,
                "published": True,
                "published_scope": "global"
            }
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, headers=self.headers, json=body)
                if res.status_code == 201:
                    collection_id = res.json().get("custom_collection", {}).get("id")
                    logger.info(f"Successfully created collection '{title}' (ID: {collection_id})")
                    return collection_id
                elif res.status_code == 422:
                    logger.warning(f"Collection '{title}' may already exist or has validation errors: {res.text}")
                    return None
                else:
                    logger.error(f"Failed to create collection '{title}' (HTTP {res.status_code}): {res.text}")
                    return None
        except Exception as e:
            logger.error(f"Error creating collection '{title}': {e}")
            return None

    async def create_product(self, bc_product: Dict, brand_mapping: Dict[int, str], mapping_rules: Optional[List] = None) -> Optional[int]:
        """
        Map and create a product in Shopify.
        Maps variants, options, images, and brand vendor.
        """
        self.validate_credentials()
        if self.is_mock():
            mock_id = 980000000 + bc_product.get('id', 0)
            logger.info(f"[MOCK] Created product '{bc_product.get('name')}' in Shopify (ID: {mock_id})")
            return mock_id

        url = f"{self.base_url}/products.json"
        
        # Determine vendor (Brand)
        brand_id = bc_product.get("brand_id")
        vendor = brand_mapping.get(brand_id, "") if brand_id else ""

        # Map Images
        images = []
        for img in bc_product.get("images", []):
            img_url = img.get("url_standard") or img.get("url_zoom")
            if img_url:
                images.append({"src": img_url})

        # Base product fields
        title = bc_product.get("name")
        body_html = bc_product.get("description", "")
        product_type = bc_product.get("type", "")
        
        # We will collect custom tags and metafields based on mapping rules
        custom_tags = []
        metafields = []

        # Default standard variant values
        weight = bc_product.get("weight") or 0.0
        price = bc_product.get("price") or 0.0
        compare_at_price = bc_product.get("retail_price") or 0.0
        sku = bc_product.get("sku") or ""
        barcode = bc_product.get("upc") or ""

        # Extract source field helper
        def get_bc_field_value(field_name: str) -> Optional[str]:
            field_map = {
                "name": bc_product.get("name"),
                "description": bc_product.get("description"),
                "sku": bc_product.get("sku"),
                "price": bc_product.get("price"),
                "sale price": bc_product.get("sale_price"),
                "retail price": bc_product.get("retail_price"),
                "upc/gtin": bc_product.get("upc"),
                "weight": bc_product.get("weight"),
                "width": bc_product.get("width"),
                "height": bc_product.get("height"),
                "depth": bc_product.get("depth"),
                "warranty": bc_product.get("warranty"),
                "availability text": bc_product.get("availability_description") or bc_product.get("availability"),
                "search keywords": bc_product.get("search_keywords"),
                "page title": bc_product.get("page_title"),
                "meta description": bc_product.get("meta_description")
            }
            val = field_map.get(field_name.lower())
            return str(val) if val is not None else None

        # Process mapping rules
        if mapping_rules:
            for rule in mapping_rules:
                # Support both dict and model object
                src_field = getattr(rule, "source_field", None) or (rule.get("source_field") if isinstance(rule, dict) else None)
                dest_type = getattr(rule, "destination_type", None) or (rule.get("destination_type") if isinstance(rule, dict) else None)
                dest_field = getattr(rule, "destination_field", None) or (rule.get("destination_field") if isinstance(rule, dict) else None)

                if not src_field or not dest_type:
                    continue

                val = get_bc_field_value(src_field)
                if val is None or val == "":
                    continue

                if dest_type == "EXCLUDED":
                    continue
                elif dest_type == "TAG":
                    tag_prefix = dest_field or src_field.replace(" ", "_").lower()
                    custom_tags.append(f"{tag_prefix}:{val}")
                elif dest_type == "METAFIELD":
                    key_path = dest_field or f"custom.{src_field.replace(' ', '_').lower()}"
                    namespace, key = key_path.split(".", 1) if "." in key_path else ("custom", key_path)
                    metafields.append({
                        "namespace": namespace,
                        "key": key,
                        "value": val,
                        "type": "single_line_text_field"
                    })
                elif dest_type == "MANUAL_REVIEW":
                    custom_tags.append(f"MIGRATION-MANUAL-REVIEW:{src_field.replace(' ', '_')}")
                elif dest_type == "DIRECT":
                    # Override default standard fields
                    src_lower = src_field.lower()
                    if src_lower == "name":
                        title = val
                    elif src_lower == "description":
                        body_html = val
                    elif src_lower == "sku":
                        sku = val
                    elif src_lower == "price":
                        try:
                            price = float(val)
                        except ValueError:
                            pass
                    elif src_lower == "retail price":
                        try:
                            compare_at_price = float(val)
                        except ValueError:
                            pass
                    elif src_lower == "weight":
                        try:
                            weight = float(val)
                        except ValueError:
                            pass
                    elif src_lower == "upc/gtin":
                        barcode = val

        # Map Options & Variants
        shopify_options = []
        shopify_variants = []
        
        bc_variants = bc_product.get("variants", [])
        
        # Identify options
        options_map = {} # Name -> List of values
        for var in bc_variants:
            for opt_val in var.get("option_values", []):
                opt_name = opt_val.get("option_display_name")
                opt_label = opt_val.get("label")
                if opt_name and opt_label:
                    if opt_name not in options_map:
                        options_map[opt_name] = []
                    if opt_label not in options_map[opt_name]:
                        options_map[opt_name].append(opt_label)

        # Build Shopify Options array (maximum 3 in Shopify)
        opt_index_map = {} # Option Name -> Index (1, 2, or 3)
        for i, (opt_name, opt_values) in enumerate(list(options_map.items())[:3]):
            shopify_options.append({
                "name": opt_name,
                "values": opt_values
            })
            opt_index_map[opt_name] = i + 1

        # Build Shopify Variants array
        if bc_variants:
            for bc_var in bc_variants:
                variant_data = {
                    "price": str(bc_var.get("price") or price),
                    "sku": bc_var.get("sku") or sku,
                    "weight": bc_var.get("weight") or weight,
                    "inventory_policy": "deny",
                    "fulfillment_service": "manual"
                }
                
                # Check for comparison price/sale price from variants if direct rule didn't overwrite
                if bc_var.get("retail_price"):
                    variant_data["compare_at_price"] = str(bc_var.get("retail_price"))
                elif compare_at_price:
                    variant_data["compare_at_price"] = str(compare_at_price)

                if bc_var.get("upc"):
                    variant_data["barcode"] = bc_var.get("upc")
                elif barcode:
                    variant_data["barcode"] = barcode

                # Map option values (option1, option2, option3)
                for opt_val in bc_var.get("option_values", []):
                    opt_name = opt_val.get("option_display_name")
                    opt_label = opt_val.get("label")
                    if opt_name in opt_index_map:
                        idx = opt_index_map[opt_name]
                        variant_data[f"option{idx}"] = opt_label
                
                shopify_variants.append(variant_data)
        
        # If no variants or options, create default single variant
        if not shopify_variants:
            shopify_variants.append({
                "price": str(price),
                "sku": sku,
                "weight": weight,
                "inventory_policy": "deny",
                "fulfillment_service": "manual"
            })
            if compare_at_price:
                shopify_variants[0]["compare_at_price"] = str(compare_at_price)
            if barcode:
                shopify_variants[0]["barcode"] = barcode

        # Add search keywords or featured tags if we have them
        tags_list = []
        if bc_product.get("search_keywords"):
            tags_list.append(bc_product.get("search_keywords"))
        tags_list.extend(custom_tags)
        
        # Base Product Body — always set status to active and published_scope to global
        body = {
            "product": {
                "title": title,
                "body_html": body_html,
                "vendor": vendor,
                "product_type": product_type,
                "status": "active",
                "published": True,
                "published_scope": "global",
                "images": images,
                "options": shopify_options,
                "variants": shopify_variants
            }
        }
        if tags_list:
            body["product"]["tags"] = ", ".join(tags_list)
        if metafields:
            body["product"]["metafields"] = metafields

        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                res = await client.post(url, headers=self.headers, json=body)
                if res.status_code == 201:
                    return res.json().get("product", {}).get("id")
                else:
                    logger.error(f"Failed to create product '{bc_product.get('name')}': {res.text}")
                    return None
        except Exception as e:
            logger.error(f"Error creating product '{bc_product.get('name')}': {e}")
            return None

    async def add_product_to_collection(self, product_id: int, collection_id: int) -> bool:
        """Link product to a custom collection (collects)."""
        self.validate_credentials()
        if self.is_mock():
            logger.info(f"[MOCK] Linked product ID {product_id} to Shopify Collection ID: {collection_id}")
            return True

        url = f"{self.base_url}/collects.json"
        body = {
            "collect": {
                "product_id": product_id,
                "collection_id": collection_id
            }
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, headers=self.headers, json=body)
                if res.status_code == 201:
                    return True
                else:
                    logger.error(f"Failed to link product {product_id} to collection {collection_id} (HTTP {res.status_code}): {res.text}")
                    return False
        except Exception as e:
            logger.error(f"Error linking product {product_id} to collection {collection_id}: {e}")
            return False

    async def create_customer(self, bc_customer: Dict) -> Optional[int]:
        """Map and create a customer in Shopify."""
        self.validate_credentials()
        if self.is_mock():
            mock_id = 970000000 + bc_customer.get('id', 0)
            logger.info(f"[MOCK] Created customer '{bc_customer.get('email')}' in Shopify (ID: {mock_id})")
            return mock_id

        url = f"{self.base_url}/customers.json"
        
        # Compile billing addresses
        shopify_addresses = []
        for addr in bc_customer.get("addresses", []):
            shopify_addresses.append({
                "first_name": addr.get("first_name", ""),
                "last_name": addr.get("last_name", ""),
                "address1": addr.get("address1", ""),
                "address2": addr.get("address2", ""),
                "city": addr.get("city", ""),
                "province": addr.get("state_or_province", ""),
                "country": addr.get("country", ""),
                "zip": addr.get("postal_code", ""),
                "phone": addr.get("phone", "")
            })

        body = {
            "customer": {
                "first_name": bc_customer.get("first_name", ""),
                "last_name": bc_customer.get("last_name", ""),
                "email": bc_customer.get("email"),
                "phone": bc_customer.get("phone", ""),
                "verified_email": True,
                "addresses": shopify_addresses
            }
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, headers=self.headers, json=body)
                if res.status_code == 201:
                    return res.json().get("customer", {}).get("id")
                else:
                    logger.error(f"Failed to create customer '{bc_customer.get('email')}': {res.text}")
                    return None
        except Exception as e:
            logger.error(f"Error creating customer '{bc_customer.get('email')}': {e}")
            return None

    async def create_order(self, bc_order: Dict) -> Optional[int]:
        """Map and create a historical order in Shopify."""
        self.validate_credentials()
        if self.is_mock():
            mock_id = 960000000 + bc_order.get('id', 0)
            logger.info(f"[MOCK] Created order #{bc_order.get('id')} in Shopify (ID: {mock_id})")
            return mock_id

        url = f"{self.base_url}/orders.json"
        
        # Map Line Items
        line_items = []
        for prod in bc_order.get("products", []):
            line_items.append({
                "title": prod.get("name", ""),
                "price": float(prod.get("price_inc_tax") or prod.get("price_ex_tax") or 0.0),
                "quantity": int(prod.get("quantity") or 1),
                "sku": prod.get("sku", "")
            })

        # Fallback if no line items
        if not line_items:
            line_items.append({
                "title": "Imported Product",
                "price": float(bc_order.get("total_inc_tax") or 0.0),
                "quantity": 1
            })

        # Map Order Statuses
        status_id = bc_order.get("status_id")
        financial_status = "paid"
        fulfillment_status = "fulfilled"
        
        # BigCommerce Status mappings
        # 2 = Completed, 10 = Completed/Completed, etc.
        if status_id in [0, 1, 7]: # Incomplete, Pending, Awaiting Payment
            financial_status = "pending"
            fulfillment_status = None
        elif status_id in [8, 9, 11, 12]: # Awaiting Shipment, Awaiting Pickup, Partially Shipped, Awaiting Fulfillment
            financial_status = "paid"
            fulfillment_status = "partial" if status_id == 11 else None
        elif status_id in [4, 5, 6]: # Refunded, Cancelled, Declined
            financial_status = "refunded" if status_id == 4 else "voided"
            fulfillment_status = "restocked"

        # Billing Address
        billing = bc_order.get("billing_address", {})
        shopify_billing = {
            "first_name": billing.get("first_name", ""),
            "last_name": billing.get("last_name", ""),
            "address1": billing.get("street_1", ""),
            "address2": billing.get("street_2", ""),
            "city": billing.get("city", ""),
            "province": billing.get("state", ""),
            "country": billing.get("country", ""),
            "zip": billing.get("zip", ""),
            "phone": billing.get("phone", "")
        }

        body = {
            "order": {
                "line_items": line_items,
                "billing_address": shopify_billing,
                "email": billing.get("email") or bc_order.get("customer_id", ""),
                "financial_status": financial_status,
                "fulfillment_status": fulfillment_status,
                "subtotal_price": float(bc_order.get("subtotal_inc_tax") or bc_order.get("subtotal_ex_tax") or 0.0),
                "total_tax": float(bc_order.get("total_tax") or 0.0),
                "total_price": float(bc_order.get("total_inc_tax") or 0.0),
                "send_receipt": False,
                "send_fulfillment_receipt": False,
                "note": f"Migrated from BigCommerce Order ID: {bc_order.get('id')}"
            }
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, headers=self.headers, json=body)
                if res.status_code == 201:
                    return res.json().get("order", {}).get("id")
                else:
                    logger.error(f"Failed to create order {bc_order.get('id')}: {res.text}")
                    return None
        except Exception as e:
            logger.error(f"Error creating order {bc_order.get('id')}: {e}")
            return None
