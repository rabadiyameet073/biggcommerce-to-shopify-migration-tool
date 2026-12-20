import { useEffect, useMemo, useRef } from 'react';
import {
  IconAlert,
  IconArrowLeft,
  IconCheckCircle,
  IconStop,
  IconWarn,
  IconWifiOff,
} from './Icons';
import { StatusBadge, TransferSummary } from './SharedUI';
import { deriveJobProgress, formatNum, presentLogMessage } from '../utils/formatters';

export default function ProgressView({
  activeProject,
  bcStoreHash,
  bcValidationStatus,
  sfStoreName,
  sfValidationStatus,
  progress,
  logs,
  cancelling,
  pollErrorCount,
  lastPollAt,
  terminalRef,
  onCancel,
  onBackToOverview,
}) {
  const failedNoticeRef = useRef(null);

  const { entities, totalAll, doneAll, isCounting, activeEntity, pct } = useMemo(
    () => deriveJobProgress(progress, activeProject?.selected_modules, logs),
    [progress, activeProject?.selected_modules, logs]
  );

  const isFailed = progress.status === 'failed';
  const isCancelled = progress.status === 'cancelled';
  const isCompleted = progress.status === 'completed';
  const isLive = progress.status === 'running' || progress.status === 'pending';

  useEffect(() => {
    if (isFailed) {
      failedNoticeRef.current?.focus();
    }
  }, [isFailed]);

  const pctBucket = !isLive || isCounting || pct === null ? null : Math.floor(pct / 10) * 10;
  const liveAnnouncement = useMemo(() => {
    if (pctBucket === null) return '';
    return `${activeEntity ? activeEntity.activeVerb : 'Migration job'}: ${pctBucket}% overall`;
  }, [pctBucket, activeEntity]);

  const latestErrorLog = useMemo(() => {
    if (!Array.isArray(logs)) return null;
    for (let i = logs.length - 1; i >= 0; i--) {
      if (logs[i].level === 'ERROR') return logs[i].message;
    }
    return null;
  }, [logs]);

  const jobBadge = (() => {
    if (pollErrorCount >= 3 && isLive) {
      return { tone: 'neutral', label: `Last known: ${progress.status === 'pending' ? 'Queued' : 'Running'}` };
    }
    switch (progress.status) {
      case 'pending':
        return { tone: 'neutral', label: 'Queued' };
      case 'running':
        return { tone: 'running', label: 'Running' };
      case 'completed':
        return { tone: 'success', label: 'Completed' };
      case 'failed':
        return { tone: 'error', label: 'Failed' };
      case 'cancelled':
        return { tone: 'warning', label: 'Cancelled' };
      default:
        return { tone: 'neutral', label: 'Idle' };
    }
  })();

  const stageHeadline = (() => {
    if (isFailed) return activeEntity ? `Migration failed during ${activeEntity.name}` : 'Migration failed';
    if (isCancelled) return activeEntity ? `Migration cancelled during ${activeEntity.name}` : 'Migration cancelled';
    if (isCompleted) return 'Migration completed';
    if (isCounting) return progress.status === 'pending' ? 'Job queued' : 'Counting source records';
    if (activeEntity) return activeEntity.activeVerb;
    return 'Finishing job';
  })();

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Migration progress</h1>
          <p className="sub">
            {activeProject?.project_name || 'Migration job'} · live status polled every second
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToOverview}>
            <IconArrowLeft />
            <span>Back to Project Overview</span>
          </button>
        </div>
      </div>

      <TransferSummary
        bcStoreHash={bcStoreHash}
        bcStatus={bcValidationStatus}
        sfStoreName={sfStoreName}
        sfStatus={sfValidationStatus}
        isRunning={isLive && pollErrorCount < 3}
      />

      {/* Temporary polling error banner — kept strictly separate from job failure */}
      {pollErrorCount >= 3 && isLive && (
        <div className="notice warning" role="status">
          <IconWifiOff />
          <div className="notice-body">
            <h2 className="notice-title">Status updates paused</h2>
            <p>
              The last {pollErrorCount} status requests did not respond. The migration may still be running on the server.
              {lastPollAt ? (
                <>
                  {' '}
                  Last update at <span className="mono">{lastPollAt}</span>.
                </>
              ) : null}{' '}
              Retrying every second.
            </p>
          </div>
        </div>
      )}

      {/* Terminal failure banner */}
      {isFailed && (
        <div ref={failedNoticeRef} className="notice error" role="alert" tabIndex={-1}>
          <IconAlert />
          <div className="notice-body">
            <h2 className="notice-title">
              Migration failed{activeEntity ? ` during ${activeEntity.name}` : ''}
            </h2>
            <p>
              {activeEntity
                ? `${formatNum(progress[activeEntity.migratedKey])} of ${formatNum(
                    progress[activeEntity.totalKey]
                  )} ${activeEntity.name.toLowerCase()} were processed before the job stopped. `
                : ''}
              Records already written to Shopify remain there.
            </p>
            {latestErrorLog && <p className="long-text mono small">{latestErrorLog}</p>}
            <div className="notice-actions">
              <a href="#log-panel">See log context</a>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToOverview}>
                <IconArrowLeft />
                <span>Back to Project Overview</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancelled notice */}
      {isCancelled && (
        <div className="notice warning" role="status">
          <IconWarn />
          <div className="notice-body">
            <h2 className="notice-title">Migration cancelled</h2>
            <p>The migration stopped at your request. Records already written to Shopify remain there.</p>
            <div className="notice-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToOverview}>
                <IconArrowLeft />
                <span>Back to Project Overview</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Job Progress Panel */}
      <section className="panel" aria-labelledby="job-h">
        <div className="panel-head">
          <h2 id="job-h">
            Migration job{' '}
            <span className="mono muted" style={{ fontWeight: 400 }}>
              {progress.id ? `#${progress.id}` : ''}
            </span>
          </h2>
          <StatusBadge tone={jobBadge.tone} label={jobBadge.label} />
        </div>

        <div className="panel-body">
          <div className="progress-summary">
            <div>
              <div className="stage" id="stage-label">
                {stageHeadline}
              </div>
              {activeEntity && !isCounting && (
                <div className="stage-sub">
                  <strong className="num">{formatNum(progress[activeEntity.migratedKey])}</strong> of{' '}
                  <strong className="num">{formatNum(progress[activeEntity.totalKey])}</strong>{' '}
                  {activeEntity.name.toLowerCase()} processed
                </div>
              )}
              <div className="count" id="count-label" aria-live="off">
                {isCounting ? (
                  'Totals not reported yet'
                ) : (
                  <>
                    <strong className="num">{formatNum(doneAll)}</strong> of{' '}
                    <strong className="num">{formatNum(totalAll)}</strong> records processed across selected entities
                  </>
                )}
              </div>
            </div>

            <div className={`pct num${isCounting ? ' muted' : ''}`} aria-hidden="true">
              {isCounting ? '—' : `${pct}%`}
            </div>

            <div
              className={`bar${isCounting ? ' indeterminate' : ''}${isFailed ? ' failed' : ''}${
                isCompleted ? ' done' : ''
              }`}
              role="progressbar"
              aria-label="Overall migration progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={isCounting ? undefined : pct}
            >
              <i style={isCounting ? undefined : { width: `${pct}%` }} />
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            {liveAnnouncement}
          </p>
        </div>

        <div className="table-wrap" style={{ borderTop: '1px solid var(--color-border-subtle)' }}>
          <table className="entity">
            <caption className="sr-only">Progress per entity in run order</caption>
            <thead>
              <tr>
                <th scope="col">Entity</th>
                <th scope="col">Shopify destination</th>
                <th scope="col" className="r">Processed</th>
                <th scope="col" className="r">Total</th>
                <th scope="col">Progress</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {entities.map(ent => {
                const done = progress[ent.migratedKey] || 0;
                const total = progress[ent.totalKey] || 0;
                const isCurrent = activeEntity?.key === ent.key;
                const entPct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

                let rowClass = '';
                let badge;
                if (isCounting) {
                  badge = <StatusBadge tone="neutral" label="Waiting" />;
                } else if (total === 0) {
                  badge = <StatusBadge tone="neutral" label="Nothing to move" />;
                } else if (done >= total) {
                  rowClass = 'done';
                  badge = <StatusBadge tone="success" label="Done" />;
                } else if (isCurrent) {
                  if (isFailed) {
                    rowClass = 'is-failed';
                    badge = <StatusBadge tone="error" label="Stopped" />;
                  } else if (isCancelled) {
                    badge = <StatusBadge tone="warning" label="Cancelled" />;
                  } else {
                    rowClass = 'is-current';
                    badge = <StatusBadge tone="running" label="In progress" />;
                  }
                } else {
                  badge = <StatusBadge tone="neutral" label="Waiting" />;
                }

                return (
                  <tr key={ent.key} className={rowClass}>
                    <td data-label="Entity" className="ename">{ent.name}</td>
                    <td data-label="Shopify destination" className="dest">{ent.resultDest}</td>
                    <td data-label="Processed" className="r num">
                      {isCounting ? '—' : formatNum(done)}
                    </td>
                    <td data-label="Total" className="r num">
                      {isCounting ? 'Counting…' : formatNum(total)}
                    </td>
                    <td data-label="Progress">
                      <span className="mini-bar" aria-hidden="true">
                        <i style={{ width: `${isCounting ? 0 : entPct}%` }} />
                      </span>
                    </td>
                    <td data-label="Status">{badge}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(isLive || isFailed || isCancelled) && (
          <div className="panel-foot">
            <span className="small muted">
              {isLive
                ? 'Cancelling stops new writes. Records already in Shopify stay there.'
                : 'Review worker logs below for full diagnostic context.'}
            </span>
            {isLive ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={onCancel}
                disabled={cancelling}
                aria-busy={cancelling}
              >
                {cancelling ? <span className="spinner" aria-hidden="true" /> : <IconStop />}
                <span>{cancelling ? 'Cancelling...' : 'Cancel Migration'}</span>
              </button>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={onBackToOverview}>
                <IconArrowLeft />
                <span>Back to Project Overview</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Worker Log Panel */}
      <section className="panel" id="log-panel" aria-labelledby="log-h">
        <div className="panel-head">
          <h2 id="log-h">Worker log</h2>
          <span className="small muted num">
            {logs.length > 0 ? `Latest ${logs.length} lines (up to 50 retained)` : 'Waiting for log entries'}
          </span>
        </div>
        <div className="log">
          <div
            className="log-body"
            ref={terminalRef}
            role="log"
            aria-label="Migration worker log"
            tabIndex={0}
          >
            {logs.length === 0 ? (
              <div className="log-line INFO">
                <span className="ts num">—</span>
                <span className="lvl">Info</span>
                <span className="msg">Waiting for worker logs...</span>
              </div>
            ) : (
              logs.map(log => {
                const lvl = (log.level || 'INFO').toUpperCase();
                const lvlWord = lvl === 'WARNING' ? 'Warning' : lvl === 'ERROR' ? 'Error' : 'Info';
                const presented = presentLogMessage(log.message);
                return (
                  <div key={log.id} className={`log-line ${lvl}`}>
                    <span className="ts num">
                      {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : '—'}
                    </span>
                    <span className="lvl">{lvlWord}</span>
                    <span className="msg">
                      {presented.icon === 'check-circle' && <IconCheckCircle />}
                      <span>{presented.text}</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
