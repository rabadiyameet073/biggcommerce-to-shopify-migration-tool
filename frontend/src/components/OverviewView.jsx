import { useEffect, useRef } from 'react';
import {
  BigCommerceMark,
  ShopifyMark,
  IconAlert,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconExternal,
  IconInfo,
  IconLink,
  IconLock,
  IconPlay,
  IconWarn,
} from './Icons';
import { ModuleScopeGrid } from './ModuleScopeGrid';
import {
  SecretField,
  ShopifyTokenGuide,
  StatusBadge,
  TransferSummary,
} from './SharedUI';
import {
  CORE_ENTITIES,
  formatNum,
  formatShopifyDomain,
} from '../utils/formatters';

export default function OverviewView({
  activeProject,
  counts,
  availableModules,
  projectBcStoreHash,
  setProjectBcStoreHash,
  projectBcClientId,
  setProjectBcClientId,
  projectBcAccessToken,
  setProjectBcAccessToken,
  projectSfStoreName,
  setProjectSfStoreName,
  projectSfAccessToken,
  setProjectSfAccessToken,
  bcValidationStatus,
  sfValidationStatus,
  bcValidationError,
  sfValidationError,
  bcTestingProject,
  sfTestingProject,
  migrating,
  onBackToProjects,
  onUpdateBC,
  onSaveAndValidateBC,
  onUpdateSF,
  onSaveAndValidateSF,
  onToggleProjectModule,
  onSelectAllModules,
  onClearAllModules,
  onStartMigration,
  onViewProgress,
  onViewResults,
}) {
  const errorSummaryRef = useRef(null);
  const prevErrSignatureRef = useRef('');

  useEffect(() => {
    const sig = `${bcValidationError || ''}|${sfValidationError || ''}`;
    if ((bcValidationError || sfValidationError) && sig !== prevErrSignatureRef.current) {
      errorSummaryRef.current?.focus();
    }
    prevErrSignatureRef.current = sig;
  }, [bcValidationError, sfValidationError]);

  if (!activeProject) {
    return (
      <div className="panel panel-body">
        <p className="muted">No project selected.</p>
      </div>
    );
  }

  const bcValid = bcValidationStatus === 'VALID';
  const sfValid = sfValidationStatus === 'VALID';
  const selected = activeProject.selected_modules || [];
  const modulesSelected = selected.length > 0;
  const coreEntitiesSelected = selected.some(m =>
    ['brands', 'categories', 'products', 'customers', 'orders'].includes(m)
  );

  const globalMissingDeps = {};
  selected.forEach(key => {
    const mod = availableModules[key];
    if (mod && mod.hard_deps) {
      mod.hard_deps.forEach(dep => {
        if (!selected.includes(dep)) {
          if (!globalMissingDeps[dep]) globalMissingDeps[dep] = [];
          globalMissingDeps[dep].push(mod.label);
        }
      });
    }
  });
  const hasGlobalMissingDeps = Object.keys(globalMissingDeps).length > 0;

  const sfDomainDisplay = formatShopifyDomain(projectSfStoreName) || 'example-store.myshopify.com';
  const oauthHref = `/api/shopify/auth?project_id=${activeProject.id}&shop=${encodeURIComponent(
    projectSfStoreName || ''
  )}&redirect_back=${encodeURIComponent(
    `${window.location.origin}/project/${encodeURIComponent(activeProject.project_name)}`
  )}`;

  const jobIsLive =
    activeProject.latest_job?.status === 'running' ||
    activeProject.latest_job?.status === 'pending';

  const startDisabledReason = migrating
    ? 'Starting migration job...'
    : !bcValid || !sfValid
      ? 'Validate both BigCommerce and Shopify connections to start migration.'
      : !modulesSelected
        ? 'Select at least one module to start migration.'
        : null;

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>{activeProject.project_name}</h1>
          <p className="sub">
            Project code: <span className="mono">{activeProject.project_code || '—'}</span>
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToProjects}>
            <IconArrowLeft />
            <span>All Projects</span>
          </button>
        </div>
      </div>

      {/* Signature Transfer Direction Summary */}
      <TransferSummary
        bcStoreHash={projectBcStoreHash}
        bcStatus={bcValidationStatus}
        sfStoreName={projectSfStoreName}
        sfStatus={sfValidationStatus}
        isRunning={jobIsLive}
      />

      {/* GOV.UK-style Connection Error Summary */}
      {(bcValidationError || sfValidationError) && (
        <div ref={errorSummaryRef} className="notice error" role="alert" tabIndex={-1}>
          <IconAlert />
          <div className="notice-body">
            <h2 className="notice-title">
              {bcValidationError && sfValidationError
                ? 'BigCommerce and Shopify connections failed'
                : bcValidationError
                  ? 'BigCommerce connection failed'
                  : 'Shopify connection failed'}
            </h2>
            <ul>
              {bcValidationError && (
                <li>
                  <a
                    href="#ov-bc-token"
                    onClick={e => {
                      e.preventDefault();
                      document.getElementById('ov-bc-token')?.focus();
                    }}
                  >
                    BigCommerce: {bcValidationError}
                  </a>
                </li>
              )}
              {sfValidationError && (
                <li>
                  <a
                    href="#ov-sf-token"
                    onClick={e => {
                      e.preventDefault();
                      document.getElementById('ov-sf-token')?.focus();
                    }}
                  >
                    Shopify: {sfValidationError}
                  </a>
                </li>
              )}
            </ul>
            {bcValid && sfValidationError && (
              <p className="muted">BigCommerce is unaffected and stays connected.</p>
            )}
            {sfValid && bcValidationError && (
              <p className="muted">Shopify is unaffected and stays connected.</p>
            )}
          </div>
        </div>
      )}

      {/* Next-Steps Checklist (read-only status overview; single Start stays in Scope footer) */}
      <section className="panel" aria-labelledby="checklist-h">
        <div className="panel-head">
          <h2 id="checklist-h">Readiness checklist</h2>
          <span className="small muted">Prerequisites before running a transfer</span>
        </div>
        <ul className="checklist">
          <li>
            <span className={`check-ic ${bcValid ? 'ok' : 'todo'}`} aria-hidden="true">
              {bcValid && <IconCheck />}
            </span>
            <span>
              <span className="t">Configure and validate BigCommerce source</span>
              <span className="d">
                {bcValid
                  ? `Connected · ${projectBcStoreHash || 'Verified'}`
                  : 'Credentials validation pending.'}
              </span>
            </span>
            <StatusBadge
              tone={bcValid ? 'success' : bcValidationStatus === 'INVALID' ? 'error' : 'warning'}
              label={bcValid ? 'Done' : bcValidationStatus === 'INVALID' ? 'Failed' : 'Action required'}
            />
          </li>

          <li>
            <span className={`check-ic ${sfValid ? 'ok' : 'todo'}`} aria-hidden="true">
              {sfValid && <IconCheck />}
            </span>
            <span>
              <span className="t">Configure and validate Shopify destination</span>
              <span className="d">
                {sfValid ? `Connected · ${sfDomainDisplay}` : 'Credentials validation pending.'}
              </span>
            </span>
            <StatusBadge
              tone={sfValid ? 'success' : sfValidationStatus === 'INVALID' ? 'error' : 'warning'}
              label={sfValid ? 'Done' : sfValidationStatus === 'INVALID' ? 'Failed' : 'Action required'}
            />
          </li>

          <li>
            <span className={`check-ic ${modulesSelected ? 'ok' : 'todo'}`} aria-hidden="true">
              {modulesSelected && <IconCheck />}
            </span>
            <span>
              <span className="t">Select migration scope</span>
              <span className="d">
                {modulesSelected
                  ? `${selected.length} module${selected.length === 1 ? '' : 's'} selected.`
                  : 'Choose catalog, customer, or order modules below.'}
              </span>
            </span>
            <StatusBadge
              tone={modulesSelected ? 'success' : 'warning'}
              label={modulesSelected ? 'Done' : 'Action required'}
            />
          </li>

          <li>
            <span
              className={`check-ic ${bcValid && sfValid ? 'ok' : 'lock'}`}
              aria-hidden="true"
            >
              {bcValid && sfValid ? <IconCheck /> : <IconLock />}
            </span>
            <span>
              <span className="t">Run migration</span>
              <span className="d">
                {bcValid && sfValid
                  ? 'Connections verified. Review counts and start from the scope panel below.'
                  : 'Unlocks once both platform connections are validated.'}
              </span>
            </span>
            {bcValid && sfValid ? (
              <StatusBadge tone="success" label="Unlocked" />
            ) : (
              <StatusBadge tone="neutral" icon={<IconLock />} label="Locked" />
            )}
          </li>
        </ul>
      </section>

      {/* Connection Setup Cards */}
      <div className="conn-grid">
        {/* BigCommerce Credentials */}
        <section className="panel" aria-labelledby="ov-bc-h">
          <div className="panel-head">
            <div className="conn-head">
              <div className="who">
                <BigCommerceMark />
                <div>
                  <span className="role">Source</span>
                  <h2 id="ov-bc-h">BigCommerce</h2>
                </div>
              </div>
              <span aria-live="polite">
                <StatusBadge
                  tone={
                    bcTestingProject
                      ? 'running'
                      : bcValidationStatus === 'VALID'
                        ? 'success'
                        : bcValidationStatus === 'INVALID'
                          ? 'error'
                          : 'neutral'
                  }
                  label={
                    bcTestingProject
                      ? 'Validating'
                      : bcValidationStatus === 'VALID'
                        ? 'Connected'
                        : bcValidationStatus === 'INVALID'
                          ? 'Failed'
                          : 'Not tested'
                  }
                />
              </span>
            </div>
          </div>

          <div className="panel-body form-stack">
            <div className="field">
              <label htmlFor="ov-bc-hash">Store hash</label>
              <input
                id="ov-bc-hash"
                type="text"
                className="input mono"
                value={projectBcStoreHash}
                onChange={e => setProjectBcStoreHash(e.target.value)}
                placeholder="e.g. abc123xyz"
                aria-describedby="ov-bc-hash-hint"
                autoComplete="off"
                spellCheck={false}
              />
              <span id="ov-bc-hash-hint" className="hint">
                Found in your API path: <code>/stores/&lt;hash&gt;/v3/</code>
              </span>
            </div>

            <div className="field">
              <label htmlFor="ov-bc-client">Client ID</label>
              <input
                id="ov-bc-client"
                type="text"
                className="input mono"
                value={projectBcClientId}
                onChange={e => setProjectBcClientId(e.target.value)}
                placeholder="API Client ID"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <SecretField
              id="ov-bc-token"
              label="Access token"
              value={projectBcAccessToken}
              onChange={e => setProjectBcAccessToken(e.target.value)}
              placeholder="API Access Token"
              error={bcValidationError}
              errorId="ov-bc-token-err"
            />
          </div>

          <div className="panel-foot">
            <span className="small muted">Saving resets status to &ldquo;Not tested&rdquo;.</span>
            <div className="btn-row">
              {bcValidationStatus !== 'VALID' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onUpdateBC}
                  disabled={bcTestingProject || !projectBcStoreHash}
                >
                  Update
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={onSaveAndValidateBC}
                disabled={bcTestingProject || !projectBcStoreHash}
                aria-busy={bcTestingProject}
              >
                {bcTestingProject ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <IconLink />
                )}
                <span>
                  {bcTestingProject
                    ? 'Validating...'
                    : bcValidationStatus === 'VALID'
                      ? 'Update & Validate'
                      : 'Save & Validate'}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Shopify Credentials */}
        <section className="panel" aria-labelledby="ov-sf-h">
          <div className="panel-head">
            <div className="conn-head">
              <div className="who">
                <ShopifyMark />
                <div>
                  <span className="role">Destination</span>
                  <h2 id="ov-sf-h">Shopify</h2>
                </div>
              </div>
              <span aria-live="polite">
                <StatusBadge
                  tone={
                    sfTestingProject
                      ? 'running'
                      : sfValidationStatus === 'VALID'
                        ? 'success'
                        : sfValidationStatus === 'INVALID'
                          ? 'error'
                          : 'neutral'
                  }
                  label={
                    sfTestingProject
                      ? 'Validating'
                      : sfValidationStatus === 'VALID'
                        ? 'Connected'
                        : sfValidationStatus === 'INVALID'
                          ? 'Failed'
                          : 'Not tested'
                  }
                />
              </span>
            </div>
          </div>

          <div className="panel-body form-stack">
            <div className="field">
              <label htmlFor="ov-sf-store">Store subdomain / name</label>
              <div className="suffix-wrap">
                <input
                  id="ov-sf-store"
                  type="text"
                  className="input mono"
                  value={projectSfStoreName}
                  onChange={e => setProjectSfStoreName(e.target.value)}
                  placeholder="example-store"
                  aria-describedby="ov-sf-store-hint"
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="suffix" aria-hidden="true">.myshopify.com</span>
              </div>
              <span id="ov-sf-store-hint" className="hint">
                Full domain is also accepted; it is normalised on save.
              </span>
            </div>

            <SecretField
              id="ov-sf-token"
              label="Admin access token"
              value={projectSfAccessToken}
              onChange={e => setProjectSfAccessToken(e.target.value)}
              placeholder="shpat_..."
              hint={
                <>
                  Starts with <code>shpat_</code>
                </>
              }
              hintId="ov-sf-token-hint"
              error={sfValidationError}
              errorId="ov-sf-token-err"
            />

            <ShopifyTokenGuide />
          </div>

          <div className="panel-foot">
            <a href={oauthHref} className="btn btn-ghost btn-sm">
              <IconExternal />
              <span>Connect Shopify via OAuth</span>
            </a>
            <div className="btn-row">
              {sfValidationStatus !== 'VALID' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onUpdateSF}
                  disabled={sfTestingProject || !projectSfStoreName}
                >
                  Update
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={onSaveAndValidateSF}
                disabled={sfTestingProject || !projectSfStoreName}
                aria-busy={sfTestingProject}
              >
                {sfTestingProject ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <IconLink />
                )}
                <span>
                  {sfTestingProject
                    ? 'Validating...'
                    : sfValidationStatus === 'VALID'
                      ? 'Update & Validate'
                      : 'Save & Validate'}
                </span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Pre-migration Review & Scope Configuration */}
      <section className="panel" aria-labelledby="scope-h">
        <div className="panel-head">
          <div>
            <h2 id="scope-h">Pre-migration review and scope</h2>
            <p className="small muted">
              {bcValid
                ? 'Source counts read from BigCommerce. Run order: Brands, Categories, Products, Customers, Orders.'
                : 'Validate BigCommerce to fetch source record counts.'}
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onSelectAllModules}
              disabled={migrating}
            >
              Select All
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClearAllModules}
              disabled={migrating}
            >
              Clear All
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="entity">
            <caption className="sr-only">
              Entities that transfer from BigCommerce to Shopify, in run order
            </caption>
            <thead>
              <tr>
                <th scope="col">BigCommerce</th>
                <th scope="col">Becomes in Shopify</th>
                <th scope="col" className="r">Source records</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {CORE_ENTITIES.map(ent => {
                const isIncluded = selected.includes(ent.key);
                const rawCount = counts?.[ent.key];
                const hasKnownCount = bcValid && typeof rawCount === 'number';
                const variantsCount =
                  ent.key === 'products' && bcValid && typeof counts?.product_variants === 'number'
                    ? counts.product_variants
                    : null;

                let statusNode;
                if (!isIncluded) {
                  statusNode = <StatusBadge tone="neutral" label="Not selected" />;
                } else if (!bcValid) {
                  statusNode = <StatusBadge tone="neutral" label="Pending validation" />;
                } else if (rawCount === 0) {
                  statusNode = <StatusBadge tone="neutral" label="Nothing to move" />;
                } else {
                  statusNode = <StatusBadge tone="success" label="Included" />;
                }

                return (
                  <tr key={ent.key}>
                    <td data-label="BigCommerce" className="ename">{ent.name}</td>
                    <td data-label="Becomes in Shopify" className="dest">
                      {ent.dest}
                      {variantsCount !== null && (
                        <span className="small muted"> · {formatNum(variantsCount)} variants</span>
                      )}
                    </td>
                    <td data-label="Source records" className="r num">
                      {hasKnownCount ? formatNum(rawCount) : '—'}
                    </td>
                    <td data-label="Status">{statusNode}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="panel-body form-stack" style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
          {selected.includes('customers') && (
            <div className="notice info">
              <IconInfo />
              <div className="notice-body">
                <h3 className="notice-title">Customer password reset guidance</h3>
                <p>
                  Customer passwords cannot be transferred because BigCommerce stores them hashed. Customers will need to reset their password on Shopify (or sign in via email one-time code if enabled).
                </p>
              </div>
            </div>
          )}

          {hasGlobalMissingDeps && (
            <div className="notice warning" role="status">
              <IconWarn />
              <div className="notice-body">
                <h3 className="notice-title">Dependency warnings</h3>
                <p>
                  Some selected modules depend on unselected modules. You can still run the migration, but related associations may be omitted:
                </p>
                <ul>
                  {Object.entries(globalMissingDeps).map(([dep, requiredBy]) => (
                    <li key={dep}>
                      <strong>{availableModules[dep]?.label || dep}</strong> (required by: {requiredBy.join(', ')})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {modulesSelected && !coreEntitiesSelected && (
            <div className="notice warning" role="status">
              <IconWarn />
              <div className="notice-body">
                <h3 className="notice-title">No transferable core entities selected</h3>
                <p>
                  The migration runner currently executes Brands, Categories, Products, Customers, and Orders. Select at least one of those modules to start a job.
                </p>
              </div>
            </div>
          )}

          <ModuleScopeGrid
            availableModules={availableModules}
            selectedModules={selected}
            onToggleModule={onToggleProjectModule}
            disabled={migrating}
            idPrefix="ov-mod"
          />
        </div>

        <div className="panel-foot">
          <div className="small">
            <span className="muted">Writes to </span>
            <strong className="mono">{sfDomainDisplay}</strong>
            <span className="muted"> · {selected.length} module{selected.length === 1 ? '' : 's'} selected</span>
            {startDisabledReason && (
              <div className="small muted" style={{ marginTop: 2 }}>{startDisabledReason}</div>
            )}
          </div>
          <button
            type="button"
            className="btn"
            onClick={onStartMigration}
            disabled={migrating || !bcValid || !sfValid || !modulesSelected}
            aria-busy={migrating}
          >
            {migrating ? <span className="spinner" aria-hidden="true" /> : <IconPlay />}
            <span>{migrating ? 'Starting Migration...' : 'Start Migration'}</span>
          </button>
        </div>
      </section>

      {/* Project Settings & Latest Job Summary */}
      <div className="grid-2">
        <section className="panel" aria-labelledby="proj-settings-h">
          <div className="panel-head">
            <h2 id="proj-settings-h">Project settings</h2>
          </div>
          <div className="panel-body kv-list">
            <div className="kv-row">
              <span className="k">Timezone</span>
              <span className="v">{activeProject.timezone || 'UTC'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Source currency</span>
              <span className="v">{activeProject.source_currency || 'USD'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Destination currency</span>
              <span className="v">{activeProject.destination_currency || 'USD'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Created</span>
              <span className="v num">
                {activeProject.created_at
                  ? new Date(activeProject.created_at).toLocaleDateString()
                  : '—'}
              </span>
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="latest-job-h">
          <div className="panel-head">
            <h2 id="latest-job-h">Latest migration job</h2>
          </div>
          <div className="panel-body">
            {activeProject.latest_job ? (
              <div className="kv-list">
                <div className="kv-row">
                  <span className="k">Job ID</span>
                  <span className="v mono">#{activeProject.latest_job.id}</span>
                </div>
                <div className="kv-row">
                  <span className="k">Status</span>
                  <span className="v">
                    <StatusBadge
                      tone={
                        activeProject.latest_job.status === 'completed'
                          ? 'success'
                          : activeProject.latest_job.status === 'running'
                            ? 'running'
                            : activeProject.latest_job.status === 'failed'
                              ? 'error'
                              : activeProject.latest_job.status === 'cancelled'
                                ? 'warning'
                                : 'neutral'
                      }
                      label={activeProject.latest_job.status}
                    />
                  </span>
                </div>
                <div className="kv-row">
                  <span className="k">Type</span>
                  <span className="v">{activeProject.latest_job.run_type?.toUpperCase() || 'FULL'}</span>
                </div>
                <div className="kv-row">
                  <span className="k">Started</span>
                  <span className="v num">
                    {activeProject.latest_job.started_at
                      ? new Date(activeProject.latest_job.started_at).toLocaleString()
                      : '—'}
                  </span>
                </div>
                {jobIsLive && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onViewProgress}
                    style={{ marginTop: 4 }}
                  >
                    <span>View live progress</span>
                    <IconArrowRight />
                  </button>
                )}
                {activeProject.latest_job.status === 'completed' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onViewResults}
                    style={{ marginTop: 4 }}
                  >
                    <span>View job results</span>
                    <IconArrowRight />
                  </button>
                )}
              </div>
            ) : (
              <p className="small muted">No migration jobs have been run for this project yet.</p>
            )}
          </div>
        </section>
      </div>

      {activeProject.notes && (
        <section className="panel" aria-labelledby="proj-notes-h">
          <div className="panel-head">
            <h2 id="proj-notes-h">Project notes</h2>
          </div>
          <div className="panel-body">
            <p className="small long-text">{activeProject.notes}</p>
          </div>
        </section>
      )}
    </div>
  );
}
