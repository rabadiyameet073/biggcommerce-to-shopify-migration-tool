import os
import hmac
import hashlib
import datetime
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()
from typing import Optional, List, Dict
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, RedirectResponse, HTMLResponse, StreamingResponse
import csv
import io
from sqlalchemy.orm import Session
import logging
import secrets
import httpx as httpx_client

from backend.database import engine, Base, get_db
from backend.models import (
    SettingsModel, SettingsSchema, ConnectionTestResult,
    MigrationJobModel, MigrationJobStatus, LogSchema, LogModel,
    MigrationRequest, PreviewPage,
    ProjectModel, ProjectCreate, ProjectUpdate, ProjectSchema,
    ConnectionModel, ConnectionCreate, ConnectionSchema,
    EntityMappingModel,
    MappingRuleModel, MappingRuleSchema, MappingRuleUpdate,
    ExclusionRequest, ExclusionClearRequest
)
from backend.services.bigcommerce_service import BigCommerceService
from backend.services.shopify_service import ShopifyService, clean_shopify_store_name
from backend.services.migration_service import MigrationService, CANCELLED_JOBS

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Create database tables
Base.metadata.create_all(bind=engine)

# Migration code to add lifecycle_status column if not present (SQLite)
from sqlalchemy import inspect, text
try:
    inspector = inspect(engine)

    # Check projects table columns
    projects_columns = [c['name'] for c in inspector.get_columns('projects')]
    if 'lifecycle_status' not in projects_columns:
        with engine.connect() as conn:
            conn.execute(text("ALTER TABLE projects ADD COLUMN lifecycle_status TEXT"))
            conn.commit()
            logger.info("Added lifecycle_status column to projects table")

    # Check migration_jobs table columns
    migration_jobs_columns = [c['name'] for c in inspector.get_columns('migration_jobs')]
    jobs_to_add = [
        ('project_id', 'INTEGER'),
        ('run_type', 'TEXT'),
        ('total_errors', 'INTEGER'),
        ('total_warnings', 'INTEGER'),
        ('total_skipped', 'INTEGER')
    ]
    for col_name, col_type in jobs_to_add:
        if col_name not in migration_jobs_columns:
            with engine.connect() as conn:
                conn.execute(text(f"ALTER TABLE migration_jobs ADD COLUMN {col_name} {col_type}"))
                conn.commit()
                logger.info(f"Added {col_name} column to migration_jobs table")
except Exception as e:
    logger.warning(f"Database migration check failed/already applied: {e}")

# A job that was running when the server stopped can never finish: mark it so the
# project is not blocked. Running the migration again skips what already reached Shopify.
try:
    from backend.database import SessionLocal as _SessionLocal
    _db = _SessionLocal()
    for _job in _db.query(MigrationJobModel).filter(MigrationJobModel.status.in_(["running", "pending"])).all():
        _job.status = "failed"
        _job.completed_at = datetime.datetime.utcnow()
        _db.add(LogModel(job_id=_job.id, level="ERROR",
                         message="Interrupted: the server stopped while this job was running. "
                                 "Start the migration again; records already in Shopify are skipped."))
    _db.commit()
    _db.close()
except Exception as e:
    logger.warning(f"Could not recover interrupted jobs: {e}")

app = FastAPI(title="BigCommerce to Shopify Migration Platform")

# Configure CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In development, allow Vite dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



def _get_bc_client_from_project(db: Session, project_id: int) -> BigCommerceService:
    """Get BigCommerce client from project-specific connection."""
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "bigcommerce"
    ).first()
    if not conn or not conn.bc_access_token:
        raise HTTPException(status_code=400, detail="BigCommerce connection not configured for this project.")
    return BigCommerceService(
        store_hash=conn.bc_store_hash,
        client_id=conn.bc_client_id,
        access_token=conn.bc_access_token
    )

def _get_sf_client_from_project(db: Session, project_id: int) -> ShopifyService:
    """Get Shopify client from project-specific connection."""
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify"
    ).first()
    if not conn or not conn.sf_access_token:
        raise HTTPException(status_code=400, detail="Shopify connection not configured for this project.")
    return ShopifyService(
        store_name=conn.sf_store_name,
        access_token=conn.sf_access_token
    )


# ═══════════════════════════════════════════════════════════════════════
# PROJECT ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/projects", response_model=ProjectSchema)
def create_project(project: ProjectCreate, db: Session = Depends(get_db)):
    """Create a new migration project."""
    # Generate project code if not provided
    code = project.project_code or f"PRJ-{secrets.token_hex(4).upper()}"

    db_project = ProjectModel(
        project_name=project.project_name,
        project_code=code,
        source_platform=project.source_platform,
        destination_platform=project.destination_platform,
        timezone=project.timezone,
        source_currency=project.source_currency,
        destination_currency=project.destination_currency,
        status="DRAFT",
        notes=project.notes
    )
    db.add(db_project)
    db.commit()
    db.refresh(db_project)
    return db_project


@app.get("/api/projects", response_model=list[ProjectSchema])
def list_projects(db: Session = Depends(get_db)):
    """List all migration projects."""
    projects = db.query(ProjectModel).order_by(ProjectModel.created_at.desc()).all()
    return projects


