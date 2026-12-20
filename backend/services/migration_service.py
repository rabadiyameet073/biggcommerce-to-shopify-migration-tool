import asyncio
import datetime
import logging
from sqlalchemy.orm import Session
from backend.database import SessionLocal
from backend.models import MigrationJobModel, LogModel
from backend.services.bigcommerce_service import BigCommerceService
from backend.services.shopify_service import ShopifyService

logger = logging.getLogger(__name__)

# Global dictionary to track cancel requests for active jobs
# { job_id: boolean }
CANCELLED_JOBS = {}

class MigrationService:
    def __init__(self, job_id: int):
        self.job_id = job_id
        self.db: Session = SessionLocal()
        
    def log(self, level: str, message: str):
        """Append log directly to database and standard logging."""
        db_log = LogModel(job_id=self.job_id, level=level, message=message)
        self.db.add(db_log)
        self.db.commit()
        if level == "ERROR":
            logger.error(message)
        elif level == "WARNING":
            logger.warning(message)
        else:
            logger.info(message)

    def is_cancelled(self) -> bool:
        """Check if job cancellation has been requested."""
        if CANCELLED_JOBS.get(self.job_id) is True:
            return True
        # Double check database
        job = self.db.query(MigrationJobModel).filter(MigrationJobModel.id == self.job_id).first()
        if job and job.status == "cancelled":
            return True
        return False

    async def run_migration(self, bc_creds: dict, sf_creds: dict, migration_config: dict = None):
        """Main background migration loop. Supports selective entity migration."""
        job = self.db.query(MigrationJobModel).filter(MigrationJobModel.id == self.job_id).first()
        if not job:
            return

        job.status = "running"
        job.started_at = datetime.datetime.utcnow()
        self.db.commit()

        # Determine which entities to migrate
        if migration_config is None:
            migration_config = {}
        entities = migration_config.get("entities", ["categories", "brands", "products", "customers", "orders"])
        product_ids_filter = set(migration_config.get("product_ids") or [])
        category_ids_filter = set(migration_config.get("category_ids") or [])
        customer_ids_filter = set(migration_config.get("customer_ids") or [])
        order_ids_filter = set(migration_config.get("order_ids") or [])

        self.log("INFO", f"Starting migration job ID: {self.job_id}")
        self.log("INFO", f"Selected entities: {', '.join(entities)}")

        try:
            # Initialize clients
            bc = BigCommerceService(
                store_hash=bc_creds["bc_store_hash"],
                client_id=bc_creds["bc_client_id"],
                access_token=bc_creds["bc_access_token"]
            )
            sf = ShopifyService(
                store_name=sf_creds["sf_store_name"],
                access_token=sf_creds["sf_access_token"]
            )

            # --- Credential validation ---
            if sf.is_client_secret():
                self.log("ERROR", "CRITICAL: Shopify access token is actually a Client Secret (shpss_...). "
                         "This will NOT work for API calls. You need a valid Access Token (shpat_...). "
                         "Please go to Settings and re-authenticate via Shopify OAuth, or enter "
                         "your Admin API access token from Shopify Admin > Apps > Develop apps.")
                raise ValueError("Invalid Shopify credentials: Client Secret used instead of Access Token")

            if sf.is_mock():
                self.log("WARNING", "Shopify is running in MOCK mode — no real data will be created in Shopify. "
                         "Please configure valid Shopify credentials in Settings.")

            # --- Pre-migration check ---
            if self.is_cancelled():
                raise asyncio.CancelledError()

            self.log("INFO", "Fetching counts from BigCommerce...")
            counts = await bc.get_counts()
            
            job.total_categories = counts["categories"] if "categories" in entities else 0
            job.total_brands = counts["brands"] if "brands" in entities else 0
            job.total_products = counts["products"] if "products" in entities else 0
            job.total_customers = counts["customers"] if "customers" in entities else 0
            job.total_orders = counts["orders"] if "orders" in entities else 0
            self.db.commit()

            self.log("INFO", f"Discovered items: {job.total_categories} Categories, {job.total_brands} Brands, {job.total_products} Products, {job.total_customers} Customers, {job.total_orders} Orders.")

            # --- Phase 1: Migrate Brands (for product Vendor field) ---
            brand_id_to_name = {}
            if "brands" in entities:
                self.log("INFO", "Phase 1/5: Migrating Brands (Mapping)...")
                bc_brands = await bc.get_brands()
                for index, brand in enumerate(bc_brands):
                    if self.is_cancelled():
                        raise asyncio.CancelledError()
                    
                    brand_id = brand.get("id")
                    brand_name = brand.get("name")
                    if brand_id and brand_name:
                        brand_id_to_name[brand_id] = brand_name
                    
                    job.migrated_brands += 1
                    if index % 10 == 0 or index == len(bc_brands) - 1:
                        self.db.commit()
                
                self.log("INFO", f"Mapped {len(brand_id_to_name)} Brands.")
            else:
                self.log("INFO", "Skipping Brands migration.")

            # --- Phase 2: Migrate Categories (Shopify Custom Collections) ---
            category_id_to_shopify_id = {}
            if "categories" in entities:
                self.log("INFO", "Phase 2/5: Migrating Categories to Shopify Custom Collections...")
                bc_categories = await bc.get_categories()
                
                for index, cat in enumerate(bc_categories):
                    if self.is_cancelled():
                        raise asyncio.CancelledError()
                    
                    cat_id = cat.get("id")
                    cat_name = cat.get("name")

                    # Apply ID filter if specified
                    if category_ids_filter and cat_id not in category_ids_filter:
                        job.migrated_categories += 1
                        self.db.commit()
                        continue
                    
                    self.log("INFO", f"Migrating category: {cat_name}")
                    sf_coll_id = await sf.create_custom_collection(cat_name)
                    
                    if sf_coll_id:
                        category_id_to_shopify_id[cat_id] = sf_coll_id
                        self.log("INFO", f"Created Shopify Collection for '{cat_name}' (ID: {sf_coll_id})")
                    else:
                        self.log("WARNING", f"Could not create collection for '{cat_name}'")

                    job.migrated_categories += 1
                    self.db.commit()
                    await asyncio.sleep(0.5) # Anti-rate limiting delay
            else:
                self.log("INFO", "Skipping Categories migration.")

            # --- Phase 3: Migrate Products ---
            if "products" in entities:
                self.log("INFO", "Phase 3/5: Migrating Products...")
                bc_products = await bc.get_products()
                
                # Fetch mapping rules for project
                from backend.models import MappingRuleModel
                mapping_rules = []
                if job.project_id:
                    mapping_rules = self.db.query(MappingRuleModel).filter(
                        MappingRuleModel.project_id == job.project_id
                    ).all()
                    self.log("INFO", f"Loaded {len(mapping_rules)} field mapping rules for project.")
                
                for index, prod in enumerate(bc_products):
                    if self.is_cancelled():
                        raise asyncio.CancelledError()

                    prod_id = prod.get("id")
                    prod_name = prod.get("name")

                    # Apply ID filter if specified
                    if product_ids_filter and prod_id not in product_ids_filter:
                        job.migrated_products += 1
                        self.db.commit()
                        continue

                    self.log("INFO", f"Migrating product: {prod_name}")
                    
                    sf_prod_id = await sf.create_product(prod, brand_id_to_name, mapping_rules)
                    if sf_prod_id:
                        self.log("INFO", f"Created product '{prod_name}' in Shopify (ID: {sf_prod_id})")
                        
                        # Associate categories
                        cat_ids = prod.get("categories", [])
                        for cid in cat_ids:
                            sf_cid = category_id_to_shopify_id.get(cid)
                            if sf_cid:
                                linked = await sf.add_product_to_collection(sf_prod_id, sf_cid)
                                if linked:
                                    self.log("INFO", f"Linked product '{prod_name}' to Shopify Collection ID: {sf_cid}")
                                await asyncio.sleep(0.2) # Rate limit mitigation
                    else:
                        self.log("ERROR", f"Failed to migrate product '{prod_name}'")

                    job.migrated_products += 1
                    self.db.commit()
                    await asyncio.sleep(0.8) # Shopify API limits: 2 requests/sec leak bucket
            else:
                self.log("INFO", "Skipping Products migration.")

            # --- Phase 4: Migrate Customers ---
            if "customers" in entities:
                self.log("INFO", "Phase 4/5: Migrating Customers...")
                bc_customers = await bc.get_customers()
                
                for index, cust in enumerate(bc_customers):
                    if self.is_cancelled():
                        raise asyncio.CancelledError()

                    cust_id = cust.get("id")
                    email = cust.get("email")

                    # Apply ID filter if specified
                    if customer_ids_filter and cust_id not in customer_ids_filter:
                        job.migrated_customers += 1
                        self.db.commit()
                        continue

                    self.log("INFO", f"Migrating customer: {cust.get('first_name')} {cust.get('last_name')} ({email})")
                    
                    sf_cust_id = await sf.create_customer(cust)
                    if sf_cust_id:
                        self.log("INFO", f"Created customer '{email}' in Shopify (ID: {sf_cust_id})")
                    else:
                        self.log("WARNING", f"Failed to create customer '{email}' (might already exist or invalid parameters)")

                    job.migrated_customers += 1
                    self.db.commit()
                    await asyncio.sleep(0.5)
            else:
                self.log("INFO", "Skipping Customers migration.")

            # --- Phase 5: Migrate Orders ---
            if "orders" in entities:
                self.log("INFO", "Phase 5/5: Migrating Historical Orders...")
                bc_orders = await bc.get_orders()
                
                for index, order in enumerate(bc_orders):
                    if self.is_cancelled():
                        raise asyncio.CancelledError()

                    order_id = order.get("id")

                    # Apply ID filter if specified
                    if order_ids_filter and order_id not in order_ids_filter:
                        job.migrated_orders += 1
                        self.db.commit()
                        continue

                    self.log("INFO", f"Migrating Order #{order_id}...")
                    
                    sf_order_id = await sf.create_order(order)
                    if sf_order_id:
                        self.log("INFO", f"Created order #{order_id} in Shopify (ID: {sf_order_id})")
                    else:
                        self.log("ERROR", f"Failed to migrate order #{order_id}")

                    job.migrated_orders += 1
                    self.db.commit()
                    await asyncio.sleep(0.6)
            else:
                self.log("INFO", "Skipping Orders migration.")

            # Complete Job
            job.status = "completed"
            job.completed_at = datetime.datetime.utcnow()
            self.db.commit()
            self.log("INFO", "Migration completed successfully! 🎉")

            # Automatically advance project status and lifecycle phases
            if job.project_id:
                from backend.models import ProjectModel
                from sqlalchemy.orm.attributes import flag_modified
                project = self.db.query(ProjectModel).filter(ProjectModel.id == job.project_id).first()
                if project:
                    project.status = "COMPLETE"
                    # Create a NEW dict to ensure SQLAlchemy detects the change
                    # (in-place mutation of JSON columns is not tracked by default)
                    lifecycle_state = dict(project.lifecycle_status or {})
                    # Mark all key stages up to full migration as COMPLETE
                    for p in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]:
                        lifecycle_state[p] = "COMPLETE"
                    project.lifecycle_status = lifecycle_state
                    flag_modified(project, "lifecycle_status")
                    flag_modified(project, "status")
                    self.db.commit()
                    self.log("INFO", "Project status advanced to COMPLETE and lifecycle phases 1-10 updated.")

        except asyncio.CancelledError:
            job.status = "cancelled"
            job.completed_at = datetime.datetime.utcnow()
            self.db.commit()
            self.log("WARNING", "Migration was cancelled by user.")
            
        except Exception as e:
            job.status = "failed"
            job.completed_at = datetime.datetime.utcnow()
            self.db.commit()
            self.log("ERROR", f"Migration failed with critical error: {e}")
            import traceback
            self.log("ERROR", traceback.format_exc())
            
        finally:
            self.db.close()
            if self.job_id in CANCELLED_JOBS:
                del CANCELLED_JOBS[self.job_id]
