"""Runs one migration job: BigCommerce -> Shopify, in dependency order.

Order of work (each stage can use what earlier stages produced):
  1. Brands      -> remembered as product "Vendor" names
  2. Categories  -> Shopify custom collections
  3. Products    -> Shopify products (vendor from brand, added to the category collections)
  4. Customers   -> Shopify customers (existing Shopify customer with the same email is reused)
  5. Orders      -> Shopify orders, attached to the migrated customer

Every record that reaches Shopify is saved in the entity_mappings table
(project + Shopify store + source id -> Shopify id). Because of that:
  * running the same migration again skips what is already in Shopify (no duplicates);
  * migrating only some products still puts them in the right collections,
    creating a missing collection on the way;
  * migrating only some orders first migrates (or finds) the customer who placed them.
"""
import asyncio
import datetime
import logging
import traceback
from typing import Dict, Optional, Set

from sqlalchemy.orm import Session

from backend.database import SessionLocal
from backend.models import EntityMappingModel, LogModel, MappingRuleModel, MigrationJobModel, ProjectModel
from backend.services.bigcommerce_service import BigCommerceService
from backend.services.shopify_service import ShopifyService

logger = logging.getLogger(__name__)

# job_id -> True when the user pressed Cancel
CANCELLED_JOBS: Dict[int, bool] = {}

# Mapping entity_type values used in entity_mappings
BRAND, CATEGORY, PRODUCT, CUSTOMER, ORDER = "brand", "category", "product", "customer", "order"

# Small pauses keep a single job well under Shopify's REST rate limit (2 requests/second).
PAUSE = {"category": 0.5, "product": 0.6, "customer": 0.5, "order": 0.6}


class JobCancelled(Exception):
    pass