@app.get("/api/projects/{project_id}", response_model=ProjectSchema)
def get_project(project_id: int, db: Session = Depends(get_db)):
    """Get a single project by ID."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


@app.patch("/api/projects/{project_id}", response_model=ProjectSchema)
def update_project(project_id: int, update: ProjectUpdate, db: Session = Depends(get_db)):
    """Update project details."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    update_data = update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(project, field, value)

    project.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(project)
    return project


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db)):
    """Delete a project and all related data."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    # 1. Delete mapping rules
    db.query(MappingRuleModel).filter(MappingRuleModel.project_id == project_id).delete(synchronize_session=False)

    # 2. Delete connections
    db.query(ConnectionModel).filter(ConnectionModel.project_id == project_id).delete(synchronize_session=False)

    # 3. Delete entity mappings
    db.query(EntityMappingModel).filter(EntityMappingModel.project_id == project_id).delete(synchronize_session=False)

    # 4. Delete migration jobs and their logs
    job_ids = [j.id for j in db.query(MigrationJobModel).filter(MigrationJobModel.project_id == project_id).all()]
    if job_ids:
        db.query(LogModel).filter(LogModel.job_id.in_(job_ids)).delete(synchronize_session=False)
        db.query(MigrationJobModel).filter(MigrationJobModel.id.in_(job_ids)).delete(synchronize_session=False)

    # 5. Delete project
    db.delete(project)
    db.commit()
    return {"message": "Project deleted successfully."}


# ═══════════════════════════════════════════════════════════════════════
# PROJECT CONNECTION ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/projects/{project_id}/connections", response_model=ConnectionSchema)
def create_connection(project_id: int, conn: ConnectionCreate, db: Session = Depends(get_db)):
    """Add or update a platform connection for a project."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    # Check if connection already exists for this platform
    existing = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == conn.platform
    ).first()

    if existing:
        # Update existing connection
        if conn.bc_store_hash:
            existing.bc_store_hash = conn.bc_store_hash.strip()
        if conn.bc_client_id:
            existing.bc_client_id = conn.bc_client_id.strip()
        if conn.bc_access_token:
            existing.bc_access_token = conn.bc_access_token.strip()
        if conn.sf_store_name:
            existing.sf_store_name = clean_shopify_store_name(conn.sf_store_name)
        if conn.sf_access_token:
            existing.sf_access_token = conn.sf_access_token.strip()
        if conn.sf_api_version:
            existing.sf_api_version = conn.sf_api_version
        existing.validation_status = "NOT_TESTED"
        existing.updated_at = datetime.datetime.utcnow()
        db.commit()
        db.refresh(existing)
        return existing
    else:
        db_conn = ConnectionModel(
            project_id=project_id,
            platform=conn.platform,
            bc_store_hash=conn.bc_store_hash.strip() if conn.bc_store_hash else None,
            bc_client_id=conn.bc_client_id.strip() if conn.bc_client_id else None,
            bc_access_token=conn.bc_access_token.strip() if conn.bc_access_token else None,
            sf_store_name=clean_shopify_store_name(conn.sf_store_name) if conn.sf_store_name else None,
            sf_access_token=conn.sf_access_token.strip() if conn.sf_access_token else None,
            sf_api_version=conn.sf_api_version,
            validation_status="NOT_TESTED"
        )
        db.add(db_conn)
        db.commit()
        db.refresh(db_conn)

        # Update project status
        if project.status == "DRAFT":
            project.status = "CONNECTION_PENDING"
            db.commit()

        return db_conn


@app.get("/api/projects/{project_id}/connections", response_model=list[ConnectionSchema])
def get_connections(project_id: int, db: Session = Depends(get_db)):
    """List all connections for a project."""
    connections = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id
    ).all()
    return connections
@app.delete("/api/projects/{project_id}/connections/{connection_id}")
def delete_connection(project_id: int, connection_id: int, db: Session = Depends(get_db)):
    """Disconnect and delete a connection."""
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.id == connection_id,
        ConnectionModel.project_id == project_id
    ).first()
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found.")

    db.delete(conn)

    # Update project status if needed
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if project and project.status in ("CONNECTION_VALIDATED", "AUDIT_COMPLETE", "MAPPING_REQUIRED"):
        project.status = "CONNECTION_PENDING"

    db.commit()
    return {"message": "Disconnected and connection deleted successfully."}



@app.post("/api/projects/{project_id}/connections/{connection_id}/validate")
async def validate_connection(project_id: int, connection_id: int, db: Session = Depends(get_db)):
    """Validate a platform connection and update capability matrix."""
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.id == connection_id,
        ConnectionModel.project_id == project_id
    ).first()
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found.")

    if conn.platform == "bigcommerce":
        bc = BigCommerceService(
            store_hash=conn.bc_store_hash,
            client_id=conn.bc_client_id,
            access_token=conn.bc_access_token
        )
        is_connected = await bc.test_connection()
        capabilities = {}
        if is_connected:
            try:
                counts = await bc.get_counts()
                capabilities = {
                    "products": "AVAILABLE" if counts.get("products", 0) >= 0 else "ENDPOINT_UNAVAILABLE",
                    "categories": "AVAILABLE" if counts.get("categories", 0) >= 0 else "ENDPOINT_UNAVAILABLE",
                    "brands": "AVAILABLE" if counts.get("brands", 0) >= 0 else "ENDPOINT_UNAVAILABLE",
                    "customers": "AVAILABLE" if counts.get("customers", 0) >= 0 else "ENDPOINT_UNAVAILABLE",
                    "orders": "AVAILABLE" if counts.get("orders", 0) >= 0 else "ENDPOINT_UNAVAILABLE",
                }
                conn.store_name_display = conn.bc_store_hash
                conn.store_domain = f"store-{conn.bc_store_hash}.mybigcommerce.com"
            except Exception as e:
                capabilities = {"error": str(e)}
        conn.validation_status = "VALID" if is_connected else "INVALID"
        conn.capabilities = capabilities
        conn.last_validated_at = datetime.datetime.utcnow()
        conn.validation_error = None if is_connected else "Connection failed"

    elif conn.platform == "shopify":
        sf = ShopifyService(
            store_name=conn.sf_store_name,
            access_token=conn.sf_access_token
        )

        is_connected = False
        error_msg = "Connection failed"
        try:
            sf.validate_credentials()
            is_connected = await sf.test_connection()
            if not is_connected:
                error_msg = "Shopify connection failed. Please check your shop name and access token."
        except Exception as e:
            error_msg = str(e)

        capabilities = {}
        if is_connected:
            capabilities = {
                "products": "AVAILABLE",
                "collections": "AVAILABLE",
                "customers": "AVAILABLE",
                "orders": "AVAILABLE",
                "inventory": "AVAILABLE",
            }
            conn.store_name_display = conn.sf_store_name
            conn.store_domain = f"{conn.sf_store_name}.myshopify.com" if not conn.sf_store_name.endswith(".myshopify.com") else conn.sf_store_name

        conn.validation_status = "VALID" if is_connected else "INVALID"
        conn.capabilities = capabilities
        conn.last_validated_at = datetime.datetime.utcnow()
        conn.validation_error = None if is_connected else error_msg

    db.commit()
    db.refresh(conn)

    # If both connections are valid, update project status
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if project:
        bc_conn = db.query(ConnectionModel).filter(
            ConnectionModel.project_id == project_id,
            ConnectionModel.platform == "bigcommerce",
            ConnectionModel.validation_status == "VALID"
        ).first()
        sf_conn = db.query(ConnectionModel).filter(
            ConnectionModel.project_id == project_id,
            ConnectionModel.platform == "shopify",
            ConnectionModel.validation_status == "VALID"
        ).first()
        if bc_conn and sf_conn and project.status in ("DRAFT", "CONNECTION_PENDING"):
            project.status = "CONNECTION_VALIDATED"
            db.commit()

    return {
        "connection_id": conn.id,
        "platform": conn.platform,
        "validation_status": conn.validation_status,
        "capabilities": conn.capabilities,
        "store_name": conn.store_name_display,
        "store_domain": conn.store_domain,
        "last_validated_at": str(conn.last_validated_at) if conn.last_validated_at else None,
        "error": conn.validation_error
    }


