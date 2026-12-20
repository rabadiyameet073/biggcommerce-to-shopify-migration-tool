import asyncio
import httpx
import logging
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

class BigCommerceService:
    def __init__(self, store_hash: str, client_id: str, access_token: str):
        self.store_hash = store_hash.strip()
        self.client_id = client_id.strip()
        self.access_token = access_token.strip()
        self.base_url = f"https://api.bigcommerce.com/stores/{self.store_hash}"
        self.headers = {
            "X-Auth-Token": self.access_token,
            "X-Auth-Client": self.client_id,
            "Accept": "application/json",
            "Content-Type": "application/json"
        }

    async def _get(self, client, url, **kwargs):
        """GET with retry when BigCommerce rate-limits (429) or has a temporary error (5xx)."""
        res = None
        for attempt in range(5):
            res = await client.get(url, **kwargs)
            if res.status_code == 429 or res.status_code >= 500:
                try:
                    wait = int(res.headers.get("X-Rate-Limit-Time-Reset-Ms", "2000")) / 1000
                except ValueError:
                    wait = 2.0
                await asyncio.sleep(min(max(wait, 1.0), 30.0))
                continue
            return res
        return res

    async def test_connection(self) -> bool:
        """Test API credentials against a lightweight catalog endpoint."""
        url = f"{self.base_url}/v3/catalog/products?limit=1"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await self._get(client, url, headers=self.headers)
                return res.status_code == 200
        except Exception as e:
            logger.error(f"BigCommerce connection failed: {e}")
            return False

    async def get_counts(self) -> Dict[str, int]:
        """Fetch item counts for dashboard summary."""
        counts = {
            "products": 0,
            "categories": 0,
            "brands": 0,
            "customers": 0,
            "orders": 0,
            "product_variants": 0,
            "inventory": 0
        }
        
        async with httpx.AsyncClient(timeout=15.0) as client:
            # 1. Products
            try:
                res = await self._get(client, f"{self.base_url}/v3/catalog/products?limit=1", headers=self.headers)
                if res.status_code == 200:
                    counts["products"] = res.json().get("meta", {}).get("pagination", {}).get("total", 0)
            except Exception as e:
                logger.error(f"Error fetching BC products count: {e}")

            # 2. Categories
            try:
                res = await self._get(client, f"{self.base_url}/v3/catalog/categories?limit=1", headers=self.headers)
                if res.status_code == 200:
                    counts["categories"] = res.json().get("meta", {}).get("pagination", {}).get("total", 0)
            except Exception as e:
                logger.error(f"Error fetching BC categories count: {e}")

            # 3. Brands
            try:
                res = await self._get(client, f"{self.base_url}/v3/catalog/brands?limit=1", headers=self.headers)
                if res.status_code == 200:
                    counts["brands"] = res.json().get("meta", {}).get("pagination", {}).get("total", 0)
            except Exception as e:
                logger.error(f"Error fetching BC brands count: {e}")

            # 4. Customers
            try:
                res = await self._get(client, f"{self.base_url}/v3/customers?limit=1", headers=self.headers)
                if res.status_code == 200:
                    counts["customers"] = res.json().get("meta", {}).get("pagination", {}).get("total", 0)
            except Exception as e:
                logger.error(f"Error fetching BC customers count: {e}")

            # 5. Orders (V2)
            try:
                res = await self._get(client, f"{self.base_url}/v2/orders/count", headers=self.headers)
                if res.status_code == 200:
                    counts["orders"] = res.json().get("count", 0)
            except Exception as e:
                logger.error(f"Error fetching BC orders count: {e}")

            # 6. Variants (for product_variants and inventory)
            try:
                res = await self._get(client, f"{self.base_url}/v3/catalog/variants?limit=1", headers=self.headers)
                if res.status_code == 200:
                    var_count = res.json().get("meta", {}).get("pagination", {}).get("total", 0)
                    counts["product_variants"] = var_count
                    counts["inventory"] = var_count
            except Exception as e:
                logger.error(f"Error fetching BC variants count: {e}")

        return counts

    async def get_categories(self) -> List[Dict]:
        """Fetch all categories from BigCommerce with pagination."""
        categories = []
        page = 1
        limit = 50
        async with httpx.AsyncClient(timeout=20.0) as client:
            while True:
                url = f"{self.base_url}/v3/catalog/categories?page={page}&limit={limit}"
                res = await self._get(client, url, headers=self.headers)
                if res.status_code != 200:
                    break
                data = res.json().get("data", [])
                if not data:
                    break
                categories.extend(data)
                if len(data) < limit:
                    break
                page += 1
        return categories

    async def get_brands(self) -> List[Dict]:
        """Fetch all brands from BigCommerce with pagination."""
        brands = []
        page = 1
        limit = 50
        async with httpx.AsyncClient(timeout=20.0) as client:
            while True:
                url = f"{self.base_url}/v3/catalog/brands?page={page}&limit={limit}"
                res = await self._get(client, url, headers=self.headers)
                if res.status_code != 200:
                    break
                data = res.json().get("data", [])
                if not data:
                    break
                brands.extend(data)
                if len(data) < limit:
                    break
                page += 1
        return brands

    async def get_products(self) -> List[Dict]:
        """Fetch all products including variants and images with pagination."""
        products = []
        page = 1
        limit = 25
        async with httpx.AsyncClient(timeout=30.0) as client:
            while True:
                # include images and variants
                url = f"{self.base_url}/v3/catalog/products?page={page}&limit={limit}&include=images,variants,custom_fields"
                res = await self._get(client, url, headers=self.headers)
                if res.status_code != 200:
                    logger.error(f"Error getting products page {page}: {res.text}")
                    break
                data = res.json().get("data", [])
                if not data:
                    break
                products.extend(data)
                if len(data) < limit:
                    break
                page += 1
        return products

    async def get_customers(self) -> List[Dict]:
        """Fetch all customers from BigCommerce V3 with pagination."""
        customers = []
        page = 1
        limit = 50
        async with httpx.AsyncClient(timeout=20.0) as client:
            while True:
                url = f"{self.base_url}/v3/customers?page={page}&limit={limit}"
                res = await self._get(client, url, headers=self.headers)
                if res.status_code != 200:
                    break
                data = res.json().get("data", [])
                if not data:
                    break
                
                # Fetch customer address details for each if they exist
                for customer in data:
                    customer_id = customer.get("id")
                    addr_res = await self._get(client, f"{self.base_url}/v3/customers/addresses?customer_id:in={customer_id}", headers=self.headers)
                    if addr_res.status_code == 200:
                        customer["addresses"] = addr_res.json().get("data", [])
                    else:
                        customer["addresses"] = []
                        
                customers.extend(data)
                if len(data) < limit:
                    break
                page += 1
        return customers

    async def get_orders(self) -> List[Dict]:
        """Fetch all orders from BigCommerce V2 with pagination."""
        orders = []
        page = 1
        limit = 50
        async with httpx.AsyncClient(timeout=20.0) as client:
            while True:
                url = f"{self.base_url}/v2/orders?page={page}&limit={limit}"
                res = await self._get(client, url, headers=self.headers)
                if res.status_code != 200:
                    break
                data = res.json()
                if not isinstance(data, list) or not data:
                    break
                
                # For each order, fetch items
                for order in data:
                    order_id = order.get("id")
                    items_res = await self._get(client, f"{self.base_url}/v2/orders/{order_id}/products", headers=self.headers)
                    if items_res.status_code == 200:
                        order["products"] = items_res.json()
                    else:
                        order["products"] = []
                        
                orders.extend(data)
                if len(data) < limit:
                    break
                page += 1
        return orders

    # ─── Paginated Preview Methods (for data browsing UI) ────────────────

    async def get_products_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of products for preview."""
        url = f"{self.base_url}/v3/catalog/products?page={page}&limit={limit}&include=images,variants"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    # Simplify for preview
                    preview_items = []
                    for p in items:
                        preview_items.append({
                            "id": p.get("id"),
                            "name": p.get("name", ""),
                            "sku": p.get("sku", ""),
                            "price": p.get("price", 0),
                            "weight": p.get("weight", 0),
                            "type": p.get("type", ""),
                            "is_visible": p.get("is_visible", True),
                            "categories": p.get("categories", []),
                            "brand_id": p.get("brand_id"),
                            "variants_count": len(p.get("variants", [])),
                            "images_count": len(p.get("images", [])),
                            "thumbnail": (p.get("images", [{}])[0].get("url_thumbnail") if p.get("images") else None),
                            "inventory_level": p.get("inventory_level", 0),
                            "date_created": p.get("date_created", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching products page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_categories_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of categories for preview."""
        url = f"{self.base_url}/v3/catalog/categories?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    preview_items = []
                    for c in items:
                        preview_items.append({
                            "id": c.get("id"),
                            "name": c.get("name", ""),
                            "parent_id": c.get("parent_id", 0),
                            "description": c.get("description", ""),
                            "is_visible": c.get("is_visible", True),
                            "sort_order": c.get("sort_order", 0),
                            "url": c.get("custom_url", {}).get("url", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching categories page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_brands_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of brands for preview."""
        url = f"{self.base_url}/v3/catalog/brands?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    preview_items = []
                    for b in items:
                        preview_items.append({
                            "id": b.get("id"),
                            "name": b.get("name", ""),
                            "image_url": b.get("image_url", ""),
                            "search_keywords": b.get("search_keywords", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching brands page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_customers_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of customers for preview."""
        url = f"{self.base_url}/v3/customers?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    preview_items = []
                    for cu in items:
                        preview_items.append({
                            "id": cu.get("id"),
                            "first_name": cu.get("first_name", ""),
                            "last_name": cu.get("last_name", ""),
                            "email": cu.get("email", ""),
                            "phone": cu.get("phone", ""),
                            "company": cu.get("company", ""),
                            "date_created": cu.get("date_created", ""),
                            "orders_count": cu.get("orders", {}).get("total", 0) if isinstance(cu.get("orders"), dict) else 0,
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching customers page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_orders_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of orders for preview."""
        url = f"{self.base_url}/v2/orders?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    data = res.json()
                    if not isinstance(data, list):
                        return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
                    # Get total from count endpoint
                    count_res = await self._get(client, f"{self.base_url}/v2/orders/count", headers=self.headers)
                    total = count_res.json().get("count", 0) if count_res.status_code == 200 else len(data)
                    total_pages = max(1, (total + limit - 1) // limit)
                    preview_items = []
                    for o in data:
                        preview_items.append({
                            "id": o.get("id"),
                            "status": o.get("status", ""),
                            "status_id": o.get("status_id", 0),
                            "date_created": o.get("date_created", ""),
                            "total_inc_tax": o.get("total_inc_tax", "0.00"),
                            "total_ex_tax": o.get("total_ex_tax", "0.00"),
                            "items_total": o.get("items_total", 0),
                            "currency_code": o.get("currency_code", "USD"),
                            "payment_method": o.get("payment_method", ""),
                            "customer_id": o.get("customer_id"),
                            "billing_first_name": o.get("billing_address", {}).get("first_name", ""),
                            "billing_last_name": o.get("billing_address", {}).get("last_name", ""),
                            "billing_email": o.get("billing_address", {}).get("email", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching orders page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_variants_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of product variants for preview."""
        url = f"{self.base_url}/v3/catalog/variants?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    preview_items = []
                    for v in items:
                        preview_items.append({
                            "id": v.get("id"),
                            "product_id": v.get("product_id"),
                            "sku": v.get("sku", ""),
                            "price": v.get("price") or v.get("calculated_price") or 0.0,
                            "inventory_level": v.get("inventory_level", 0),
                            "image_url": v.get("image_url", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching variants page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}

    async def get_inventory_page(self, page: int = 1, limit: int = 20) -> Dict:
        """Fetch a single page of inventory items for preview."""
        url = f"{self.base_url}/v3/catalog/variants?page={page}&limit={limit}"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await self._get(client, url, headers=self.headers)
                if res.status_code == 200:
                    body = res.json()
                    pagination = body.get("meta", {}).get("pagination", {})
                    items = body.get("data", [])
                    total = pagination.get("total", 0)
                    total_pages = pagination.get("total_pages", 1)
                    preview_items = []
                    for v in items:
                        preview_items.append({
                            "id": v.get("id"),
                            "product_id": v.get("product_id"),
                            "sku": v.get("sku", ""),
                            "inventory_level": v.get("inventory_level", 0),
                            "inventory_warning_level": v.get("inventory_warning_level", 0),
                            "bin_picking_number": v.get("bin_picking_number", ""),
                        })
                    return {"data": preview_items, "total": total, "page": page, "limit": limit, "total_pages": total_pages}
                return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
        except Exception as e:
            logger.error(f"Error fetching inventory page: {e}")
            return {"data": [], "total": 0, "page": page, "limit": limit, "total_pages": 0}
