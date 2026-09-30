import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text, Boolean, JSON
from sqlalchemy.orm import relationship
from pydantic import BaseModel
from typing import Optional, List
from backend.database import Base

# --- SQLAlchemy Models ---

class SettingsModel(Base):
    __tablename__ = "settings"

    id = Column(Integer, primary_key=True, index=True)
    bc_store_hash = Column(String, nullable=True)
    bc_client_id = Column(String, nullable=True)
    bc_access_token = Column(String, nullable=True)
    sf_store_name = Column(String, nullable=True) # e.g. "my-test-store" or "my-test-store.myshopify.com"
    sf_access_token = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class ProjectModel(Base):
    """Multi-project model — each client migration is a separate project."""
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    project_name = Column(String, nullable=False)
    project_code = Column(String, nullable=True, unique=True)
    source_platform = Column(String, default="bigcommerce")
    destination_platform = Column(String, default="shopify")
    timezone = Column(String, default="UTC")
    source_currency = Column(String, default="USD")
    destination_currency = Column(String, default="USD")
    status = Column(String, default="DRAFT")  # DRAFT, CONNECTION_PENDING, CONNECTION_VALIDATED, AUDIT_RUNNING, AUDIT_COMPLETE, MAPPING_REQUIRED, READY_FOR_TEST, TEST_RUNNING, TEST_REVIEW, READY_FOR_FULL, FULL_RUNNING, DELTA_PENDING, DELTA_RUNNING, RECONCILIATION, COMPLETE, PAUSED, BLOCKED, ARCHIVED
    selected_modules = Column(JSON, default=list)
    dependency_decisions = Column(JSON, default=dict)
    lifecycle_status = Column(JSON, nullable=True)
    data_retention_date = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationships
    connections = relationship("ConnectionModel", back_populates="project", cascade="all, delete-orphan")
    migration_jobs = relationship("MigrationJobModel", back_populates="project")


class ConnectionModel(Base):
    """Per-project platform connection credentials and validation state."""
    __tablename__ = "connections"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    platform = Column(String, nullable=False)  # "bigcommerce" or "shopify"

    # BigCommerce fields
    bc_store_hash = Column(String, nullable=True)
    bc_client_id = Column(String, nullable=True)
    bc_access_token = Column(String, nullable=True)

    # Shopify fields
    sf_store_name = Column(String, nullable=True)
    sf_access_token = Column(String, nullable=True)
    sf_api_version = Column(String, nullable=True)

    # Validation state
    validation_status = Column(String, default="NOT_TESTED")  # NOT_TESTED, VALID, INVALID, PARTIAL
    capabilities = Column(JSON, default=dict)  # capability matrix
    granted_scopes = Column(JSON, default=list)
    missing_scopes = Column(JSON, default=list)
    store_name_display = Column(String, nullable=True)  # Human-readable store name
    store_domain = Column(String, nullable=True)
    last_validated_at = Column(DateTime, nullable=True)
    validation_error = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationship
    project = relationship("ProjectModel", back_populates="connections")


class MappingRuleModel(Base):
    """Product/Entity field mapping rules configuration."""
    __tablename__ = "mapping_rules"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    entity_type = Column(String, nullable=False)  # "product", "customer", etc.
    source_field = Column(String, nullable=False)  # e.g., "warranty", "width"
    destination_type = Column(String, nullable=False)  # "DIRECT", "TAG", "METAFIELD", "METAOBJECT", "EXCLUDED", "MANUAL_REVIEW"
    destination_field = Column(String, nullable=True)  # e.g., "custom.warranty"
    mapping_status = Column(String, default="pending")  # "pending", "approved"
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationship to project
    project = relationship("ProjectModel")


class MigrationJobModel(Base):
    __tablename__ = "migration_jobs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True, index=True)  # nullable for backward compat
    status = Column(String, default="idle") # idle, running, completed, failed, cancelled
    run_type = Column(String, default="full")  # test, full, delta, retry
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    # Progress metrics
    total_categories = Column(Integer, default=0)
    migrated_categories = Column(Integer, default=0)
    total_brands = Column(Integer, default=0)
    migrated_brands = Column(Integer, default=0)
    total_products = Column(Integer, default=0)
    migrated_products = Column(Integer, default=0)
    total_customers = Column(Integer, default=0)
    migrated_customers = Column(Integer, default=0)
    total_orders = Column(Integer, default=0)
    migrated_orders = Column(Integer, default=0)

    # Error tracking
    total_errors = Column(Integer, default=0)
    total_warnings = Column(Integer, default=0)
    total_skipped = Column(Integer, default=0)

    logs = relationship("LogModel", back_populates="job", cascade="all, delete-orphan")
    project = relationship("ProjectModel", back_populates="migration_jobs")

class LogModel(Base):
    __tablename__ = "logs"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("migration_jobs.id"), index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    level = Column(String) # INFO, WARNING, ERROR
    message = Column(Text)

    job = relationship("MigrationJobModel", back_populates="logs")