# ═══════════════════════════════════════════════════════════════════════
# PROJECT MODULES ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

# Module definitions with dependencies
MODULE_REGISTRY = {
    "brands": {"label": "Brands", "icon": "🏷️", "hard_deps": [], "recommended_deps": [], "description": "Brand → Vendor mapping"},
    "categories": {"label": "Categories & Collections", "icon": "📂", "hard_deps": [], "recommended_deps": ["navigation"], "description": "Category → Collection conversion"},
    "products": {"label": "Products", "icon": "📦", "hard_deps": [], "recommended_deps": ["brands", "categories"], "description": "Products with options & variants"},
    "product_variants": {"label": "Product Variants", "icon": "🔀", "hard_deps": ["products"], "recommended_deps": [], "description": "Options and variant mapping"},
    "product_media": {"label": "Product Media", "icon": "🖼️", "hard_deps": ["products"], "recommended_deps": ["product_variants"], "description": "Images and video upload"},
    "inventory": {"label": "Inventory", "icon": "📊", "hard_deps": ["products", "product_variants"], "recommended_deps": [], "description": "Inventory levels & locations"},
    "customers": {"label": "Customers", "icon": "👥", "hard_deps": [], "recommended_deps": ["customer_groups"], "description": "Customer profiles & addresses"},
    "customer_addresses": {"label": "Customer Addresses", "icon": "📍", "hard_deps": ["customers"], "recommended_deps": [], "description": "Multiple addresses per customer"},
    "customer_groups": {"label": "Customer Groups", "icon": "👨‍👩‍👧‍👦", "hard_deps": [], "recommended_deps": ["customers"], "description": "Groups → Tags + Segments"},
    "store_credit": {"label": "Store Credit", "icon": "💰", "hard_deps": ["customers"], "recommended_deps": [], "description": "Financial: credit balance migration"},
    "gift_cards": {"label": "Gift Cards", "icon": "🎁", "hard_deps": [], "recommended_deps": ["customers"], "description": "Gift card products & issued certificates"},
    "orders": {"label": "Orders", "icon": "📋", "hard_deps": ["customers"], "recommended_deps": ["products", "product_variants"], "description": "Historical orders with line items"},
    "transactions": {"label": "Transactions", "icon": "💳", "hard_deps": ["orders"], "recommended_deps": [], "description": "Payment transaction history"},
    "fulfillments": {"label": "Fulfillments & Tracking", "icon": "🚚", "hard_deps": ["orders"], "recommended_deps": [], "description": "Shipment and tracking data"},
    "refunds": {"label": "Refunds", "icon": "↩️", "hard_deps": ["orders", "transactions"], "recommended_deps": ["fulfillments"], "description": "Full and partial refunds"},
    "pages": {"label": "Pages", "icon": "📄", "hard_deps": [], "recommended_deps": [], "description": "CMS pages content"},
    "blogs": {"label": "Blogs & Articles", "icon": "📝", "hard_deps": [], "recommended_deps": [], "description": "Blog posts and articles"},
    "navigation": {"label": "Navigation", "icon": "🗂️", "hard_deps": [], "recommended_deps": ["categories", "pages", "blogs"], "description": "Menu structure"},
    "redirects": {"label": "URL Redirects", "icon": "🔗", "hard_deps": [], "recommended_deps": ["products", "categories", "pages"], "description": "SEO redirect rules"},
    "discounts": {"label": "Discounts & Coupons", "icon": "🏷️", "hard_deps": [], "recommended_deps": ["products", "categories", "customers"], "description": "Coupon and promotion rules"},
}


@app.get("/api/modules")
def get_available_modules():
    """Get all available migration modules with dependency info."""
    return MODULE_REGISTRY


@app.get("/api/projects/{project_id}/modules")
def get_project_modules(project_id: int, db: Session = Depends(get_db)):
    """Get selected modules for a project with dependency resolution."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    selected = project.selected_modules or []

    # Build resolved list with dependency info
    resolved = []
    for key, mod in MODULE_REGISTRY.items():
        is_selected = key in selected
        missing_hard = [d for d in mod["hard_deps"] if d not in selected]
        missing_recommended = [d for d in mod["recommended_deps"] if d not in selected]

        resolved.append({
            "key": key,
            **mod,
            "selected": is_selected,
            "missing_hard_deps": missing_hard if is_selected else [],
            "missing_recommended_deps": missing_recommended if is_selected else [],
            "blocked": len(missing_hard) > 0 and is_selected,
        })

    return {"selected": selected, "modules": resolved}


@app.put("/api/projects/{project_id}/modules")
def update_project_modules(project_id: int, body: dict, db: Session = Depends(get_db)):
    """Update selected modules for a project. Save exactly what is sent."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    selected = set(body.get("modules", []))

    # Verify module keys are valid
    selected = {k for k in selected if k in MODULE_REGISTRY}

    project.selected_modules = list(selected)
    if project.status in ("CONNECTION_VALIDATED", "AUDIT_COMPLETE"):
        project.status = "MAPPING_REQUIRED"
    project.updated_at = datetime.datetime.utcnow()
    db.commit()

    # Compute dependency warnings
    warnings = []
    for key in selected:
        mod = MODULE_REGISTRY[key]
        missing_hard = [d for d in mod["hard_deps"] if d not in selected]
        if missing_hard:
            warnings.append({
                "module": key,
                "missing_hard_deps": missing_hard,
                "message": f"{mod['label']} requires {', '.join(MODULE_REGISTRY[d]['label'] for d in missing_hard)} to be selected for dependency validation."
            })

    message = f"Selected {len(selected)} modules"
    if warnings:
        message += f" ({len(warnings)} dependency warning{'s' if len(warnings) > 1 else ''})"

    return {
        "selected": list(selected),
        "warnings": warnings,
        "message": message
    }


# ═══════════════════════════════════════════════════════════════════════
# PROJECT LIFECYCLE & MAPPING ENGINE ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

