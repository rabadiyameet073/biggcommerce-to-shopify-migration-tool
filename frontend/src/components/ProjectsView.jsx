import {
  BigCommerceMark,
  ShopifyMark,
  IconArrowRight,
  IconPlus,
  IconTrash,
} from './Icons';
import { StatusBadge } from './SharedUI';
import { STATUS_CONFIG, formatNum } from '../utils/formatters';

export default function ProjectsView({
  projects,
  projectsLoading,
  onNewProject,
  onOpenProject,
  onDeleteProject,
}) {
  return (
    <div className="view-stack">
      <div className="page-head">
        <div>
          <h1>Migration projects</h1>
          <p className="sub">Each project holds one BigCommerce source store and one Shopify destination store.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn" onClick={onNewProject}>
            <IconPlus />
            <span>New project</span>
          </button>
        </div>
      </div>

      {projectsLoading ? (
        <section className="panel panel-body" aria-busy="true" aria-label="Loading projects">
          <span className="skel" style={{ width: '35%' }} />
          <span className="skel" style={{ width: '80%', marginTop: 12 }} />
          <span className="skel" style={{ width: '65%', marginTop: 12 }} />
        </section>
      ) : projects.length === 0 ? (
        <section className="panel panel-body">
          <h2 style={{ fontSize: 'var(--text-section)', fontWeight: 600 }}>No projects yet</h2>
          <p className="small muted" style={{ marginTop: 6, marginBottom: 16 }}>
            Create your first migration project to connect BigCommerce and Shopify, review counts, and configure field mappings.
          </p>
          <button type="button" className="btn" onClick={onNewProject}>
            <IconPlus />
            <span>Create first project</span>
          </button>
        </section>
      ) : (
        <section className="panel" aria-labelledby="projects-table-h">
          <div className="panel-head">
            <h2 id="projects-table-h">All projects</h2>
            <span className="small muted num">{formatNum(projects.length)} total</span>
          </div>
          <div className="table-wrap">
            <table className="entity">
              <caption className="sr-only">BigCommerce to Shopify migration projects</caption>
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Transfer route</th>
                  <th scope="col" className="r">Modules</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col" className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map(proj => {
                  const st = STATUS_CONFIG[proj.status] || STATUS_CONFIG.DRAFT;
                  const modCount = Array.isArray(proj.selected_modules) ? proj.selected_modules.length : 0;
                  return (
                    <tr key={proj.id}>
                      <td data-label="Project">
                        <button
                          type="button"
                          className="crumb-btn"
                          style={{ fontWeight: 600, fontSize: 'var(--text-label)', textAlign: 'left', padding: 0 }}
                          onClick={() => onOpenProject(proj)}
                        >
                          {proj.project_name}
                        </button>
                        {proj.project_code && (
                          <div className="mono small muted">{proj.project_code}</div>
                        )}
                      </td>
                      <td data-label="Transfer route">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <BigCommerceMark />
                          <span>BigCommerce</span>
                          <IconArrowRight />
                          <ShopifyMark />
                          <span>Shopify</span>
                        </span>
                      </td>
                      <td data-label="Modules" className="r num">
                        {formatNum(modCount)}
                      </td>
                      <td data-label="Status">
                        <StatusBadge tone={st.tone} label={st.label} />
                      </td>
                      <td data-label="Created" className="num small muted">
                        {proj.created_at ? new Date(proj.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td data-label="Actions" className="r">
                        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenProject(proj)}
                          >
                            <span>Open</span>
                            <IconArrowRight />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            aria-label={`Delete project ${proj.project_name}`}
                            onClick={() => onDeleteProject(proj)}
                          >
                            <IconTrash />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
