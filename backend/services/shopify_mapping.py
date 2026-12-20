"""Pure BigCommerce → Shopify GraphQL input builders.

No network access here so the field mapping can be regression-tested with
fixtures. The rules mirror the original REST implementation:
brand → vendor, category → collection membership, description, SKU, price,
compare-at price, barcode, weight, options/variants, images, tags and
mapping-rule driven metafields/tags.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import re
from typing import Any, Iterable

SOURCE_NAMESPACE = "bc_migration"
SOURCE_KEY = "source_id"

WEIGHT_UNITS = {"lbs": "POUNDS", "pounds": "POUNDS", "kgs": "KILOGRAMS", "kilograms": "KILOGRAMS",
                "ounces": "OUNCES", "oz": "OUNCES", "grams": "GRAMS", "g": "GRAMS"}


def source_metafield(source_key: str) -> dict:
    return {"namespace": SOURCE_NAMESPACE, "key": SOURCE_KEY, "type": "single_line_text_field", "value": source_key}


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    return slug[:200] or "item"


def handle_for(record: dict, fallback_name: str) -> str:
    url = ((record.get("custom_url") or {}).get("url") or "").strip("/")
    if url:
        return slugify(url.split("/")[-1])
    return slugify(fallback_name)


def _money(value: Any) -> str | None:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return f"{num:.2f}"


def _rule_attr(rule: Any, name: str) -> Any:
    if isinstance(rule, dict):
        return rule.get(name)
    return getattr(rule, name, None)


def _bc_field(product: dict, field_name: str) -> str | None:
    field_map = {
        "name": product.get("name"),
        "description": product.get("description"),
        "sku": product.get("sku"),
        "price": product.get("price"),
        "sale price": product.get("sale_price"),
        "retail price": product.get("retail_price"),
        "upc/gtin": product.get("upc") or product.get("gtin"),
        "weight": product.get("weight"),
        "width": product.get("width"),
        "height": product.get("height"),
        "depth": product.get("depth"),
        "warranty": product.get("warranty"),
        "availability text": product.get("availability_description") or product.get("availability"),
        "search keywords": product.get("search_keywords"),
        "page title": product.get("page_title"),
        "meta description": product.get("meta_description"),
    }
    val = field_map.get((field_name or "").lower())
    if val is None or val == "":
        return None
    return str(val)


def build_product_input(
    product: dict,
    *,
    vendor: str,
    collection_ids: Iterable[str],
    mapping_rules: list | None,
    source_key: str,
    handle: str,
    weight_unit: str = "POUNDS",
) -> dict:
    title = product.get("name") or f"Product {product.get('id')}"
    body_html = product.get("description") or ""
    sku = product.get("sku") or ""
    price = product.get("price") or 0
    compare_at = product.get("retail_price") or 0
    barcode = product.get("upc") or ""
    weight = product.get("weight") or 0
    seo_title = None
    seo_description = None
    tags: list[str] = []
    metafields: list[dict] = [source_metafield(source_key)]

    if product.get("search_keywords"):
        tags.extend(t.strip() for t in str(product["search_keywords"]).split(",") if t.strip())

    for rule in mapping_rules or []:
        src = _rule_attr(rule, "source_field")
        dest_type = _rule_attr(rule, "destination_type")
        dest_field = _rule_attr(rule, "destination_field")
        if not src or not dest_type or dest_type == "EXCLUDED":
            continue
        val = _bc_field(product, src)
        if val is None:
            continue
        s = src.lower()
        if dest_type == "TAG":
            if s == "search keywords":
                continue  # already split into tags above
            prefix = dest_field or src.replace(" ", "_").lower()
            tags.append(f"{prefix}:{val}"[:255])
        elif dest_type == "METAFIELD":
            path = dest_field or f"custom.{src.replace(' ', '_').lower()}"
            ns, key = path.split(".", 1) if "." in path else ("custom", path)
            metafields.append({"namespace": ns, "key": key, "type": "single_line_text_field", "value": val[:5000]})
        elif dest_type == "MANUAL_REVIEW":
            tags.append(f"MIGRATION-MANUAL-REVIEW:{src.replace(' ', '_')}")
        elif dest_type == "DIRECT":
            if s == "name":
                title = val
            elif s == "description":
                body_html = val
            elif s == "sku":
                sku = val
            elif s == "price":
                price = val
            elif s == "retail price":
                compare_at = val
            elif s == "weight":
                weight = val
            elif s == "upc/gtin":
                barcode = val
            elif s == "page title":
                seo_title = val
            elif s == "meta description":
                seo_description = val

    # Options (Shopify allows at most three) and variants.
    options: dict[str, list[str]] = {}
    for var in product.get("variants") or []:
        for ov in var.get("option_values") or []:
            name, label = ov.get("option_display_name"), ov.get("label")
            if name and label:
                options.setdefault(name, [])
                if label not in options[name]:
                    options[name].append(label)
    option_names = list(options.keys())[:3]

    def variant_input(var: dict | None, option_values: list[dict]) -> dict:
        v: dict[str, Any] = {
            "optionValues": option_values,
            "price": _money((var or {}).get("price") or price) or "0.00",
            "inventoryPolicy": "DENY",
        }
        cap = _money((var or {}).get("retail_price") or compare_at)
        if cap and float(cap) > 0:
            v["compareAtPrice"] = cap
        bc = (var or {}).get("upc") or barcode
        if bc:
            v["barcode"] = str(bc)
        inv: dict[str, Any] = {}
        vsku = (var or {}).get("sku") or sku
        if vsku:
            inv["sku"] = str(vsku)
        w = (var or {}).get("weight") or weight
        try:
            if w and float(w) > 0:
                inv["measurement"] = {"weight": {"value": float(w), "unit": weight_unit}}
        except (TypeError, ValueError):
            pass
        if inv:
            v["inventoryItem"] = inv
        return v

    variants: list[dict] = []
    if option_names:
        for var in product.get("variants") or []:
            ovs = [
                {"optionName": ov["option_display_name"], "name": ov["label"]}
                for ov in var.get("option_values") or []
                if ov.get("option_display_name") in option_names and ov.get("label")
            ]
            if len(ovs) == len(option_names):
                variants.append(variant_input(var, ovs))
        product_options = [
            {"name": n, "position": i + 1, "values": [{"name": v} for v in options[n]]}
            for i, n in enumerate(option_names)
        ]
    else:
        base = (product.get("variants") or [None])[0]
        variants.append(variant_input(base, [{"optionName": "Title", "name": "Default Title"}]))
        product_options = [{"name": "Title", "position": 1, "values": [{"name": "Default Title"}]}]

    files = []
    for img in sorted(product.get("images") or [], key=lambda i: i.get("sort_order", 0)):
        src = img.get("url_zoom") or img.get("url_standard")
        if src:
            files.append({"originalSource": src, "contentType": "IMAGE", "alt": (img.get("description") or "")[:500]})

    result: dict[str, Any] = {
        "title": title,
        "descriptionHtml": body_html,
        "handle": handle,
        "vendor": vendor or "",
        "productType": product.get("type") or "",
        "status": "ACTIVE" if product.get("is_visible", True) else "DRAFT",
        "tags": list(dict.fromkeys(tags))[:250],
        "productOptions": product_options,
        "variants": variants,
        "metafields": metafields,
        "collections": list(collection_ids),
    }
    if files:
        result["files"] = files
    if seo_title or seo_description:
        result["seo"] = {k: v for k, v in (("title", seo_title), ("description", seo_description)) if v}
    return result


def _address(addr: dict, *, street_keys=("address1", "address2"), state_key="state_or_province", zip_key="postal_code") -> dict:
    out = {
        "firstName": addr.get("first_name") or "",
        "lastName": addr.get("last_name") or "",
        "company": addr.get("company") or "",
        "address1": addr.get(street_keys[0]) or "",
        "address2": addr.get(street_keys[1]) or "",
        "city": addr.get("city") or "",
        "zip": addr.get(zip_key) or "",
    }
    phone = (addr.get("phone") or "").strip()
    if phone:
        out["phone"] = phone
    country = (addr.get("country_code") or addr.get("country_iso2") or "").strip().upper()
    if len(country) == 2:
        out["countryCode"] = country
    state = (addr.get("state_or_province_code") or addr.get("state_code") or "").strip().upper()
    if not state:
        raw_state = (addr.get(state_key) or "").strip()
        if 1 < len(raw_state) <= 3:
            state = raw_state.upper()
    if state:
        out["provinceCode"] = state
    return {k: v for k, v in out.items() if v != ""}


def build_customer_input(customer: dict, *, source_key: str, include_phone: bool = True) -> dict:
    data: dict[str, Any] = {
        "email": (customer.get("email") or "").strip() or None,
        "firstName": customer.get("first_name") or "",
        "lastName": customer.get("last_name") or "",
        "note": f"Migrated from BigCommerce customer {customer.get('id')}",
        "addresses": [_address(a) for a in customer.get("addresses") or []],
        "metafields": [source_metafield(source_key)],
    }
    phone = (customer.get("phone") or "").strip()
    if include_phone and phone:
        data["phone"] = phone
    else:
        data["addresses"] = [{k: v for k, v in a.items() if k != "phone"} for a in data["addresses"]]
    if not data["email"]:
        data.pop("email")
    return data


def order_statuses(status_id: Any) -> tuple[str, str | None]:
    """BigCommerce order status → (financialStatus, fulfillmentStatus), same rules as before."""
    try:
        sid = int(status_id)
    except (TypeError, ValueError):
        sid = -1
    if sid in (0, 1, 7):  # Incomplete, Pending, Awaiting Payment
        return "PENDING", None
    if sid in (8, 9, 11, 12):  # Awaiting Pickup/Shipment, Partially Shipped, Awaiting Fulfillment
        return "PAID", ("PARTIAL" if sid == 11 else None)
    if sid == 4:
        return "REFUNDED", "RESTOCKED"
    if sid in (5, 6):  # Cancelled, Declined
        return "VOIDED", "RESTOCKED"
    if sid == 14:  # Partially refunded
        return "PARTIALLY_REFUNDED", "FULFILLED"
    return "PAID", "FULFILLED"  # 2 Shipped, 10 Completed, 3 Partially Shipped variants


def _iso(value: Any) -> str | None:
    if not value:
        return None
    try:
        parsed = email.utils.parsedate_to_datetime(str(value))
    except (TypeError, ValueError):
        try:
            parsed = dt.datetime.fromisoformat(str(value))
        except ValueError:
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.isoformat()


def order_tag(store_hash: str, order_id: Any) -> str:
    return f"bc-order-{store_hash}-{order_id}"


def build_order_input(order: dict, *, customer_gid: str | None, source_key: str, store_hash: str) -> dict:
    currency = (order.get("currency_code") or "USD").upper()

    def money(amount: Any) -> dict:
        return {"shopMoney": {"amount": _money(amount) or "0.00", "currencyCode": currency}}

    line_items = []
    for item in order.get("products") or []:
        li: dict[str, Any] = {
            "title": item.get("name") or "Imported item",
            "quantity": max(1, int(item.get("quantity") or 1)),
            "priceSet": money(item.get("price_inc_tax") or item.get("price_ex_tax") or 0),
            "requiresShipping": not bool(item.get("is_digital")),
        }
        if item.get("sku"):
            li["sku"] = str(item["sku"])
        line_items.append(li)
    if not line_items:
        line_items.append({"title": "Imported order", "quantity": 1, "priceSet": money(order.get("total_inc_tax") or 0)})

    financial, fulfillment = order_statuses(order.get("status_id"))
    billing = order.get("billing_address") or {}
    data: dict[str, Any] = {
        "currency": currency,
        "lineItems": line_items,
        "financialStatus": financial,
        "billingAddress": _address(billing, street_keys=("street_1", "street_2"), state_key="state", zip_key="zip"),
        "note": f"Migrated from BigCommerce order {order.get('id')}",
        "tags": ["bc-migration", order_tag(store_hash, order.get("id"))],
        "metafields": [source_metafield(source_key)],
    }
    if fulfillment:
        data["fulfillmentStatus"] = fulfillment
    processed = _iso(order.get("date_created"))
    if processed:
        data["processedAt"] = processed
    email_addr = (billing.get("email") or "").strip()
    if email_addr:
        data["email"] = email_addr
    if customer_gid:
        data["customer"] = {"toAssociate": {"id": customer_gid}}
    tax = _money(order.get("total_tax"))
    if tax and float(tax) > 0:
        data["taxLines"] = [{"title": "Tax", "rate": 0, "priceSet": money(tax)}]
    shipping = _money(order.get("shipping_cost_inc_tax"))
    if shipping and float(shipping) > 0:
        data["shippingLines"] = [{"title": "Shipping", "priceSet": money(shipping)}]
    return data