DEFAULT_PRODUCT_MAPPINGS = [
    {"entity_type": "product", "source_field": "Name", "destination_type": "DIRECT", "destination_field": "title", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Description", "destination_type": "DIRECT", "destination_field": "body_html", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Brand", "destination_type": "DIRECT", "destination_field": "vendor", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Categories", "destination_type": "DIRECT", "destination_field": "collections", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "SKU", "destination_type": "DIRECT", "destination_field": "sku", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Price", "destination_type": "DIRECT", "destination_field": "price", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Sale Price", "destination_type": "DIRECT", "destination_field": "sale_price", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Retail Price", "destination_type": "DIRECT", "destination_field": "compare_at_price", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "UPC/GTIN", "destination_type": "DIRECT", "destination_field": "barcode", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Weight", "destination_type": "DIRECT", "destination_field": "weight", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Width", "destination_type": "METAFIELD", "destination_field": "custom.width", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Height", "destination_type": "METAFIELD", "destination_field": "custom.height", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Depth", "destination_type": "METAFIELD", "destination_field": "custom.depth", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Warranty", "destination_type": "METAFIELD", "destination_field": "custom.warranty", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Availability text", "destination_type": "METAFIELD", "destination_field": "custom.availability", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Search Keywords", "destination_type": "TAG", "destination_field": "search_keywords", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Page Title", "destination_type": "DIRECT", "destination_field": "seo_title", "mapping_status": "approved"},
    {"entity_type": "product", "source_field": "Meta Description", "destination_type": "DIRECT", "destination_field": "seo_description", "mapping_status": "approved"},
]

LIFECYCLE_PHASES_DEFINITION = [
    {"id": 1, "name": "Connect", "description": "Configure and validate BigCommerce & Shopify connections.", "status": "PENDING"},
    {"id": 2, "name": "Audit", "description": "Export counts, discover custom fields and features, and assess volumes.", "status": "PENDING"},
    {"id": 3, "name": "Select scope", "description": "Choose migration modules and resolve dependency mappings.", "status": "PENDING"},
    {"id": 4, "name": "Export", "description": "Export immutable BigCommerce raw data into JSONL checkpoints.", "status": "PENDING"},
    {"id": 5, "name": "Normalize", "description": "Convert BigCommerce raw data to canonical platform-independent models.", "status": "PENDING"},
    {"id": 6, "name": "Map", "description": "Apply direct and custom field mapping rules (e.g. metafields, tags).", "status": "PENDING"},
    {"id": 7, "name": "Validate", "description": "Run automated verification checks to flag duplicates or invalid values.", "status": "PENDING"},
    {"id": 8, "name": "Dry run", "description": "Generate Shopify payloads without executing mutations to preview output.", "status": "PENDING"},
    {"id": 9, "name": "Test migration", "description": "Import a small subset of records and read back to verify correctness.", "status": "PENDING"},
    {"id": 10, "name": "Full migration", "description": "Run the initial bulk import sequence in correct module order.", "status": "PENDING"},
    {"id": 11, "name": "Delta migration", "description": "Import records created or updated after cutoff, sync inventory levels.", "status": "PENDING"},
    {"id": 12, "name": "Cutover", "description": "Freeze source store, run final delta, import redirects, and point domain.", "status": "PENDING"},
    {"id": 13, "name": "Reconciliation", "description": "Compare final counts and value mapping logs to compile sign-off report.", "status": "PENDING"},
    {"id": 14, "name": "Archive", "description": "Revoke credentials, apply data retention policy, and archive project.", "status": "PENDING"},
]

@app.get("/api/projects/{project_id}/lifecycle")
def get_project_lifecycle(project_id: int, db: Session = Depends(get_db)):
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    lifecycle_state = project.lifecycle_status or {}

    # Check connection status
    bc_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "bigcommerce",
        ConnectionModel.validation_status == "VALID"
    ).first()
    sf_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify",
        ConnectionModel.validation_status == "VALID"
    ).first()
    connections_valid = bc_conn is not None and sf_conn is not None

    # Check if a completed migration job exists for the project
    has_completed_job = db.query(MigrationJobModel).filter(
        MigrationJobModel.project_id == project_id,
        MigrationJobModel.status == "completed"
    ).count() > 0

    # Check if modules are selected
    has_modules = len(project.selected_modules or []) > 0

    # Check if mapping rules exist
    has_mappings = db.query(MappingRuleModel).filter(MappingRuleModel.project_id == project_id).count() > 0

    # Project in a completed or post-migration state
    project_completed = project.status in ("COMPLETE", "DELTA_PENDING", "DELTA_RUNNING", "RECONCILIATION", "ARCHIVED")
    project_past_audit = project.status in ("AUDIT_COMPLETE", "MAPPING_REQUIRED", "READY_FOR_TEST", "TEST_RUNNING", "TEST_REVIEW", "READY_FOR_FULL", "FULL_RUNNING", "COMPLETE", "DELTA_PENDING", "DELTA_RUNNING", "RECONCILIATION", "ARCHIVED")

    def resolve_phase_status(phase_id):
        """Determine phase status using: explicit overrides > auto-inference > sequential unlock."""
        p_id = str(phase_id)

        # 1. Explicit override from stored lifecycle_state always wins
        if lifecycle_state.get(p_id) == "COMPLETE":
            return "COMPLETE"

        # 2. Auto-inference from actual project state and migration jobs
        if phase_id == 1:
            return "COMPLETE" if connections_valid else "ACTION_REQUIRED"

        if phase_id == 2:
            if project_past_audit or has_completed_job:
                return "COMPLETE"
            return "COMPLETE" if connections_valid and project_past_audit else ("ACTION_REQUIRED" if connections_valid else "LOCKED")

        if phase_id == 3:
            if has_completed_job or project_completed:
                return "COMPLETE"
            if has_modules:
                return "COMPLETE"
            return "ACTION_REQUIRED" if connections_valid else "LOCKED"

        if phase_id == 4:  # Export
            if has_completed_job or project_completed:
                return "COMPLETE"
            # Unlocked if scope is selected
            return "PENDING" if has_modules else "LOCKED"

        if phase_id == 5:  # Normalize
            if has_completed_job or project_completed:
                return "COMPLETE"
            # Unlocked after export
            prev_done = resolve_phase_status(4) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 6:  # Map
            if has_completed_job or project_completed:
                return "COMPLETE"
            if has_mappings:
                return "COMPLETE"
            return "ACTION_REQUIRED" if has_modules else "LOCKED"

        if phase_id == 7:  # Validate
            if has_completed_job or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(6) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 8:  # Dry run
            if has_completed_job or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(7) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 9:  # Test migration
            if has_completed_job or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(8) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 10:  # Full migration
            if has_completed_job or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(9) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 11:  # Delta migration
            if project_completed:
                return "COMPLETE"
            return "PENDING" if (has_completed_job or resolve_phase_status(10) == "COMPLETE") else "LOCKED"

        if phase_id == 12:  # Cutover
            if project.status in ("RECONCILIATION", "ARCHIVED") or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(11) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 13:  # Reconciliation
            if project.status == "ARCHIVED" or project_completed:
                return "COMPLETE"
            prev_done = resolve_phase_status(12) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        if phase_id == 14:  # Archive
            if project.status == "ARCHIVED":
                return "COMPLETE"
            prev_done = resolve_phase_status(13) == "COMPLETE"
            return "PENDING" if prev_done else "LOCKED"

        return "LOCKED"

    # Calculate status for each phase
    phases = []
    for phase_def in LIFECYCLE_PHASES_DEFINITION:
        phases.append({
            "id": phase_def["id"],
            "name": phase_def["name"],
            "description": phase_def["description"],
            "status": resolve_phase_status(phase_def["id"])
        })

    return phases