class MigrationService:
    def __init__(self, job_id: int):
        self.job_id = job_id
        self.db: Session = SessionLocal()
        self.project_id: Optional[int] = None
        self.shop: str = ""
        self.errors = 0
        self.warnings = 0
        self.skipped = 0

    # ─── helpers ──────────────────────────────────────────────────────

    def log(self, level: str, message: str):
        self.db.add(LogModel(job_id=self.job_id, level=level, message=message))
        self.db.commit()
        getattr(logger, {"ERROR": "error", "WARNING": "warning"}.get(level, "info"))(message)

    def check_cancel(self):
        if CANCELLED_JOBS.get(self.job_id):
            raise JobCancelled()
        self.db.expire_all()
        job = self.db.get(MigrationJobModel, self.job_id)
        if job is None or job.status == "cancelled":
            raise JobCancelled()

    def _save_counters(self, job: MigrationJobModel):
        job.total_errors = self.errors
        job.total_warnings = self.warnings
        job.total_skipped = self.skipped
        self.db.commit()

    def get_mapping(self, entity: str, source_id) -> Optional[str]:
        if source_id is None:
            return None
        row = self.db.query(EntityMappingModel).filter(
            EntityMappingModel.project_id == self.project_id,
            EntityMappingModel.destination_unique_key == self.shop,
            EntityMappingModel.entity_type == entity,
            EntityMappingModel.source_id == str(source_id),
            EntityMappingModel.mapping_status == "mapped",
        ).first()
        return row.destination_id if row else None

    def save_mapping(self, entity: str, source_id, destination_id, source_key: str = ""):
        row = self.db.query(EntityMappingModel).filter(
            EntityMappingModel.project_id == self.project_id,
            EntityMappingModel.destination_unique_key == self.shop,
            EntityMappingModel.entity_type == entity,
            EntityMappingModel.source_id == str(source_id),
        ).first()
        if row is None:
            row = EntityMappingModel(
                project_id=self.project_id,
                entity_type=entity,
                source_id=str(source_id),
                destination_unique_key=self.shop,
                first_run_id=self.job_id,
            )
            self.db.add(row)
        row.destination_id = str(destination_id)
        row.source_unique_key = (source_key or "")[:255]
        row.mapping_status = "mapped"
        row.last_run_id = self.job_id
        self.db.commit()

    def fail(self, what: str, reason: Optional[str]):
        self.errors += 1
        self.log("ERROR", f"Failed: {what} — {reason or 'Shopify did not accept it'}")

    # ─── main entry ───────────────────────────────────────────────────

    async def run_migration(self, bc_creds: dict, sf_creds: dict, migration_config: dict = None):
        job = self.db.get(MigrationJobModel, self.job_id)
        if not job:
            self.db.close()
            return
        self.project_id = job.project_id
        cfg = migration_config or {}
        entities = [e for e in ["brands", "categories", "products", "customers", "orders"]
                    if e in (cfg.get("entities") or ["brands", "categories", "products", "customers", "orders"])]
        filters = {
            "categories": set(cfg.get("category_ids") or []),
            "products": set(cfg.get("product_ids") or []),
            "customers": set(cfg.get("customer_ids") or []),
            "orders": set(cfg.get("order_ids") or []),
        }

        job.status = "running"
        job.started_at = datetime.datetime.utcnow()
        self.db.commit()

        try:
            bc = BigCommerceService(
                store_hash=bc_creds["bc_store_hash"],
                client_id=bc_creds["bc_client_id"],
                access_token=bc_creds["bc_access_token"],
            )
            sf = ShopifyService(store_name=sf_creds["sf_store_name"], access_token=sf_creds["sf_access_token"])
            self.shop = sf.store_name

            self.log("INFO", f"Starting migration job ID: {self.job_id}")
            self.log("INFO", f"Selected entities: {', '.join(entities)}")
            if sf.is_client_secret():
                raise ValueError("The Shopify token is a client secret (shpss_...). Use the Admin API access token (shpat_...).")
            if sf.is_mock():
                self.log("WARNING", "Shopify is in MOCK mode: nothing will really be created in Shopify.")
                self.warnings += 1
            await sf.test_connection()

            self.check_cancel()
            self.log("INFO", "Fetching counts from BigCommerce...")
            counts = await bc.get_counts()
            for e in ["brands", "categories", "products", "customers", "orders"]:
                total = 0
                if e in entities:
                    total = len(filters[e]) if filters.get(e) else counts.get(e, 0)
                setattr(job, f"total_{e}", total)
                setattr(job, f"migrated_{e}", 0)
            self.db.commit()
            self.log("INFO", f"Discovered items: {job.total_categories} Categories, {job.total_brands} Brands, "
                             f"{job.total_products} Products, {job.total_customers} Customers, {job.total_orders} Orders.")

            # Brands are needed for product vendors even when only products are selected.
            brand_names: Dict[int, str] = {}
            if "brands" in entities or "products" in entities:
                brand_names = await self.migrate_brands(bc, job, count_progress="brands" in entities)

            categories_by_id: Dict[int, dict] = {}
            if "categories" in entities or "products" in entities:
                self.check_cancel()
                categories_by_id = {c.get("id"): c for c in await bc.get_categories()}
            if "categories" in entities:
                await self.migrate_categories(sf, job, categories_by_id, filters["categories"])
            else:
                self.log("INFO", "Skipping Categories migration.")

            if "products" in entities:
                await self.migrate_products(bc, sf, job, brand_names, categories_by_id, filters["products"])
            else:
                self.log("INFO", "Skipping Products migration.")

            customers_by_id: Dict[int, dict] = {}
            if "customers" in entities or "orders" in entities:
                self.check_cancel()
                customers_by_id = {c.get("id"): c for c in await bc.get_customers()}
            if "customers" in entities:
                await self.migrate_customers(sf, job, customers_by_id, filters["customers"])
            else:
                self.log("INFO", "Skipping Customers migration.")

            if "orders" in entities:
                await self.migrate_orders(bc, sf, job, customers_by_id, filters["orders"])
            else:
                self.log("INFO", "Skipping Orders migration.")

            job.status = "completed"
            job.completed_at = datetime.datetime.utcnow()
            self._save_counters(job)
            if self.errors:
                self.log("WARNING", f"Migration finished with {self.errors} failed record(s). "
                                    "Fix the reason shown above and run it again: records already in Shopify are skipped.")
            self.log("INFO", "Migration completed successfully! 🎉")
            self.advance_project()

        except JobCancelled:
            job = self.db.get(MigrationJobModel, self.job_id)
            job.status = "cancelled"
            job.completed_at = datetime.datetime.utcnow()
            self._save_counters(job)
            self.log("WARNING", "Migration was cancelled by user. Everything moved so far stays in Shopify and is skipped next time.")
        except Exception as e:
            job = self.db.get(MigrationJobModel, self.job_id)
            job.status = "failed"
            job.completed_at = datetime.datetime.utcnow()
            self.errors += 1
            self._save_counters(job)
            self.log("ERROR", f"Migration failed with critical error: {e}")
            logger.error(traceback.format_exc())
        finally:
            CANCELLED_JOBS.pop(self.job_id, None)
            self.db.close()

    # ─── stages ───────────────────────────────────────────────────────

    async def migrate_brands(self, bc, job, count_progress: bool) -> Dict[int, str]:
        self.check_cancel()
        self.log("INFO", "Phase 1/5: Reading brands (used as the product Vendor)...")
        names = {}
        for brand in await bc.get_brands():
            if brand.get("id") and brand.get("name"):
                names[brand["id"]] = brand["name"]
            if count_progress:
                job.migrated_brands += 1
        self.db.commit()
        self.log("INFO", f"Mapped {len(names)} Brands.")
        return names

    async def ensure_collection(self, sf, category: dict) -> Optional[str]:
        """Return the Shopify collection for a category, creating it if needed."""
        cat_id = category.get("id")
        existing = self.get_mapping(CATEGORY, cat_id)
        if existing:
            return existing
        name = category.get("name") or f"Category {cat_id}"
        coll_id = await sf.create_custom_collection(name)
        if not coll_id:
            self.fail(f"category '{name}'", sf.last_error)
            return None
        self.save_mapping(CATEGORY, cat_id, coll_id, name)
        self.log("INFO", f"Created Shopify Collection for '{name}' (ID: {coll_id})")
        await asyncio.sleep(PAUSE["category"])
        return str(coll_id)

    async def migrate_categories(self, sf, job, categories_by_id, only: Set[int]):
        self.log("INFO", "Phase 2/5: Migrating Categories to Shopify Custom Collections...")
        for cat_id, cat in categories_by_id.items():
            if only and cat_id not in only:
                continue
            self.check_cancel()
            if self.get_mapping(CATEGORY, cat_id):
                self.skipped += 1
                self.log("INFO", f"Already in Shopify, skipped: category '{cat.get('name')}'")
            else:
                self.log("INFO", f"Migrating category: {cat.get('name')}")
                await self.ensure_collection(sf, cat)
            job.migrated_categories += 1
            self._save_counters(job)

    async def migrate_products(self, bc, sf, job, brand_names, categories_by_id, only: Set[int]):
        self.log("INFO", "Phase 3/5: Migrating Products...")
        rules = self.db.query(MappingRuleModel).filter(MappingRuleModel.project_id == self.project_id).all()
        if rules:
            self.log("INFO", f"Loaded {len(rules)} field mapping rules for project.")
        for prod in await bc.get_products():
            prod_id, name = prod.get("id"), prod.get("name")
            if only and prod_id not in only:
                continue
            self.check_cancel()
            sf_id = self.get_mapping(PRODUCT, prod_id)
            if sf_id:
                self.skipped += 1
                self.log("INFO", f"Already in Shopify, skipped: product '{name}'")
            else:
                self.log("INFO", f"Migrating product: {name}")
                created = await sf.create_product(prod, brand_names, rules)
                if created:
                    sf_id = str(created)
                    self.save_mapping(PRODUCT, prod_id, sf_id, prod.get("sku") or name)
                    self.log("INFO", f"Created product '{name}' in Shopify (ID: {sf_id})")
                    # Dependency: put the product in its category collections (creating any that are missing).
                    for cid in prod.get("categories", []) or []:
                        category = categories_by_id.get(cid)
                        if not category:
                            continue
                        coll_id = await self.ensure_collection(sf, category)
                        if coll_id and await sf.add_product_to_collection(int(sf_id), int(coll_id)):
                            self.log("INFO", f"Linked product '{name}' to Shopify Collection ID: {coll_id}")
                        elif coll_id:
                            self.warnings += 1
                            self.log("WARNING", f"Could not add '{name}' to collection {coll_id}: {sf.last_error}")
                        await asyncio.sleep(0.3)
                    await asyncio.sleep(PAUSE["product"])
                else:
                    self.fail(f"product '{name}'", sf.last_error)
            job.migrated_products += 1
            self._save_counters(job)

    async def ensure_customer(self, sf, customer: dict) -> Optional[str]:
        """Return the Shopify customer for a BigCommerce customer, creating or finding it."""
        cust_id, email = customer.get("id"), customer.get("email")
        existing = self.get_mapping(CUSTOMER, cust_id)
        if existing:
            return existing
        sf_id = await sf.create_customer(customer)
        if not sf_id and email:
            # Shopify allows one customer per email: reuse the one that is already there.
            sf_id = await sf.find_customer_by_email(email)
            if sf_id:
                self.warnings += 1
                self.log("WARNING", f"'{email}' already existed in Shopify; linked to that customer (ID: {sf_id})")
        if not sf_id:
            self.fail(f"customer '{email}'", sf.last_error)
            return None
        self.save_mapping(CUSTOMER, cust_id, sf_id, email or "")
        await asyncio.sleep(PAUSE["customer"])
        return str(sf_id)

    async def migrate_customers(self, sf, job, customers_by_id, only: Set[int]):
        self.log("INFO", "Phase 4/5: Migrating Customers...")
        self.log("INFO", "Customer passwords cannot be copied; customers set a new one through Shopify's account invite or reset.")
        for cust_id, cust in customers_by_id.items():
            if only and cust_id not in only:
                continue
            self.check_cancel()
            email = cust.get("email")
            if self.get_mapping(CUSTOMER, cust_id):
                self.skipped += 1
                self.log("INFO", f"Already in Shopify, skipped: customer '{email}'")
            else:
                self.log("INFO", f"Migrating customer: {cust.get('first_name')} {cust.get('last_name')} ({email})")
                sf_id = await self.ensure_customer(sf, cust)
                if sf_id:
                    self.log("INFO", f"Created customer '{email}' in Shopify (ID: {sf_id})")
            job.migrated_customers += 1
            self._save_counters(job)

    async def migrate_orders(self, bc, sf, job, customers_by_id, only: Set[int]):
        self.log("INFO", "Phase 5/5: Migrating Historical Orders (no emails are sent, inventory is not changed)...")
        for order in await bc.get_orders():
            order_id = order.get("id")
            if only and order_id not in only:
                continue
            self.check_cancel()
            if self.get_mapping(ORDER, order_id):
                self.skipped += 1
                self.log("INFO", f"Already in Shopify, skipped: order #{order_id}")
            else:
                self.log("INFO", f"Migrating Order #{order_id}...")
                # Dependency: the order belongs to a customer, so make sure that customer is in Shopify first.
                sf_customer = None
                bc_customer = customers_by_id.get(order.get("customer_id"))
                if bc_customer:
                    sf_customer = await self.ensure_customer(sf, bc_customer)
                    if sf_customer:
                        self.log("INFO", f"Order #{order_id} linked to customer '{bc_customer.get('email')}'")
                created = await sf.create_order(order, int(sf_customer) if sf_customer else None)
                if created:
                    self.save_mapping(ORDER, order_id, created, str(order_id))
                    self.log("INFO", f"Created order #{order_id} in Shopify (ID: {created})")
                    await asyncio.sleep(PAUSE["order"])
                else:
                    self.fail(f"order #{order_id}", sf.last_error)
            job.migrated_orders += 1
            self._save_counters(job)

    def advance_project(self):
        if not self.project_id:
            return
        project = self.db.get(ProjectModel, self.project_id)
        if not project:
            return
        lifecycle = dict(project.lifecycle_status or {})
        for phase in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]:
            lifecycle[phase] = "COMPLETE"
        project.lifecycle_status = lifecycle
        project.status = "COMPLETE"
        self.db.commit()
        self.log("INFO", "Project status advanced to COMPLETE and lifecycle phases 1-10 updated.")