class EntityMappingModel(Base):
    """Source-to-destination ID mapping for migrated entities."""
    __tablename__ = "entity_mappings"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True, index=True)
    entity_type = Column(String, nullable=False)  # product, category, customer, order, brand, etc.
    source_id = Column(String, nullable=False)
    destination_id = Column(String, nullable=True)
    source_unique_key = Column(String, nullable=True)  # SKU, email, etc.
    destination_unique_key = Column(String, nullable=True)
    mapping_status = Column(String, default="pending")  # pending, mapped, failed, skipped
    first_run_id = Column(Integer, nullable=True)
    last_run_id = Column(Integer, nullable=True)
    metadata_json = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


# --- Pydantic Schemas ---

class SettingsSchema(BaseModel):
    bc_store_hash: str
    bc_client_id: str
    bc_access_token: str
    sf_store_name: str
    sf_access_token: str

    class Config:
        from_attributes = True

class ConnectionTestResult(BaseModel):
    bc_connected: bool
    sf_connected: bool
    counts: dict
    error: Optional[str] = None

class MigrationJobStatus(BaseModel):
    id: int
    status: str
    run_type: Optional[str] = "full"
    started_at: Optional[datetime.datetime] = None
    completed_at: Optional[datetime.datetime] = None
    total_categories: int
    migrated_categories: int
    total_brands: int
    migrated_brands: int
    total_products: int
    migrated_products: int
    total_customers: int
    migrated_customers: int
    total_orders: int
    migrated_orders: int
    total_errors: Optional[int] = 0
    total_warnings: Optional[int] = 0
    total_skipped: Optional[int] = 0

    class Config:
        from_attributes = True

class LogSchema(BaseModel):
    id: int
    timestamp: datetime.datetime
    level: str
    message: str

    class Config:
        from_attributes = True

class MigrationRequest(BaseModel):
    """Selective migration request - choose which entities to migrate."""
    entities: List[str] = ["categories", "brands", "products", "customers", "orders"]
    product_ids: Optional[List[int]] = None
    category_ids: Optional[List[int]] = None
    customer_ids: Optional[List[int]] = None
    order_ids: Optional[List[int]] = None

class PreviewPage(BaseModel):
    """Generic paginated preview response."""
    data: List[dict]
    page: int
    limit: int
    total: int
    total_pages: int


# --- Project Schemas ---

class ProjectCreate(BaseModel):
    project_name: str
    project_code: Optional[str] = None
    source_platform: str = "bigcommerce"
    destination_platform: str = "shopify"
    timezone: str = "UTC"
    source_currency: str = "USD"
    destination_currency: str = "USD"
    notes: Optional[str] = None

class ProjectUpdate(BaseModel):
    project_name: Optional[str] = None
    status: Optional[str] = None
    selected_modules: Optional[List[str]] = None
    notes: Optional[str] = None

class ProjectSchema(BaseModel):
    id: int
    project_name: str
    project_code: Optional[str] = None
    source_platform: str
    destination_platform: str
    timezone: str
    source_currency: str
    destination_currency: str
    status: str
    selected_modules: Optional[List[str]] = None
    notes: Optional[str] = None
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None

    class Config:
        from_attributes = True


class ConnectionCreate(BaseModel):
    platform: str  # "bigcommerce" or "shopify"
    # BigCommerce
    bc_store_hash: Optional[str] = None
    bc_client_id: Optional[str] = None
    bc_access_token: Optional[str] = None
    # Shopify
    sf_store_name: Optional[str] = None
    sf_access_token: Optional[str] = None
    sf_api_version: Optional[str] = None

class ConnectionSchema(BaseModel):
    id: int
    project_id: int
    platform: str
    bc_store_hash: Optional[str] = None
    bc_client_id: Optional[str] = None
    bc_access_token: Optional[str] = None
    sf_store_name: Optional[str] = None
    sf_access_token: Optional[str] = None
    sf_api_version: Optional[str] = None
    validation_status: str
    capabilities: Optional[dict] = None
    granted_scopes: Optional[list] = None
    missing_scopes: Optional[list] = None
    store_name_display: Optional[str] = None
    store_domain: Optional[str] = None
    last_validated_at: Optional[datetime.datetime] = None
    validation_error: Optional[str] = None
    created_at: Optional[datetime.datetime] = None

    class Config:
        from_attributes = True


# --- Mapping Rule Schemas ---
class MappingRuleSchema(BaseModel):
    id: int
    project_id: int
    entity_type: str
    source_field: str
    destination_type: str
    destination_field: Optional[str] = None
    mapping_status: str

    class Config:
        from_attributes = True


class MappingRuleUpdate(BaseModel):
    destination_type: str
    destination_field: Optional[str] = None
    mapping_status: Optional[str] = None


class ExclusionRequest(BaseModel):
    entity_type: str
    source_ids: List[str]


class ExclusionClearRequest(BaseModel):
    entity_type: str