@app.post("/api/projects/{project_id}/lifecycle/advance/{phase_id}")
def advance_project_lifecycle(project_id: int, phase_id: int, db: Session = Depends(get_db)):
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    # Create a NEW dict copy to ensure SQLAlchemy detects the JSON mutation
    lifecycle_state = dict(project.lifecycle_status or {})
    lifecycle_state[str(phase_id)] = "COMPLETE"
    project.lifecycle_status = lifecycle_state

    # Smart status advancement based on phase
    if phase_id == 2:
        if project.status in ("DRAFT", "CONNECTION_PENDING", "CONNECTION_VALIDATED"):
            project.status = "AUDIT_COMPLETE"
    elif phase_id == 3:
        if project.status in ("DRAFT", "CONNECTION_PENDING", "CONNECTION_VALIDATED", "AUDIT_COMPLETE"):
            project.status = "MAPPING_REQUIRED"
    elif phase_id == 6:
        if project.status in ("MAPPING_REQUIRED", "AUDIT_COMPLETE"):
            project.status = "READY_FOR_TEST"
    elif phase_id == 8:
        if project.status in ("READY_FOR_TEST",):
            project.status = "READY_FOR_TEST"
    elif phase_id == 9:
        if project.status in ("READY_FOR_TEST", "TEST_RUNNING", "TEST_REVIEW"):
            project.status = "READY_FOR_FULL"
    elif phase_id == 10:
        project.status = "COMPLETE"
    elif phase_id == 14:
        project.status = "ARCHIVED"

    # Use flag_modified to ensure SQLAlchemy detects the JSON change
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(project, "lifecycle_status")

    db.commit()
    db.refresh(project)
    return {"message": f"Phase {phase_id} marked as COMPLETE.", "lifecycle_status": project.lifecycle_status, "project_status": project.status}

@app.get("/api/projects/{project_id}/mappings", response_model=list[MappingRuleSchema])
def get_project_mappings(project_id: int, db: Session = Depends(get_db)):
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    rules = db.query(MappingRuleModel).filter(MappingRuleModel.project_id == project_id).all()
    if not rules:
        rules = []
        for default_rule in DEFAULT_PRODUCT_MAPPINGS:
            db_rule = MappingRuleModel(
                project_id=project_id,
                entity_type=default_rule["entity_type"],
                source_field=default_rule["source_field"],
                destination_type=default_rule["destination_type"],
                destination_field=default_rule["destination_field"],
                mapping_status=default_rule["mapping_status"]
            )
            db.add(db_rule)
            rules.append(db_rule)
        db.commit()
        for r in rules:
            db.refresh(r)

    return rules

@app.put("/api/projects/{project_id}/mappings/{mapping_id}", response_model=MappingRuleSchema)
def update_mapping_rule(project_id: int, mapping_id: int, update: MappingRuleUpdate, db: Session = Depends(get_db)):
    rule = db.query(MappingRuleModel).filter(
        MappingRuleModel.id == mapping_id,
        MappingRuleModel.project_id == project_id
    ).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Mapping rule not found.")

    rule.destination_type = update.destination_type
    rule.destination_field = update.destination_field
    if update.mapping_status:
        rule.mapping_status = update.mapping_status
    rule.updated_at = datetime.datetime.utcnow()

    db.commit()
    db.refresh(rule)
    return rule

@app.post("/api/projects/{project_id}/mappings/reset")
def reset_project_mappings(project_id: int, db: Session = Depends(get_db)):
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    db.query(MappingRuleModel).filter(MappingRuleModel.project_id == project_id).delete()
    db.commit()

    rules = []
    for default_rule in DEFAULT_PRODUCT_MAPPINGS:
        db_rule = MappingRuleModel(
            project_id=project_id,
            entity_type=default_rule["entity_type"],
            source_field=default_rule["source_field"],
            destination_type=default_rule["destination_type"],
            destination_field=default_rule["destination_field"],
            mapping_status=default_rule["mapping_status"]
        )
        db.add(db_rule)
        rules.append(db_rule)
    db.commit()

    return {"message": "Mappings reset to default settings."}


# ═══════════════════════════════════════════════════════════════════════
# PROJECT MIGRATION ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects/{project_id}/stats")
async def get_project_stats(project_id: int, db: Session = Depends(get_db)):
    """Get source store counts for a project."""
    counts = {"products": 0, "categories": 0, "brands": 0, "customers": 0, "orders": 0}
    bc_connected = False
    sf_connected = False

    bc_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "bigcommerce"
    ).first()
    if bc_conn and bc_conn.validation_status == "VALID":
        bc_connected = True
        try:
            bc = BigCommerceService(
                store_hash=bc_conn.bc_store_hash,
                client_id=bc_conn.bc_client_id,
                access_token=bc_conn.bc_access_token
            )
            counts = await bc.get_counts()
        except Exception:
            pass

    sf_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify"
    ).first()
    if sf_conn and sf_conn.validation_status == "VALID":
        sf_connected = True

    # Get latest migration job stats
    latest_job = db.query(MigrationJobModel).filter(
        MigrationJobModel.project_id == project_id
    ).order_by(MigrationJobModel.id.desc()).first()

    return {
        "source_counts": counts,
        "bc_connected": bc_connected,
        "sf_connected": sf_connected,
        "latest_job": MigrationJobStatus.model_validate(latest_job) if latest_job else None,
    }


