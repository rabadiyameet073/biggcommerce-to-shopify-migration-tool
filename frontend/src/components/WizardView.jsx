import { Fragment, useEffect, useRef } from 'react';
import {
  BigCommerceMark,
  ShopifyMark,
  IconAlert,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconExternal,
  IconLink,
} from './Icons';
import { ModuleScopeGrid } from './ModuleScopeGrid';
import { SecretField, ShopifyTokenGuide, StatusBadge } from './SharedUI';
import { formatShopifyDomain } from '../utils/formatters';

const STEPS = [
  { num: 1, label: 'Details', role: 'Project details' },
  { num: 2, label: 'BigCommerce', role: 'BigCommerce source' },
  { num: 3, label: 'Shopify', role: 'Shopify destination' },
  { num: 4, label: 'Modules', role: 'Migration scope' },
  { num: 5, label: 'Confirm', role: 'Review & create' },
];

export default function WizardView({
  wizardStep,
  setWizardStep,
  wizardData,
  setWizardData,
  wizardValidation,
  wizardModules,
  availableModules,
  wizardCreating,
  onCancelWizard,
  onValidateBC,
  onValidateSF,
  onOAuthSF,
  onToggleModule,
  onCreateProject,
}) {
  const sfErrorSummaryRef = useRef(null);
  const bcErrorSummaryRef = useRef(null);

  useEffect(() => {
    if (wizardStep === 3 && wizardValidation.sf === 'invalid' && wizardValidation.sf_error) {
      sfErrorSummaryRef.current?.focus();
    }
  }, [wizardStep, wizardValidation.sf, wizardValidation.sf_error]);

  useEffect(() => {
    if (wizardStep === 2 && wizardValidation.bc === 'invalid' && wizardValidation.bc_error) {
      bcErrorSummaryRef.current?.focus();
    }
  }, [wizardStep, wizardValidation.bc, wizardValidation.bc_error]);

  const currentStep = STEPS.find(s => s.num === wizardStep) || STEPS[0];
  const sfNormalized = formatShopifyDomain(wizardData.sf_store_name);

  const bcBadgeTone = wizardValidation.bc_loading
    ? 'running'
    : wizardValidation.bc === 'valid'
      ? 'success'
      : wizardValidation.bc === 'invalid'
        ? 'error'
        : 'neutral';
  const bcBadgeLabel = wizardValidation.bc_loading
    ? 'Testing'
    : wizardValidation.bc === 'valid'
      ? 'Connected'
      : wizardValidation.bc === 'invalid'
        ? 'Failed'
        : 'Not tested';

  const sfBadgeTone = wizardValidation.sf_loading
    ? 'running'
    : wizardValidation.sf === 'valid'
      ? 'success'
      : wizardValidation.sf === 'invalid'
        ? 'error'
        : 'neutral';
  const sfBadgeLabel = wizardValidation.sf_loading
    ? 'Testing'
    : wizardValidation.sf === 'valid'
      ? 'Connected'
      : wizardValidation.sf === 'invalid'
        ? 'Failed'
        : 'Not tested';

  return (
    <div className="wizard-wrap">
      <div className="page-head">
        <div>
          <h1>New migration project</h1>
          <p className="sub">
            Step {wizardStep} of 5: {currentStep.role}
          </p>
        </div>
      </div>

      <ol className="wizard-steps" aria-label="Project setup steps">
        {STEPS.map((s, idx) => {
          const isActive = wizardStep === s.num;
          const isDone = wizardStep > s.num;
          return (
            <Fragment key={s.num}>
              <li className={`wizard-step${isActive ? ' active' : ''}${isDone ? ' done' : ''}`}>
                <button
                  type="button"
                  className="wizard-step-btn"
                  disabled={!isDone}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`Step ${s.num} of 5: ${s.label}${isDone ? ' (completed)' : ''}`}
                  onClick={() => isDone && setWizardStep(s.num)}
                >
                  <span className="step-num" aria-hidden="true">
                    {isDone ? <IconCheck /> : s.num}
                  </span>
                  <span className="step-label">{s.label}</span>
                </button>
              </li>
              {idx < STEPS.length - 1 && <li className="step-divider" aria-hidden="true" />}
            </Fragment>
          );
        })}
      </ol>

      {wizardStep === 1 && (
        <section className="panel" aria-labelledby="wiz-s1-h">
          <div className="panel-head">
            <h2 id="wiz-s1-h">Project details</h2>
            <span className="small muted">Step 1 of 5</span>
          </div>
          <form
            onSubmit={e => {
              e.preventDefault();
              if (wizardData.project_name) setWizardStep(2);
            }}
          >
            <div className="panel-body form-stack" style={{ maxWidth: 'var(--form-max)' }}>
              <div className="field">
                <label htmlFor="wiz-project-name">Project name *</label>
                <input
                  id="wiz-project-name"
                  className="input"
                  value={wizardData.project_name}
                  onChange={e => setWizardData(p => ({ ...p, project_name: e.target.value }))}
                  placeholder="Spring catalogue move"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="wiz-project-notes">Notes</label>
                <textarea
                  id="wiz-project-notes"
                  className="textarea"
                  value={wizardData.notes}
                  onChange={e => setWizardData(p => ({ ...p, notes: e.target.value }))}
                  placeholder="Store scope, cutover target, or client notes..."
                  rows={3}
                />
              </div>
            </div>
            <div className="panel-foot">
              <button type="button" className="btn btn-secondary" onClick={onCancelWizard}>
                Cancel
              </button>
              <button type="submit" className="btn" disabled={!wizardData.project_name}>
                <span>Next: BigCommerce</span>
                <IconArrowRight />
              </button>
            </div>
          </form>
        </section>
      )}

      {wizardStep === 2 && (
        <section className="panel" aria-labelledby="wiz-s2-h">
          <div className="panel-head">
            <div className="conn-head">
              <div className="who">
                <BigCommerceMark />
                <div>
                  <span className="role">Source · Step 2 of 5</span>
                  <h2 id="wiz-s2-h">BigCommerce connection</h2>
                </div>
              </div>
              <span aria-live="polite">
                <StatusBadge tone={bcBadgeTone} label={bcBadgeLabel} />
              </span>
            </div>
          </div>

          <div className="panel-body form-stack">
            {wizardValidation.bc === 'invalid' && wizardValidation.bc_error && (
              <div ref={bcErrorSummaryRef} className="notice error" role="alert" tabIndex={-1}>
                <IconAlert />
                <div className="notice-body">
                  <h3 className="notice-title">BigCommerce connection failed</h3>
                  <p className="long-text mono small">{wizardValidation.bc_error}</p>
                </div>
              </div>
            )}

            <div className="form-stack" style={{ maxWidth: 'var(--form-max)' }}>
              <div className="field">
                <label htmlFor="wiz-bc-hash">Store hash *</label>
                <input
                  id="wiz-bc-hash"
                  className="input mono"
                  value={wizardData.bc_store_hash}
                  onChange={e => setWizardData(p => ({ ...p, bc_store_hash: e.target.value }))}
                  placeholder="abc123xyz"
                  aria-describedby="wiz-bc-hash-hint"
                  autoComplete="off"
                  spellCheck={false}
                />
                <span id="wiz-bc-hash-hint" className="hint">
                  Found in your BigCommerce API path: <code>/stores/&lt;hash&gt;/v3/</code>
                </span>
              </div>

              <div className="field">
                <label htmlFor="wiz-bc-client">Client ID *</label>
                <input
                  id="wiz-bc-client"
                  className="input mono"
                  value={wizardData.bc_client_id}
                  onChange={e => setWizardData(p => ({ ...p, bc_client_id: e.target.value }))}
                  placeholder="Your API Client ID"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <SecretField
                id="wiz-bc-token"
                label="Access token"
                required
                value={wizardData.bc_access_token}
                onChange={e => setWizardData(p => ({ ...p, bc_access_token: e.target.value }))}
                placeholder="API Access Token"
                error={wizardValidation.bc === 'invalid' ? wizardValidation.bc_error : null}
                errorId="wiz-bc-token-err"
              />
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onValidateBC}
                disabled={wizardValidation.bc_loading || !wizardData.bc_store_hash}
                aria-busy={wizardValidation.bc_loading}
              >
                {wizardValidation.bc_loading ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <IconLink />
                )}
                <span>
                  {wizardValidation.bc_loading
                    ? 'Testing...'
                    : wizardValidation.bc === 'valid'
                      ? 'Revalidate'
                      : 'Test Connection'}
                </span>
              </button>
              {wizardValidation.bc !== 'valid' && (
                <span className="small muted">Test your BigCommerce credentials before continuing.</span>
              )}
            </div>
          </div>

          <div className="panel-foot">
            <button type="button" className="btn btn-secondary" onClick={() => setWizardStep(1)}>
              <IconArrowLeft />
              <span>Back</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setWizardStep(3)}
              disabled={wizardValidation.bc !== 'valid'}
            >
              <span>Next: Shopify</span>
              <IconArrowRight />
            </button>
          </div>
        </section>
      )}

      {wizardStep === 3 && (
        <section className="panel" aria-labelledby="wiz-s3-h">
          <div className="panel-head">
            <div className="conn-head">
              <div className="who">
                <ShopifyMark />
                <div>
                  <span className="role">Destination · Step 3 of 5</span>
                  <h2 id="wiz-s3-h">Shopify connection</h2>
                </div>
              </div>
              <span aria-live="polite">
                <StatusBadge tone={sfBadgeTone} label={sfBadgeLabel} />
              </span>
            </div>
          </div>

          <div className="panel-body form-stack">
            {wizardValidation.sf_error && (
              <div ref={sfErrorSummaryRef} className="notice error" role="alert" tabIndex={-1}>
                <IconAlert />
                <div className="notice-body">
                  <h3 className="notice-title">Shopify connection failed</h3>
                  <ul>
                    <li>
                      <a
                        href="#wiz-sf-token"
                        onClick={e => {
                          e.preventDefault();
                          const el = document.getElementById('wiz-sf-token');
                          el?.focus();
                        }}
                      >
                        {wizardValidation.sf_error}
                      </a>
                    </li>
                  </ul>
                </div>
              </div>
            )}

            <div className="form-stack" style={{ maxWidth: 'var(--form-max)' }}>
              <div className="field">
                <label htmlFor="wiz-sf-store">Store name / domain *</label>
                <div className="suffix-wrap">
                  <input
                    id="wiz-sf-store"
                    className="input mono"
                    value={wizardData.sf_store_name}
                    onChange={e => setWizardData(p => ({ ...p, sf_store_name: e.target.value }))}
                    placeholder="example-store"
                    aria-describedby="wiz-sf-store-hint"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <span className="suffix" aria-hidden="true">.myshopify.com</span>
                </div>
                <span id="wiz-sf-store-hint" className="hint">
                  Enter the subdomain or full <code>.myshopify.com</code> domain.
                </span>
              </div>

              <SecretField
                id="wiz-sf-token"
                label="Admin access token"
                required
                value={wizardData.sf_access_token}
                onChange={e => setWizardData(p => ({ ...p, sf_access_token: e.target.value }))}
                placeholder="shpat_..."
                hint={
                  <>
                    Must start with <code>shpat_</code> (Admin API access token)
                  </>
                }
                hintId="wiz-sf-token-hint"
                error={wizardValidation.sf_error}
                errorId="wiz-sf-token-err"
              />

              <ShopifyTokenGuide />
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={onValidateSF}
                disabled={wizardValidation.sf_loading || !wizardData.sf_store_name}
                aria-busy={wizardValidation.sf_loading}
              >
                {wizardValidation.sf_loading ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <IconLink />
                )}
                <span>
                  {wizardValidation.sf_loading
                    ? 'Testing...'
                    : wizardValidation.sf === 'valid'
                      ? 'Revalidate Token'
                      : 'Test Token'}
                </span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOAuthSF}
                disabled={wizardValidation.sf_loading || !wizardData.sf_store_name}
              >
                <IconExternal />
                <span>{wizardValidation.sf_loading ? 'Connecting...' : 'Connect Shopify via OAuth'}</span>
              </button>
            </div>
            <p className="small muted">
              OAuth requires the app to be public or within the same Shopify Partners organization. Otherwise use a Custom App Admin API token above.
            </p>
          </div>

          <div className="panel-foot">
            <button type="button" className="btn btn-secondary" onClick={() => setWizardStep(2)}>
              <IconArrowLeft />
              <span>Back</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setWizardStep(4)}
              disabled={wizardValidation.sf !== 'valid'}
            >
              <span>Next: Modules</span>
              <IconArrowRight />
            </button>
          </div>
        </section>
      )}

      {wizardStep === 4 && (
        <section className="panel" aria-labelledby="wiz-s4-h">
          <div className="panel-head">
            <div>
              <h2 id="wiz-s4-h">Select migration modules</h2>
              <p className="small muted">Choose which entities to include. Dependencies are shown under each module.</p>
            </div>
            <span className="small muted num">{wizardModules.length} selected</span>
          </div>

          <div className="panel-body">
            <ModuleScopeGrid
              availableModules={availableModules}
              selectedModules={wizardModules}
              onToggleModule={onToggleModule}
              idPrefix="wiz-mod"
            />
          </div>

          <div className="panel-foot">
            <button type="button" className="btn btn-secondary" onClick={() => setWizardStep(3)}>
              <IconArrowLeft />
              <span>Back</span>
            </button>
            <button type="button" className="btn" onClick={() => setWizardStep(5)}>
              <span>Next: Confirm</span>
              <IconArrowRight />
            </button>
          </div>
        </section>
      )}

      {wizardStep === 5 && (
        <section className="panel" aria-labelledby="wiz-s5-h">
          <div className="panel-head">
            <div>
              <h2 id="wiz-s5-h">Confirm and create project</h2>
              <p className="small muted">Review configuration before creating the project. Tokens stay hidden.</p>
            </div>
            <span className="small muted">Step 5 of 5</span>
          </div>

          <div className="panel-body form-stack">
            <div className="confirm-grid">
              <div className="confirm-item">
                <span className="k">Project name</span>
                <span className="v">{wizardData.project_name}</span>
              </div>
              <div className="confirm-item">
                <span className="k">Notes</span>
                <span className="v">{wizardData.notes || '—'}</span>
              </div>
              <div className="confirm-item">
                <span className="k">Source · BigCommerce</span>
                <span className="v mono">{wizardData.bc_store_hash || '—'}</span>
                <span>
                  <StatusBadge
                    tone={wizardValidation.bc === 'valid' ? 'success' : 'neutral'}
                    label={wizardValidation.bc === 'valid' ? 'Connected' : 'Not tested'}
                  />
                </span>
              </div>
              <div className="confirm-item">
                <span className="k">Destination · Shopify</span>
                <span className="v mono">{sfNormalized || wizardData.sf_store_name || '—'}</span>
                <span>
                  <StatusBadge
                    tone={wizardValidation.sf === 'valid' ? 'success' : 'neutral'}
                    label={wizardValidation.sf === 'valid' ? 'Connected' : 'Not tested'}
                  />
                </span>
              </div>
            </div>

            <div>
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                Selected modules ({wizardModules.length})
              </div>
              {wizardModules.length === 0 ? (
                <p className="small muted">No modules selected yet. You can configure scope on the project overview.</p>
              ) : (
                <div className="btn-row">
                  {wizardModules.map(m => (
                    <span key={m} className="badge info">
                      <span>{availableModules[m]?.label || m}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="panel-foot">
            <button type="button" className="btn btn-secondary" onClick={() => setWizardStep(4)}>
              <IconArrowLeft />
              <span>Back</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={onCreateProject}
              disabled={wizardCreating}
              aria-busy={wizardCreating}
            >
              {wizardCreating && <span className="spinner" aria-hidden="true" />}
              <span>{wizardCreating ? 'Creating...' : 'Create Project'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
