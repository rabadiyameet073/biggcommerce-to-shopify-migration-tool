import {
  IconArrowRight,
  IconCheck,
  IconDownload,
  IconLock,
  IconRefresh,
} from './Icons';
import { StatusBadge } from './SharedUI';

function getPhaseTone(status) {
  switch (status) {
    case 'COMPLETE':
      return { tone: 'success', label: 'Complete' };
    case 'ACTION_REQUIRED':
      return { tone: 'warning', label: 'Action required' };
    case 'LOCKED':
      return { tone: 'neutral', label: 'Locked' };
    default:
      return { tone: 'info', label: 'Pending' };
  }
}

export default function LifecycleView({
  activeProject,
  lifecyclePhases,
  selectedPhaseId,
  setSelectedPhaseId,
  lifecycleLoading,
  onNavigate,
  onRunStoreAudit,
  onExportCsv,
  onAdvancePhase,
}) {
  if (!activeProject) {
    return (
      <div className="panel panel-body">
        <p className="muted">No project selected.</p>
      </div>
    );
  }

  if (lifecycleLoading && lifecyclePhases.length === 0) {
    return (
      <section className="panel panel-body" aria-busy="true" aria-label="Loading lifecycle phases">
        <span className="skel" style={{ width: '35%' }} />
        <span className="skel" style={{ width: '75%', marginTop: 12 }} />
        <span className="skel" style={{ width: '60%', marginTop: 12 }} />
      </section>
    );
  }

  const selectedPhase = lifecyclePhases.find(p => p.id === selectedPhaseId) || lifecyclePhases[0];
  const selectedBadge = selectedPhase ? getPhaseTone(selectedPhase.status) : null;

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Migration lifecycle</h1>
          <p className="sub">
            {activeProject.project_name} · 14-phase migration checklist
          </p>
        </div>
      </div>

      <div className="lifecycle-layout">
        <nav className="panel" aria-label="Lifecycle phases">
          <div className="panel-head">
            <h2 style={{ fontSize: 'var(--text-label)' }}>Phases</h2>
            <span className="small muted num">{lifecyclePhases.length} total</span>
          </div>
          <div className="lifecycle-list">
            {lifecyclePhases.map(phase => {
              const isActive = selectedPhase?.id === phase.id;
              const badge = getPhaseTone(phase.status);
              return (
                <button
                  key={phase.id}
                  type="button"
                  className="lifecycle-item"
                  aria-current={isActive ? 'step' : undefined}
                  onClick={() => setSelectedPhaseId(phase.id)}
                >
                  <span className="lifecycle-item-left">
                    <span
                      className={`lifecycle-num${
                        phase.status === 'COMPLETE'
                          ? ' complete'
                          : phase.status === 'ACTION_REQUIRED'
                            ? ' action'
                            : ''
                      }`}
                      aria-hidden="true"
                    >
                      {phase.status === 'COMPLETE' ? <IconCheck /> : phase.id}
                    </span>
                    <span className="lifecycle-name">{phase.name}</span>
                  </span>
                  <StatusBadge tone={badge.tone} label={badge.label} showDot={false} />
                </button>
              );
            })}
          </div>
        </nav>

        {selectedPhase && (
          <section className="panel" aria-labelledby="phase-detail-h">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Phase {selectedPhase.id}</span>
                <h2 id="phase-detail-h">{selectedPhase.name}</h2>
              </div>
              {selectedBadge && <StatusBadge tone={selectedBadge.tone} label={selectedBadge.label} />}
            </div>

            <div className="panel-body form-stack">
              <p>{selectedPhase.description}</p>

              <div className="panel" style={{ background: 'var(--color-canvas)' }}>
                <div className="panel-head">
                  <h3 style={{ fontSize: 'var(--text-label)' }}>Action console</h3>
                </div>
                <div className="panel-body form-stack">
                  {selectedPhase.status === 'LOCKED' ? (
                    <div className="notice info">
                      <IconLock />
                      <div className="notice-body">
                        <h4 className="notice-title">Phase locked</h4>
                        <p>Complete the preceding lifecycle phase to unlock this step.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {selectedPhase.id === 1 && (
                        <>
                          <p className="small muted">
                            Verify credentials for both BigCommerce (source) and Shopify (destination) stores.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate('project-overview')}
                            >
                              <span>Go to Connection Manager</span>
                              <IconArrowRight />
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 2 && (
                        <>
                          <p className="small muted">
                            Validate BigCommerce connectivity and refresh catalog, customer, and order counts.
                          </p>
                          <div className="btn-row">
                            <button type="button" className="btn btn-sm" onClick={onRunStoreAudit}>
                              <IconRefresh />
                              <span>Run Store Audit Scan</span>
                            </button>
                            {selectedPhase.status !== 'COMPLETE' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onAdvancePhase(2)}
                              >
                                Mark complete (manual)
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 3 && (
                        <>
                          <p className="small muted">
                            Choose which BigCommerce entities are in scope for migration.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate('project-overview')}
                            >
                              <span>Configure Scope Modules</span>
                              <IconArrowRight />
                            </button>
                            {selectedPhase.status !== 'COMPLETE' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onAdvancePhase(3)}
                              >
                                Mark complete (manual)
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 4 && (
                        <>
                          <p className="small muted">
                            Download a CSV snapshot of BigCommerce products from the connected source store.
                          </p>
                          <div className="btn-row">
                            <button type="button" className="btn btn-sm" onClick={onExportCsv}>
                              <IconDownload />
                              <span>Export BigCommerce CSV</span>
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 5 && (
                        <>
                          <p className="small muted">
                            Record completion of canonical model normalization for this project checkpoint.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onAdvancePhase(5)}
                            >
                              Mark complete (manual)
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 6 && (
                        <>
                          <p className="small muted">
                            Configure whether BigCommerce fields map to Shopify standard fields, tags, metafields, or exclusions.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate('mapping-rules')}
                            >
                              <span>Open Field Mapping Editor</span>
                              <IconArrowRight />
                            </button>
                            {selectedPhase.status !== 'COMPLETE' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onAdvancePhase(6)}
                              >
                                Mark complete (manual)
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 7 && (
                        <>
                          <p className="small muted">
                            Manual verification checkpoint: confirm you have reviewed mappings, SKUs, and field lengths before running a transfer. No automated validation endpoint is run here.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onAdvancePhase(7)}
                            >
                              Mark complete (manual)
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 8 && (
                        <>
                          <p className="small muted">
                            Manual dry-run sign-off: confirm payload mappings and scope readiness before running a test or full transfer. No live Shopify writes are executed here.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onAdvancePhase(8)}
                            >
                              Mark complete (manual)
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 9 && (
                        <>
                          <p className="small muted">
                            Migrate a small sample from Data Browser or run a scoped transfer from Overview to verify Shopify output.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate('project-overview')}
                            >
                              <span>Go to Overview</span>
                              <IconArrowRight />
                            </button>
                            {selectedPhase.status !== 'COMPLETE' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onAdvancePhase(9)}
                              >
                                Mark complete (manual)
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPhase.id === 10 && (
                        <>
                          <p className="small muted">
                            Execute the complete migration from the Overview scope panel in dependency order.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onNavigate('project-overview')}
                            >
                              <span>Go to Overview</span>
                              <IconArrowRight />
                            </button>
                            {selectedPhase.status !== 'COMPLETE' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onAdvancePhase(10)}
                              >
                                Mark complete (manual)
                              </button>
                            )}
                          </div>
                        </>
                      )}

                      {selectedPhase.id >= 11 && (
                        <>
                          <p className="small muted">
                            Cutover and post-migration sign-off checkpoint. Record completion once verified.
                          </p>
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onAdvancePhase(selectedPhase.id)}
                            >
                              Mark phase {selectedPhase.id} complete (manual)
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