@app.post("/api/projects/{project_id}/migrate")
def start_project_migration(
    project_id: int,
    migration_req: MigrationRequest = None,
    background_tasks: BackgroundTasks = None,
    db: Session = Depends(get_db)
):
    """Start a migration for a specific project."""
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    # Check for active migration (a just-created job is "pending" until the worker picks it up)
    active_job = db.query(MigrationJobModel).filter(
        MigrationJobModel.project_id == project_id,
        MigrationJobModel.status.in_(["running", "pending"])
    ).first()
    if active_job:
        raise HTTPException(status_code=400, detail="A migration is already in progress for this project.")

    # Get connections
    bc_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "bigcommerce"
    ).first()
    sf_conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify"
    ).first()

    if not bc_conn or not sf_conn:
        raise HTTPException(status_code=400, detail="Both BigCommerce and Shopify connections required.")
    if bc_conn.validation_status != "VALID" or sf_conn.validation_status != "VALID":
        raise HTTPException(status_code=400, detail="Test both store connections (both must show as connected) before starting.")

    allowed = {"brands", "categories", "products", "customers", "orders"}
    if migration_req and not [e for e in migration_req.entities if e in allowed]:
        raise HTTPException(status_code=400, detail="Choose at least one of: brands, categories, products, customers, orders.")

    # Create job
    job = MigrationJobModel(project_id=project_id, status="pending")
    db.add(job)
    db.commit()
    db.refresh(job)

    bc_creds = {
        "bc_store_hash": bc_conn.bc_store_hash,
        "bc_client_id": bc_conn.bc_client_id,
        "bc_access_token": bc_conn.bc_access_token
    }
    sf_creds = {
        "sf_store_name": sf_conn.sf_store_name,
        "sf_access_token": sf_conn.sf_access_token
    }

    migration_config = None
    if migration_req:
        migration_config = {
            "entities": migration_req.entities,
            "product_ids": migration_req.product_ids,
            "category_ids": migration_req.category_ids,
            "customer_ids": migration_req.customer_ids,
            "order_ids": migration_req.order_ids,
        }

    migrator = MigrationService(job.id)
    background_tasks.add_task(migrator.run_migration, bc_creds, sf_creds, migration_config)

    # Update project status
    project.status = "FULL_RUNNING"
    db.commit()

    return {"job_id": job.id, "status": "pending", "project_id": project_id}


@app.get("/api/projects/{project_id}/migration/status")
def get_project_migration_status(project_id: int, db: Session = Depends(get_db)):
    """Get migration status for a specific project."""
    latest_job = db.query(MigrationJobModel).filter(
        MigrationJobModel.project_id == project_id
    ).order_by(MigrationJobModel.id.desc()).first()

    if not latest_job:
        return {"status": "idle", "job": None, "logs": []}

    logs = db.query(LogModel).filter(LogModel.job_id == latest_job.id).order_by(LogModel.timestamp.desc()).limit(50).all()
    logs.reverse()

    return {
        "status": latest_job.status,
        "job": MigrationJobStatus.model_validate(latest_job),
        "logs": [LogSchema.model_validate(log) for log in logs]
    }


@app.post("/api/projects/{project_id}/migration/cancel")
def cancel_project_migration(project_id: int, db: Session = Depends(get_db)):
    """Cancel the active migration job for a specific project."""
    active_job = db.query(MigrationJobModel).filter(
        MigrationJobModel.project_id == project_id,
        MigrationJobModel.status.in_(["running", "pending"])
    ).first()
    if not active_job:
        raise HTTPException(status_code=400, detail="No active migration to cancel for this project.")

    active_job.status = "cancelled"
    db.commit()

    # Flag in global CANCELLED_JOBS dictionary
    CANCELLED_JOBS[active_job.id] = True

    return {"message": "Cancellation request submitted."}


# ═══════════════════════════════════════════════════════════════════════
# LEGACY ENDPOINTS (preserved for backward compatibility)
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/settings", response_model=ConnectionTestResult)
async def test_settings(settings: SettingsSchema, db: Session = Depends(get_db)):
    """Test connections for both platforms directly without project context."""
    bc_connected = False
    counts = {}
    error_msg = None

    # Check if BigCommerce credentials are provided and not placeholders
    has_bc = (
        settings.bc_store_hash and
        settings.bc_store_hash.strip() != "placeholder" and
        settings.bc_client_id and
        settings.bc_client_id.strip() != "placeholder" and
        settings.bc_access_token and
        settings.bc_access_token.strip() != "placeholder"
    )

    if has_bc:
        try:
            bc = BigCommerceService(
                store_hash=settings.bc_store_hash,
                client_id=settings.bc_client_id,
                access_token=settings.bc_access_token
            )
            bc_connected = await bc.test_connection()
        except Exception as e:
            logger.error(f"BigCommerce settings validation error: {e}")
            bc_connected = False
            error_msg = f"BigCommerce: {str(e)}"

    # Check if Shopify credentials are provided and not placeholders
    has_sf = (
        settings.sf_store_name and
        settings.sf_store_name.strip() != "placeholder" and
        settings.sf_access_token and
        settings.sf_access_token.strip() != "placeholder"
    )

    sf_connected = False
    if has_sf:
        try:
            sf = ShopifyService(
                store_name=settings.sf_store_name,
                access_token=settings.sf_access_token
            )
            sf.validate_credentials()
            sf_connected = await sf.test_connection()
        except Exception as e:
            logger.error(f"Shopify settings validation error: {e}")
            sf_connected = False
            error_msg = f"Shopify: {str(e)}" if not error_msg else f"{error_msg} | Shopify: {str(e)}"

    return ConnectionTestResult(
        bc_connected=bc_connected,
        sf_connected=sf_connected,
        counts=counts,
        error=error_msg
    )

# ─── Preview / Data Browse Endpoints ─────────────────────────────────

