import {
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
} from './Icons';
import { StatusBadge } from './SharedUI';
import { DATA_BROWSER_ENTITIES, formatNum } from '../utils/formatters';

export default function DataBrowserView({
  entityType,
  activeProject,
  counts,
  bcConnected,
  previewData,
  previewTotal,
  previewPage,
  previewTotalPages,
  previewLoading,
  selectedIds,
  migrating,
  onSelectEntityTab,
  onToggleSelectAll,
  onToggleSelect,
  onPageChange,
  onMigrateSelected,
}) {
  const columnsByEntity = {
    products: [
      {
        key: 'thumbnail',
        label: 'Image',
        render: r =>
          r.thumbnail ? (
            <img className="td-thumbnail" src={r.thumbnail} alt="" />
          ) : (
            <span className="td-thumbnail-placeholder" aria-hidden="true" />
          ),
      },
      { key: 'name', label: 'Product name', render: r => <span className="td-primary">{r.name}</span> },
      { key: 'sku', label: 'SKU', render: r => <span className="mono small">{r.sku || '—'}</span> },
      {
        key: 'price',
        label: 'Price',
        align: 'r',
        render: r => <span className="num">${parseFloat(r.price || 0).toFixed(2)}</span>,
      },
      {
        key: 'variants_count',
        label: 'Variants',
        align: 'r',
        render: r => <span className="num">{formatNum(r.variants_count ?? 0)}</span>,
      },
      {
        key: 'images_count',
        label: 'Images',
        align: 'r',
        render: r => <span className="num">{formatNum(r.images_count ?? 0)}</span>,
      },
      {
        key: 'is_visible',
        label: 'Status',
        render: r => (
          <StatusBadge
            tone={r.is_visible ? 'success' : 'neutral'}
            label={r.is_visible ? 'Visible' : 'Hidden'}
          />
        ),
      },
    ],
    categories: [
      { key: 'name', label: 'Category name', render: r => <span className="td-primary">{r.name}</span> },
      { key: 'parent_id', label: 'Parent ID', align: 'r', render: r => <span className="num">{r.parent_id || '—'}</span> },
      {
        key: 'is_visible',
        label: 'Visible',
        render: r => <StatusBadge tone={r.is_visible ? 'success' : 'neutral'} label={r.is_visible ? 'Yes' : 'No'} />,
      },
      { key: 'sort_order', label: 'Sort', align: 'r', render: r => <span className="num">{r.sort_order ?? 0}</span> },
      { key: 'url', label: 'URL', render: r => (r.url ? <span className="mono small">{r.url}</span> : '—') },
    ],
    brands: [
      {
        key: 'image_url',
        label: 'Image',
        render: r =>
          r.image_url ? (
            <img className="td-thumbnail" src={r.image_url} alt="" />
          ) : (
            <span className="td-thumbnail-placeholder" aria-hidden="true" />
          ),
      },
      { key: 'name', label: 'Brand name', render: r => <span className="td-primary">{r.name}</span> },
      { key: 'id', label: 'Brand ID', align: 'r', render: r => <span className="num">{r.id}</span> },
      { key: 'search_keywords', label: 'Search keywords', render: r => r.search_keywords || '—' },
    ],
    product_variants: [
      {
        key: 'image_url',
        label: 'Image',
        render: r =>
          r.image_url ? (
            <img className="td-thumbnail" src={r.image_url} alt="" />
          ) : (
            <span className="td-thumbnail-placeholder" aria-hidden="true" />
          ),
      },
      { key: 'sku', label: 'SKU', render: r => <span className="td-primary mono small">{r.sku}</span> },
      { key: 'id', label: 'Variant ID', align: 'r', render: r => <span className="num">{r.id}</span> },
      { key: 'product_id', label: 'Product ID', align: 'r', render: r => <span className="num">{r.product_id}</span> },
      {
        key: 'price',
        label: 'Price override',
        align: 'r',
        render: r => <span className="num">${parseFloat(r.price || 0).toFixed(2)}</span>,
      },
      {
        key: 'inventory_level',
        label: 'Stock level',
        align: 'r',
        render: r => (
          <StatusBadge
            tone={r.inventory_level > 0 ? 'success' : 'neutral'}
            label={formatNum(r.inventory_level ?? 0)}
          />
        ),
      },
    ],
    inventory: [
      { key: 'sku', label: 'SKU', render: r => <span className="td-primary mono small">{r.sku}</span> },
      { key: 'id', label: 'Variant ID', align: 'r', render: r => <span className="num">{r.id}</span> },
      { key: 'product_id', label: 'Product ID', align: 'r', render: r => <span className="num">{r.product_id}</span> },
      {
        key: 'inventory_level',
        label: 'Stock level',
        align: 'r',
        render: r => (
          <StatusBadge
            tone={r.inventory_level > 0 ? 'success' : 'neutral'}
            label={formatNum(r.inventory_level ?? 0)}
          />
        ),
      },
      {
        key: 'inventory_warning_level',
        label: 'Warning level',
        align: 'r',
        render: r => <span className="num">{r.inventory_warning_level || '—'}</span>,
      },
      { key: 'bin_picking_number', label: 'Bin location', render: r => r.bin_picking_number || '—' },
    ],
    customers: [
      {
        key: 'name',
        label: 'Customer',
        render: r => (
          <span className="td-primary">
            {r.first_name} {r.last_name}
          </span>
        ),
      },
      { key: 'email', label: 'Email', render: r => <span className="mono small">{r.email}</span> },
      { key: 'company', label: 'Company', render: r => r.company || '—' },
      { key: 'phone', label: 'Phone', render: r => r.phone || '—' },
      {
        key: 'date_created',
        label: 'Created',
        render: r => <span className="num">{r.date_created ? new Date(r.date_created).toLocaleDateString() : '—'}</span>,
      },
    ],
    orders: [
      { key: 'id', label: 'Order #', render: r => <span className="td-primary mono">#{r.id}</span> },
      {
        key: 'status',
        label: 'Status',
        render: r => {
          const colorMap = {
            Completed: 'success',
            Pending: 'warning',
            Cancelled: 'error',
            Refunded: 'error',
            Shipped: 'info',
          };
          const tone = Object.entries(colorMap).find(([k]) => (r.status || '').includes(k))?.[1] || 'neutral';
          return <StatusBadge tone={tone} label={r.status || 'Unknown'} />;
        },
      },
      {
        key: 'billing',
        label: 'Customer',
        render: r => `${r.billing_first_name || ''} ${r.billing_last_name || ''}`.trim() || '—',
      },
      {
        key: 'total_inc_tax',
        label: 'Total',
        align: 'r',
        render: r => <span className="num">${parseFloat(r.total_inc_tax || 0).toFixed(2)}</span>,
      },
      {
        key: 'items_total',
        label: 'Items',
        align: 'r',
        render: r => <span className="num">{r.items_total || 0}</span>,
      },
      { key: 'payment_method', label: 'Payment', render: r => r.payment_method || '—' },
      {
        key: 'date_created',
        label: 'Date',
        render: r => <span className="num">{r.date_created ? new Date(r.date_created).toLocaleDateString() : '—'}</span>,
      },
    ],
  };

  const cols = columnsByEntity[entityType] || [];
  const entityMeta = DATA_BROWSER_ENTITIES.find(e => e.key === entityType);
  const entityLabel = entityMeta?.label || entityType;

  const visibleEntityTabs = DATA_BROWSER_ENTITIES.filter(item =>
    activeProject?.selected_modules?.includes(item.key)
  );

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Data browser</h1>
          <p className="sub">
            Preview source records from BigCommerce before migrating selected items or full entities.
          </p>
        </div>
      </div>

      {visibleEntityTabs.length > 0 && (
        <nav className="subtabs" aria-label="Source entities">
          {visibleEntityTabs.map(item => (
            <button
              key={item.key}
              type="button"
              className="subtab"
              aria-current={entityType === item.key ? 'page' : undefined}
              onClick={() => onSelectEntityTab(item.key)}
            >
              <span>{item.label}</span>
              {typeof counts?.[item.countKey] === 'number' && (
                <span className="subtab-count num">{formatNum(counts[item.countKey])}</span>
              )}
            </button>
          ))}
        </nav>
      )}

      <section className="panel" aria-labelledby="browser-table-h">
        <div className="panel-head">
          <div>
            <h2 id="browser-table-h">
              {entityLabel}
              {activeProject ? ` · ${activeProject.project_name}` : ''}
            </h2>
            <span className="small muted num">{formatNum(previewTotal)} total</span>
          </div>
          <div className="btn-row">
            {selectedIds.size > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onMigrateSelected(entityType)}
                disabled={migrating}
              >
                <span>Migrate {selectedIds.size} Selected</span>
                <IconArrowRight />
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onMigrateSelected(entityType)}
              disabled={migrating}
            >
              <span>Migrate All {entityLabel}</span>
              <IconArrowRight />
            </button>
          </div>
        </div>

        {previewLoading ? (
          <div className="panel-body" aria-busy="true" aria-label={`Loading ${entityLabel}`}>
            <span className="skel" style={{ width: '45%' }} />
            <span className="skel" style={{ width: '90%', marginTop: 12 }} />
            <span className="skel" style={{ width: '80%', marginTop: 12 }} />
          </div>
        ) : previewData.length === 0 ? (
          <div className="panel-body">
            <h3 style={{ fontSize: 'var(--text-section)', fontWeight: 600 }}>No {entityLabel} found</h3>
            <p className="small muted" style={{ marginTop: 4 }}>
              {bcConnected ? 'This store has no records for this entity.' : 'Connect your BigCommerce store first.'}
            </p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <caption className="sr-only">Source {entityLabel} records</caption>
                <thead>
                  <tr>
                    <th scope="col" className="td-check">
                      <input
                        type="checkbox"
                        className="native-check"
                        aria-label={`Select all ${entityLabel} on this page`}
                        checked={selectedIds.size === previewData.length && previewData.length > 0}
                        onChange={onToggleSelectAll}
                      />
                    </th>
                    {cols.map(col => (
                      <th key={col.key} scope="col" className={col.align === 'r' ? 'r' : undefined}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewData.map(row => (
                    <tr key={row.id}>
                      <td className="td-check">
                        <input
                          type="checkbox"
                          className="native-check"
                          aria-label={`Select record ${row.id}`}
                          checked={selectedIds.has(row.id)}
                          onChange={() => onToggleSelect(row.id)}
                        />
                      </td>
                      {cols.map(col => (
                        <td key={col.key} className={col.align === 'r' ? 'r' : undefined}>
                          {col.render ? col.render(row) : (row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span className="num">
                Page {previewPage} of {previewTotalPages} ({formatNum(previewTotal)} items)
              </span>
              <div className="pagination-controls" role="navigation" aria-label="Pagination">
                <button
                  type="button"
                  className="page-btn"
                  aria-label="First page"
                  disabled={previewPage <= 1}
                  onClick={() => onPageChange(1)}
                >
                  <IconChevronsLeft />
                </button>
                <button
                  type="button"
                  className="page-btn"
                  aria-label="Previous page"
                  disabled={previewPage <= 1}
                  onClick={() => onPageChange(previewPage - 1)}
                >
                  <IconChevronLeft />
                </button>
                {Array.from({ length: Math.min(5, previewTotalPages) }, (_, i) => {
                  const start = Math.max(1, Math.min(previewPage - 2, previewTotalPages - 4));
                  const p = start + i;
                  if (p > previewTotalPages || p < 1) return null;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`page-btn num${p === previewPage ? ' active' : ''}`}
                      aria-label={`Page ${p}`}
                      aria-current={p === previewPage ? 'page' : undefined}
                      onClick={() => onPageChange(p)}
                    >
                      {p}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="page-btn"
                  aria-label="Next page"
                  disabled={previewPage >= previewTotalPages}
                  onClick={() => onPageChange(previewPage + 1)}
                >
                  <IconChevronRight />
                </button>
                <button
                  type="button"
                  className="page-btn"
                  aria-label="Last page"
                  disabled={previewPage >= previewTotalPages}
                  onClick={() => onPageChange(previewTotalPages)}
                >
                  <IconChevronsRight />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
