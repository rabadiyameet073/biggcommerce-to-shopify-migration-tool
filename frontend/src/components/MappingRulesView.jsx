import { useState } from 'react';
import { IconRefresh } from './Icons';
import { StatusBadge } from './SharedUI';

const FIXED_TARGET_TYPES = new Set(['DIRECT', 'EXCLUDED', 'MANUAL_REVIEW']);

function MappingRow({ rule, onSave }) {
  const [destType, setDestType] = useState(rule.destination_type);
  const [destField, setDestField] = useState(rule.destination_field || '');
  const isPathDisabled = FIXED_TARGET_TYPES.has(destType);

  const targetId = `target_${rule.id}`;
  const pathId = `path_${rule.id}`;

  return (
    <tr>
      <td data-label="BigCommerce field">
        <span className="ename">{rule.source_field}</span>
        <div className="eyebrow" style={{ marginTop: 2 }}>{rule.entity_type}</div>
      </td>
      <td data-label="Shopify target">
        <label htmlFor={targetId} className="sr-only">
          Shopify target structure for {rule.source_field}
        </label>
        <select
          id={targetId}
          className="select select-sm"
          value={destType}
          onChange={e => setDestType(e.target.value)}
        >
          <option value="DIRECT">Direct Field Mapping</option>
          <option value="TAG">Shopify Tag</option>
          <option value="METAFIELD">Shopify Metafield</option>
          <option value="EXCLUDED">Exclude Field</option>
          <option value="MANUAL_REVIEW">Flag for Manual Review</option>
        </select>
      </td>
      <td data-label="Destination key">
        <label htmlFor={pathId} className="sr-only">
          Destination path or key for {rule.source_field}
        </label>
        <input
          id={pathId}
          type="text"
          className="input input-sm mono"
          value={destField}
          onChange={e => setDestField(e.target.value)}
          disabled={isPathDisabled}
          title={isPathDisabled ? 'Set by mapping type' : undefined}
          placeholder={destType === 'METAFIELD' ? 'custom.field_key' : 'tag_prefix'}
        />
      </td>
      <td data-label="Status">
        <StatusBadge
          tone={rule.mapping_status === 'approved' ? 'success' : 'neutral'}
          label={rule.mapping_status}
        />
      </td>
      <td data-label="Action" className="r">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onSave(rule.id, destType, destField)}
        >
          Save Rule
        </button>
      </td>
    </tr>
  );
}

export default function MappingRulesView({
  activeProject,
  mappings,
  mappingsLoading,
  onUpdateMapping,
  onResetMappings,
}) {
  if (!activeProject) {
    return (
      <div className="panel panel-body">
        <p className="muted">No project selected.</p>
      </div>
    );
  }

  if (mappingsLoading && mappings.length === 0) {
    return (
      <section className="panel panel-body" aria-busy="true" aria-label="Loading mapping rules">
        <span className="skel" style={{ width: '40%' }} />
        <span className="skel" style={{ width: '90%', marginTop: 12 }} />
        <span className="skel" style={{ width: '75%', marginTop: 12 }} />
      </section>
    );
  }

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Field mapping rules</h1>
          <p className="sub">
            Configure how BigCommerce product fields map into Shopify fields, tags, or metafields. Direct mappings use fixed Shopify attributes.
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onResetMappings}>
            <IconRefresh />
            <span>Reset Mappings to Defaults</span>
          </button>
        </div>
      </div>

      <section className="panel" aria-labelledby="mapping-table-h">
        <div className="panel-head">
          <h2 id="mapping-table-h">Product field mapping registry</h2>
          <span className="small muted num">{mappings.length} rules</span>
        </div>
        <div className="table-wrap">
          <table className="entity">
            <caption className="sr-only">Product field mapping rules</caption>
            <thead>
              <tr>
                <th scope="col">BigCommerce field</th>
                <th scope="col">Shopify target structure</th>
                <th scope="col">Destination path / key</th>
                <th scope="col">Status</th>
                <th scope="col" className="r">Actions</th>
              </tr>
            </thead>
            <tbody>
              {mappings.map(rule => (
                <MappingRow
                  key={`${rule.id}:${rule.destination_type}:${rule.destination_field || ''}:${rule.mapping_status}`}
                  rule={rule}
                  onSave={onUpdateMapping}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
