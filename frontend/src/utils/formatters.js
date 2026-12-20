/* Pure presentation and formatting helpers — no fake metrics or global regex stripping */

export const STATUS_CONFIG = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  CONNECTION_PENDING: { label: 'Connecting', tone: 'warning' },
  CONNECTION_VALIDATED: { label: 'Connected', tone: 'success' },
  AUDIT_RUNNING: { label: 'Auditing', tone: 'running' },
  AUDIT_COMPLETE: { label: 'Audited', tone: 'success' },
  MAPPING_REQUIRED: { label: 'Mapping', tone: 'warning' },
  READY_FOR_TEST: { label: 'Ready to test', tone: 'info' },
  TEST_RUNNING: { label: 'Testing', tone: 'running' },
  TEST_REVIEW: { label: 'Test review', tone: 'warning' },
  READY_FOR_FULL: { label: 'Ready', tone: 'success' },
  FULL_RUNNING: { label: 'Migrating', tone: 'running' },
  DELTA_PENDING: { label: 'Delta pending', tone: 'warning' },
  DELTA_RUNNING: { label: 'Delta running', tone: 'running' },
  RECONCILIATION: { label: 'Reconciling', tone: 'info' },
  COMPLETE: { label: 'Complete', tone: 'success' },
  PAUSED: { label: 'Paused', tone: 'warning' },
  BLOCKED: { label: 'Blocked', tone: 'error' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
};

export const MODULE_CATEGORIES = {
  catalog: {
    label: 'Product Catalog',
    keys: ['products', 'product_variants', 'product_media', 'inventory', 'categories', 'brands', 'discounts'],
  },
  customers: {
    label: 'Customers & Groups',
    keys: ['customers', 'customer_addresses', 'customer_groups', 'store_credit'],
  },
  orders: {
    label: 'Orders & Sales',
    keys: ['orders', 'transactions', 'fulfillments', 'refunds', 'gift_cards'],
  },
  online_store: {
    label: 'Online Store & Content',
    keys: ['pages', 'blogs', 'navigation', 'redirects'],
  },
};

/* Execution order in backend/services/migration_service.py */
export const CORE_ENTITIES = [
  {
    key: 'brands',
    name: 'Brands',
    dest: 'Product vendor field',
    resultDest: 'Product vendors',
    activeVerb: 'Migrating brands',
    totalKey: 'total_brands',
    migratedKey: 'migrated_brands',
  },
  {
    key: 'categories',
    name: 'Categories',
    dest: 'Custom collections',
    resultDest: 'Custom collections',
    activeVerb: 'Migrating categories',
    totalKey: 'total_categories',
    migratedKey: 'migrated_categories',
  },
  {
    key: 'products',
    name: 'Products',
    dest: 'Products (variants & images)',
    resultDest: 'Products',
    activeVerb: 'Migrating products',
    totalKey: 'total_products',
    migratedKey: 'migrated_products',
  },
  {
    key: 'customers',
    name: 'Customers',
    dest: 'Customers (with addresses)',
    resultDest: 'Customers',
    activeVerb: 'Migrating customers',
    totalKey: 'total_customers',
    migratedKey: 'migrated_customers',
  },
  {
    key: 'orders',
    name: 'Orders',
    dest: 'Orders (historical line items & statuses)',
    resultDest: 'Orders',
    activeVerb: 'Migrating orders',
    totalKey: 'total_orders',
    migratedKey: 'migrated_orders',
  },
];

export const DATA_BROWSER_ENTITIES = [
  { key: 'products', label: 'Products', countKey: 'products' },
  { key: 'categories', label: 'Categories', countKey: 'categories' },
  { key: 'brands', label: 'Brands', countKey: 'brands' },
  { key: 'product_variants', label: 'Variants', countKey: 'product_variants' },
  { key: 'inventory', label: 'Inventory', countKey: 'inventory' },
  { key: 'customers', label: 'Customers', countKey: 'customers' },
  { key: 'orders', label: 'Orders', countKey: 'orders' },
];

export function formatNum(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString('en-US');
}

export function formatShopifyDomain(storeName) {
  if (!storeName) return '';
  const clean = storeName.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/^\.+|\.+$/g, '');
  if (!clean) return '';
  return clean.endsWith('.myshopify.com') ? clean : `${clean}.myshopify.com`;
}

export function getSelectedCoreEntities(selectedModules) {
  const hasSelection = Array.isArray(selectedModules) && selectedModules.length > 0;
  if (!hasSelection) return CORE_ENTITIES;
  return CORE_ENTITIES.filter(ent => selectedModules.includes(ent.key));
}

export function deriveJobProgress(progress, selectedModules, logs) {
  const entities = getSelectedCoreEntities(selectedModules);
  let totalAll = 0;
  let doneAll = 0;

  entities.forEach(ent => {
    totalAll += progress[ent.totalKey] || 0;
    doneAll += progress[ent.migratedKey] || 0;
  });

  const hasDiscoveredCountsLog = Array.isArray(logs) && logs.some(
    l => typeof l.message === 'string' && l.message.startsWith('Discovered items:')
  );

  const isCounting =
    progress.status === 'pending' ||
    (progress.status === 'running' && totalAll === 0 && doneAll === 0 && !hasDiscoveredCountsLog);

  const activeEntity = isCounting
    ? null
    : entities.find(ent => (progress[ent.totalKey] || 0) > 0 && (progress[ent.migratedKey] || 0) < (progress[ent.totalKey] || 0)) || null;

  const pct = isCounting
    ? null
    : totalAll === 0
      ? 0
      : Math.min(Math.round((doneAll / totalAll) * 100), 100);

  return {
    entities,
    totalAll,
    doneAll,
    isCounting,
    activeEntity,
    pct,
  };
}

/**
 * Presentation-boundary mapping ONLY for exact app-generated log strings with emojis.
 * Raw log strings remain completely untouched in state and data models.
 */
export function presentLogMessage(rawMessage) {
  if (rawMessage === 'Migration completed successfully! 🎉') {
    return { text: 'Migration completed successfully!', icon: 'check-circle' };
  }
  return { text: rawMessage, icon: null };
}