@app.get("/api/preview/products", response_model=PreviewPage)
async def preview_products(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce products with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_products_page(page=page, limit=limit)

@app.get("/api/preview/categories", response_model=PreviewPage)
async def preview_categories(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce categories with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_categories_page(page=page, limit=limit)

@app.get("/api/preview/brands", response_model=PreviewPage)
async def preview_brands(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce brands with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_brands_page(page=page, limit=limit)

@app.get("/api/preview/customers", response_model=PreviewPage)
async def preview_customers(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce customers with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_customers_page(page=page, limit=limit)

@app.get("/api/preview/orders", response_model=PreviewPage)
async def preview_orders(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce orders with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_orders_page(page=page, limit=limit)

@app.get("/api/preview/product_variants", response_model=PreviewPage)
async def preview_product_variants(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce product variants with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_variants_page(page=page, limit=limit)

@app.get("/api/preview/inventory", response_model=PreviewPage)
async def preview_inventory(
    project_id: int = Query(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """Browse BigCommerce inventory with pagination."""
    bc = _get_bc_client_from_project(db, project_id)
    return await bc.get_inventory_page(page=page, limit=limit)

# ─── Migration Endpoints ─────────────────────────────────────────────

# Legacy non-project migration endpoints removed

# ─── Shopify OAuth Flow ──────────────────────────────────────────────

SHOPIFY_CLIENT_ID = os.environ.get("SHOPIFY_CLIENT_ID", "")
SHOPIFY_CLIENT_SECRET = os.environ.get("SHOPIFY_CLIENT_SECRET", "")
SHOPIFY_SCOPES = os.environ.get("SHOPIFY_SCOPES", "read_products,write_products,read_customers,write_customers,read_orders,write_orders,read_inventory,write_inventory")
APP_URL = os.environ.get("APP_URL", "http://localhost:8000")
SHOPIFY_REDIRECT_URI = os.environ.get("SHOPIFY_REDIRECT_URI", f"{APP_URL}/api/shopify/callback")
_oauth_states: dict = {}


def verify_shopify_hmac(query_params: dict) -> bool:
    """Verify HMAC signature from Shopify to ensure request authenticity."""
    hmac_value = query_params.get("hmac")
    if not hmac_value:
        return False
    # Build the message by sorting params (excluding hmac)
    params = {k: v for k, v in query_params.items() if k != "hmac"}
    sorted_params = "&".join(f"{k}={v}" for k, v in sorted(params.items()))
    digest = hmac.new(
        SHOPIFY_CLIENT_SECRET.encode("utf-8"),
        sorted_params.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(digest, hmac_value)


@app.get("/api/shopify/install")
async def shopify_install(shop: str = Query(...), db: Session = Depends(get_db)):
    """
    Standard Shopify app install entry point.
    Any store owner visits: /api/shopify/install?shop=their-store.myshopify.com
    This redirects to Shopify's OAuth consent screen.
    After install, a project is auto-created for the store.
    """
    import urllib.parse

    # Normalize the shop domain
    shop = clean_shopify_store_name(shop)
    if not shop or not shop.endswith(".myshopify.com"):
        raise HTTPException(status_code=400, detail="Invalid shop domain. Please use: your-store.myshopify.com")

    # Generate state with install marker
    state = f"install|{shop}|{secrets.token_hex(16)}"
    _oauth_states[state] = True

    encoded_state = urllib.parse.quote(state)
    encoded_redirect_uri = urllib.parse.quote(SHOPIFY_REDIRECT_URI)

    auth_url = (
        f"https://{shop}/admin/oauth/authorize"
        f"?client_id={SHOPIFY_CLIENT_ID}"
        f"&scope={SHOPIFY_SCOPES}"
        f"&redirect_uri={encoded_redirect_uri}"
        f"&state={encoded_state}"
    )
    return RedirectResponse(url=auth_url)


@app.get("/api/shopify/auth")
async def shopify_auth(
    project_id: int,
    shop: Optional[str] = None,
    redirect_back: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Start Shopify OAuth — redirects to Shopify authorization page."""
    import urllib.parse

    # Find connection for project to get store name
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify"
    ).first()

    # Determine store: from query param, then from connection, then error
    store = None
    if shop:
        store = clean_shopify_store_name(shop)
    elif conn and conn.sf_store_name:
        store = clean_shopify_store_name(conn.sf_store_name)

    if not store or not store.endswith(".myshopify.com"):
        raise HTTPException(
            status_code=400,
            detail="Shopify store name is required. Please enter your store name (e.g., my-store.myshopify.com) before connecting via OAuth."
        )

    state = f"{project_id}|{secrets.token_hex(16)}"
    if redirect_back:
        state = f"{project_id}|{redirect_back}|{secrets.token_hex(16)}"
    _oauth_states[state] = True

    encoded_state = urllib.parse.quote(state)
    encoded_redirect_uri = urllib.parse.quote(SHOPIFY_REDIRECT_URI)

    auth_url = (
        f"https://{store}/admin/oauth/authorize"
        f"?client_id={SHOPIFY_CLIENT_ID}"
        f"&scope={SHOPIFY_SCOPES}"
        f"&redirect_uri={encoded_redirect_uri}"
        f"&state={encoded_state}"
    )
    return RedirectResponse(url=auth_url)


@app.get("/api/shopify/callback")
async def shopify_callback(
    code: str = Query(...),
    state: str = Query(...),
    shop: str = Query(...),
    db: Session = Depends(get_db)
):
    """Handle Shopify OAuth callback — exchange code for permanent access token."""
    if state not in _oauth_states:
        raise HTTPException(status_code=400, detail="Invalid OAuth state")
    del _oauth_states[state]

    # Parse state to determine flow type
    parts = state.split("|")
    is_install_flow = parts[0] == "install"

    if is_install_flow:
        # Install flow: state = "install|shop_domain|nonce"
        # We need to create a project for the new store
        project_id = None
        redirect_back = "/"
    else:
        # Existing project OAuth flow: state = "project_id|nonce" or "project_id|redirect_back|nonce"
        try:
            project_id = int(parts[0])
            redirect_back = "/"
            if len(parts) == 3:
                redirect_back = parts[1]
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid OAuth state formatting")

    # Exchange authorization code for access token
    async with httpx_client.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"https://{shop}/admin/oauth/access_token",
            json={
                "client_id": SHOPIFY_CLIENT_ID,
                "client_secret": SHOPIFY_CLIENT_SECRET,
                "code": code
            }
        )

    if res.status_code != 200:
        return HTMLResponse(
            content=(
                "<html><body style='background:#111;color:#f44;font-family:sans-serif;padding:40px;'>"
                f"<h1>❌ Failed to connect Shopify</h1><pre>{res.text}</pre></body></html>"
            ),
            status_code=400
        )

    access_token = res.json().get("access_token")
    if not access_token:
        raise HTTPException(status_code=400, detail="No access_token in response")

    store_name = shop.replace(".myshopify.com", "")

    # For install flow: auto-create a project for this store
    if is_install_flow:
        # Check if a project already exists for this store
        existing_conn = db.query(ConnectionModel).filter(
            ConnectionModel.platform == "shopify",
            ConnectionModel.sf_store_name == store_name
        ).first()

        if existing_conn:
            # Update existing connection with new token
            project_id = existing_conn.project_id
            existing_conn.sf_access_token = access_token
            existing_conn.validation_status = "VALID"
            existing_conn.store_name_display = store_name
            existing_conn.store_domain = f"{store_name}.myshopify.com"
            existing_conn.last_validated_at = datetime.datetime.utcnow()
            existing_conn.validation_error = None
            db.commit()
        else:
            # Create new project for this store
            new_project = ProjectModel(
                project_name=f"{store_name} Migration",
                project_code=f"PRJ-{secrets.token_hex(4).upper()}",
                source_platform="bigcommerce",
                destination_platform="shopify",
                status="CONNECTION_PENDING",
                notes=f"Auto-created via Shopify app install for {shop}"
            )
            db.add(new_project)
            db.commit()
            db.refresh(new_project)
            project_id = new_project.id

            # Create shopify connection
            conn = ConnectionModel(
                project_id=project_id,
                platform="shopify",
                sf_store_name=store_name,
                sf_access_token=access_token,
                validation_status="VALID",
                store_name_display=store_name,
                store_domain=f"{store_name}.myshopify.com",
                last_validated_at=datetime.datetime.utcnow()
            )
            db.add(conn)
            db.commit()

        logger.info(f"Shopify app installed for shop {shop}, project {project_id}")

        # Redirect to the app frontend
        frontend_url = APP_URL
        return HTMLResponse(content=f"""
        <html><body style="background:#0a0a0a;color:#0f8;font-family:sans-serif;
            display:flex;align-items:center;justify-content:center;height:100vh;">
        <div style="text-align:center;">
            <h1 style="font-size:3rem;">✅ App Installed Successfully!</h1>
            <p style="font-size:1.2rem;color:#aaa;">StoreMigrate has been connected to <strong style="color:#0f8;">{shop}</strong></p>
            <p style="font-size:1rem;color:#666;">A migration project has been created for your store. Redirecting…</p>
            <script>setTimeout(()=>window.location.href='{frontend_url}',3000);</script>
        </div>
        </body></html>
        """)

    # ── Existing project OAuth flow ──
    conn = db.query(ConnectionModel).filter(
        ConnectionModel.project_id == project_id,
        ConnectionModel.platform == "shopify"
    ).first()

    if not conn:
        conn = ConnectionModel(
            project_id=project_id,
            platform="shopify",
            validation_status="NOT_TESTED"
        )
        db.add(conn)

    conn.sf_store_name = store_name
    conn.sf_access_token = access_token
    conn.validation_status = "VALID"
    conn.store_name_display = store_name
    conn.store_domain = f"{store_name}.myshopify.com"
    conn.last_validated_at = datetime.datetime.utcnow()
    conn.validation_error = None

    # Update project status if both connections valid
    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if project:
        bc_conn = db.query(ConnectionModel).filter(
            ConnectionModel.project_id == project_id,
            ConnectionModel.platform == "bigcommerce",
            ConnectionModel.validation_status == "VALID"
        ).first()
        if bc_conn and project.status in ("DRAFT", "CONNECTION_PENDING"):
            project.status = "CONNECTION_VALIDATED"

    db.commit()

    logger.info(f"Shopify OAuth successful for project {project_id}, shop {shop}, token saved.")

    return HTMLResponse(content=f"""
    <html><body style="background:#0a0a0a;color:#0f8;font-family:sans-serif;
        display:flex;align-items:center;justify-content:center;height:100vh;">
    <div style="text-align:center;">
        <h1 style="font-size:3rem;">✅ Shopify Connected!</h1>
        <p style="font-size:1.2rem;color:#aaa;">Access token saved to project. Redirecting to app…</p>
        <script>setTimeout(()=>window.location.href='{redirect_back}',3000);</script>
    </div>
    </body></html>
    """)
@app.get("/api/projects/{project_id}/export/csv")
async def export_project_csv(project_id: int, db: Session = Depends(get_db)):
    """Export BigCommerce products to CSV and return as direct download."""
    try:
        bc = _get_bc_client_from_project(db, project_id)
    except HTTPException as e:
        raise e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to initialize BigCommerce client: {str(e)}")

    try:
        products = await bc.get_products()
    except Exception as e:
        logger.error(f"Error fetching products from BigCommerce for project {project_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch products from BigCommerce: {str(e)}")

    output = io.StringIO()
    writer = csv.writer(output)

    headers = [
        "Product ID", "Name", "SKU", "Type", "Price", "Cost Price", "Retail Price", "Sale Price",
        "Weight", "Description", "Categories (IDs)", "Brand ID", "Inventory Level", "Is Visible",
        "Date Created", "Date Modified", "Images (URLs)", "Variants (SKUs)", "Custom Fields (Name:Value)"
    ]
    writer.writerow(headers)

    for p in products:
        cats = ",".join(str(c) for c in p.get("categories", []))

        images_list = p.get("images", [])
        image_urls = []
        for img in images_list:
            url = img.get("url_zoom") or img.get("url_standard") or img.get("url_thumbnail")
            if url:
                image_urls.append(url)
        images_str = ",".join(image_urls)

        variants_list = p.get("variants", [])
        variant_skus = []
        for var in variants_list:
            v_sku = var.get("sku")
            if v_sku:
                variant_skus.append(v_sku)
        variants_str = ",".join(variant_skus)

        custom_fields_list = p.get("custom_fields", [])
        custom_fields_strs = []
        for cf in custom_fields_list:
            cf_name = cf.get("name")
            cf_val = cf.get("value")
            if cf_name and cf_val:
                custom_fields_strs.append(f"{cf_name}:{cf_val}")
        custom_fields_str = ";".join(custom_fields_strs)

        row = [
            p.get("id"),
            p.get("name", ""),
            p.get("sku", ""),
            p.get("type", ""),
            p.get("price", 0.0),
            p.get("cost_price", 0.0),
            p.get("retail_price", 0.0),
            p.get("sale_price", 0.0),
            p.get("weight", 0.0),
            p.get("description", ""),
            cats,
            p.get("brand_id"),
            p.get("inventory_level", 0),
            p.get("is_visible", True),
            p.get("date_created", ""),
            p.get("date_modified", ""),
            images_str,
            variants_str,
            custom_fields_str
        ]
        writer.writerow(row)

    output.seek(0)
    csv_data = output.getvalue()

    project = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    proj_name = "project"
    if project and project.project_name:
        proj_name = "".join(c for c in project.project_name if c.isalnum() or c in (' ', '_', '-')).strip().replace(' ', '_')

    filename = f"{proj_name}_bigcommerce_products.csv"

    return StreamingResponse(
        io.BytesIO(csv_data.encode('utf-8')),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


# --- Serving Frontend (built React app) ---

FRONTEND_DIST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "dist")

if os.path.exists(os.path.join(FRONTEND_DIST, "index.html")):
    app.mount("/assets", StaticFiles(directory=os.path.join(FRONTEND_DIST, "assets")), name="assets")

    @app.get("/{rest_of_path:path}")
    def serve_frontend(rest_of_path: str):
        if rest_of_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found.")
        # Real files in the build (favicon.svg, icons.svg, ...) are served as they are;
        # every other path is a page of the app, so it gets index.html.
        candidate = os.path.normpath(os.path.join(FRONTEND_DIST, rest_of_path))
        if rest_of_path and candidate.startswith(FRONTEND_DIST) and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))
else:
    @app.get("/")
    def read_root():
        return HTMLResponse(
            "<h1>The API is running, but the web app has not been built yet.</h1>"
            "<p>Run <code>start_platform.bat</code>, or <code>npm install</code> then "
            "<code>npm run build</code> inside the <code>frontend</code> folder, and reload.</p>"
        )
