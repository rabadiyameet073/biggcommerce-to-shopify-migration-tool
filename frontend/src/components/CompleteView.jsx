import { IconArrowLeft, IconCheckCircle, IconWarn } from './Icons';
import { StatusBadge, TransferSummary } from './SharedUI';
import { formatNum, getSelectedCoreEntities, presentLogMessage } from '../utils/formatters';

export default function CompleteView({
  activeProject,
  bcStoreHash,
  bcValidationStatus,
  sfStoreName,
  sfValidationStatus,
  progress,
  logs,
  onBackToOverview,
}) {
  const entities = getSelectedCoreEntities(activeProject?.selected_modules);
  const totalProcessed = entities.reduce((sum, ent) => sum + (progress[ent.migratedKey] || 0), 0);

  const hasErrors = typeof progress.total_errors === 'number';
  const hasWarnings = typeof progress.total_warnings === 'number';
  const hasSkipped = typeof progress.total_skipped === 'number';

  const recentWarnOrErrLogs = Array.isArray(logs)
    ? logs.filter(l => l.level === 'WARNING' || l.level === 'ERROR')
    : [];

  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Migration results</h1>
          <p className="sub">
            {activeProject?.project_name || 'Migration job'}
            {progress.id ? (
              <>
                {' '}
                · <span className="mono">Job #{progress.id}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="page-head-actions">
          <StatusBadge tone="success" label="Completed" />
        </div>
      </div>

      <TransferSummary
        bcStoreHash={bcStoreHash}
        bcStatus={bcValidationStatus}
        sfStoreName={sfStoreName}
        sfStatus={sfValidationStatus}
      />

      <div className="notice success" role="status">
        <IconCheckCircle />
        <div className="notice-body">
          <h2 className="notice-title">Migration job completed</h2>
          <p>
            The job reported &ldquo;completed&rdquo;. Review warnings, short counts, and worker logs before cutover — completion does not guarantee every record was accepted by Shopify.
          </p>
        </div>
      </div>

      {recentWarnOrErrLogs.length > 0 && (
        <div className="notice warning" role="status">
          <IconWarn />
          <div className="notice-body">
            <h2 className="notice-title">
              {recentWarnOrErrLogs.length} warning or error log {recentWarnOrErrLogs.length === 1 ? 'entry' : 'entries'} in recent logs
            </h2>
            <p>Inspect the worker log below before signing off on the migration.</p>
          </div>
        </div>
      )}

      {/* Metrics Strip — only factual API-reported values */}
      <div className="metrics" role="group" aria-label="Job totals">
        <div className="metric">
          <div className="k">Records processed</div>
          <div className="v num">{formatNum(totalProcessed)}</div>
        </div>
        <div className="metric">
          <div className="k">Errors</div>
          <div className={`v${hasErrors ? ' num' : ' na'}`}>
            {hasErrors ? formatNum(progress.total_errors) : 'Not reported'}
          </div>
        </div>
        <div className="metric">
          <div className="k">Warnings</div>
          <div className={`v${hasWarnings ? ' num' : ' na'}`}>
            {hasWarnings ? formatNum(progress.total_warnings) : 'Not reported'}
          </div>
        </div>
        <div className="metric">
          <div className="k">Skipped</div>
          <div className={`v${hasSkipped ? ' num' : ' na'}`}>
            {hasSkipped ? formatNum(progress.total_skipped) : 'Not reported'}
          </div>
        </div>
      </div>

      {/* Results by Entity */}
      <section className="panel" aria-labelledby="res-h">
        <div className="panel-head">
          <h2 id="res-h">Results by entity</h2>
        </div>
        <div className="table-wrap">
          <table className="entity">
            <caption className="sr-only">Records processed per entity</caption>
            <thead>
              <tr>
                <th scope="col">Entity</th>
                <th scope="col">Created in Shopify as</th>
                <th scope="col" className="r">Processed</th>
                <th scope="col" className="r">Source total</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {entities.map(ent => {
                const migrated = progress[ent.migratedKey] || 0;
                const total = progress[ent.totalKey] || 0;
                let rowClass = '';
                let badge;
                if (total === 0 && migrated === 0) {
                  badge = <StatusBadge tone="neutral" label="Nothing to move" />;
                } else if (total > 0 && migrated >= total) {
                  rowClass = 'done';
                  badge = <StatusBadge tone="success" label="Done" />;
                } else if (total > 0 && migrated < total) {
                  badge = <StatusBadge tone="warning" label={`${formatNum(total - migrated)} short`} />;
                } else {
                  badge = <StatusBadge tone="neutral" label="Processed" />;
                }

                return (
                  <tr key={ent.key} className={rowClass}>
                    <td data-label="Entity" className="ename">{ent.name}</td>
                    <td data-label="Created in Shopify as" className="dest">{ent.resultDest}</td>
                    <td data-label="Processed" className="r num">{formatNum(migrated)}</td>
                    <td data-label="Source total" className="r num">{formatNum(total)}</td>
                    <td data-label="Status">{badge}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span className="small muted">Full log kept on the job record.</span>
          <button type="button" className="btn btn-secondary" onClick={onBackToOverview}>
            <IconArrowLeft />
            <span>Back to Project Overview</span>
          </button>
        </div>
      </section>

      {Array.isArray(logs) && logs.length > 0 && (
        <section className="panel" aria-labelledby="complete-log-h">
          <div className="panel-head">
            <h2 id="complete-log-h">Worker log</h2>
            <span className="small muted num">Latest {logs.length} lines</span>
          </div>
          <div className="log">
            <div className="log-body" role="log" aria-label="Completed job worker log" tabIndex={0}>
              {logs.map(log => {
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
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
