import { useState, useEffect, useRef, useCallback } from 'react';
import './App.css';
import { IconChevronRight } from './components/Icons';
import {
  ConfirmModal,
  ErrorBoundary,
  StatusBadge,
  ToastHost,
} from './components/SharedUI';
import ProjectsView from './components/ProjectsView';
import WizardView from './components/WizardView';
import OverviewView from './components/OverviewView';
import ProgressView from './components/ProgressView';
import CompleteView from './components/CompleteView';
import LifecycleView from './components/LifecycleView';
import MappingRulesView from './components/MappingRulesView';
import DataBrowserView from './components/DataBrowserView';
import { DATA_BROWSER_ENTITIES, STATUS_CONFIG } from './utils/formatters';

const API_BASE = '';
const DATA_PAGES = DATA_BROWSER_ENTITIES.map(e => e.key);

function App() {
  // ─── Navigation State ──────────────────────────────────────────
  const [activePage, setActivePage] = useState('projects');

  // ─── Project State ─────────────────────────────────────────────
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [projectsLoading, setProjectsLoading] = useState(true);

  // ─── Wizard State ──────────────────────────────────────────────
  const [wizardStep, setWizardStep] = useState(() => {
    const match = window.location.pathname.match(/^\/project\/step([1-5])$/);
    return match ? parseInt(match[1], 10) : 1;
  });
  const [wizardData, setWizardData] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_data');
    return saved
      ? JSON.parse(saved)
      : {
          project_name: '',
          notes: '',
          bc_store_hash: '',
          bc_client_id: '',
          bc_access_token: '',
          sf_store_name: '',
          sf_access_token: '',
        };
  });
  const [wizardValidation, setWizardValidation] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_validation');
    return saved
      ? JSON.parse(saved)
      : { bc: null, sf: null, bc_loading: false, sf_loading: false };
  });
  const [wizardModules, setWizardModules] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_modules');
    return saved ? JSON.parse(saved) : [];
  });
  const [availableModules, setAvailableModules] = useState({});
  const [wizardCreating, setWizardCreating] = useState(false);
  const [wizardCreatedProjectId, setWizardCreatedProjectId] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_draft_id');
    return saved ? parseInt(saved, 10) : null;
  });

  // ─── Connection / Settings State ───────────────────────────────
  const [bcConnected, setBcConnected] = useState(false);

  // ─── Dashboard Counts ──────────────────────────────────────────
  const [counts, setCounts] = useState({
    products: 0,
    categories: 0,
    brands: 0,
    customers: 0,
    orders: 0,
  });

  // ─── Preview Data ──────────────────────────────────────────────
  const [previewData, setPreviewData] = useState([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewPage, setPreviewPage] = useState(1);
  const [previewTotalPages, setPreviewTotalPages] = useState(1);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  // ─── Migration State ───────────────────────────────────────────
  const [migrating, setMigrating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState({
    status: 'idle',
    total_categories: 0,
    migrated_categories: 0,
    total_brands: 0,
    migrated_brands: 0,
    total_products: 0,
    migrated_products: 0,
    total_customers: 0,
    migrated_customers: 0,
    total_orders: 0,
    migrated_orders: 0,
  });
  const [logs, setLogs] = useState([]);
  const [pollErrorCount, setPollErrorCount] = useState(0);
  const [lastPollAt, setLastPollAt] = useState(null);

  // ─── Refs (timers & synchronous submit guards) ─────────────────
  const terminalRef = useRef(null);
  const pollingRef = useRef(null);
  const moduleUpdateTimestampRef = useRef(0);
  const migratingRef = useRef(false);
  const creatingRef = useRef(false);
  const bcValidatingRef = useRef(false);
  const sfValidatingRef = useRef(false);
  const cancellingRef = useRef(false);
  const toastTimersRef = useRef(new Map());

  // ─── Project Connection / Stats State ──────────────────────────
  const [projectBcStoreHash, setProjectBcStoreHash] = useState('');
  const [projectBcClientId, setProjectBcClientId] = useState('');
  const [projectBcAccessToken, setProjectBcAccessToken] = useState('');
  const [projectSfStoreName, setProjectSfStoreName] = useState('');
  const [projectSfAccessToken, setProjectSfAccessToken] = useState('');
  const [bcValidationStatus, setBcValidationStatus] = useState('NOT_TESTED');
  const [sfValidationStatus, setSfValidationStatus] = useState('NOT_TESTED');
  const [bcValidationError, setBcValidationError] = useState(null);
  const [sfValidationError, setSfValidationError] = useState(null);
  const [bcTestingProject, setBcTestingProject] = useState(false);
  const [sfTestingProject, setSfTestingProject] = useState(false);
  const [projectLoading, setProjectLoading] = useState(false);

  // ─── Lifecycle Checklist & Mappings State ──────────────────────
  const [lifecyclePhases, setLifecyclePhases] = useState([]);
  const [selectedPhaseId, setSelectedPhaseId] = useState(1);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);

  const [mappings, setMappings] = useState([]);
  const [mappingsLoading, setMappingsLoading] = useState(false);

  // ─── UI Feedback State (Toasts & Confirm Modal) ────────────────
  const [toasts, setToasts] = useState([]);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const dismissToast = useCallback(id => {
    const t = toastTimersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      toastTimersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(item => item.id !== id));
  }, []);

  const addToast = useCallback(
    (message, type = 'info') => {
      const id = Date.now() + Math.random();
      setToasts(prev => [...prev, { id, message, type }]);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 6000);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  function stopPolling() {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }

  async function fetchProjects() {
    setProjectsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects`);
      if (res.ok) {
        const data = await res.json();
        setProjects(data);
        return data;
      }
    } catch (e) {
      /* ignore */
    } finally {
      setProjectsLoading(false);
    }
    return [];
  }

  async function fetchModules() {
    try {
      const res = await fetch(`${API_BASE}/api/modules`);
      if (res.ok) {
        const data = await res.json();
        setAvailableModules(data);
      }
    } catch (e) {
      /* ignore */
    }
  }

  const fetchProjectLifecycle = async projectId => {
    setLifecycleLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/lifecycle`);
      if (res.ok) {
        const data = await res.json();
        setLifecyclePhases(data);
      }
    } catch (e) {
      console.error('Failed to fetch project lifecycle progress', e);
    } finally {
      setLifecycleLoading(false);
    }
  };

  const fetchProjectMappings = async projectId => {
    setMappingsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/mappings`);
      if (res.ok) {
        const data = await res.json();
        setMappings(data);
      }
    } catch (e) {
      console.error('Failed to fetch project mappings', e);
    } finally {
      setMappingsLoading(false);
    }
  };

  async function fetchPreview(entity, page) {
    if (!activeProject) return;
    setPreviewLoading(true);
    setSelectedIds(new Set());
    try {
      const url = `${API_BASE}/api/preview/${entity}?page=${page}&limit=15&project_id=${activeProject.id}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setPreviewData(data.data);
        setPreviewTotal(data.total);
        setPreviewPage(data.page);
        setPreviewTotalPages(data.total_pages);
      } else {
        setPreviewData([]);
        setPreviewTotal(0);
      }
    } catch (e) {
      setPreviewData([]);
      addToast('Failed to load data. Check connection.', 'error');
    } finally {
      setPreviewLoading(false);
    }
  }

  const loadProjectData = async (project, showLoader = false) => {
    if (showLoader) setProjectLoading(true);
    try {
      const projRes = await fetch(`${API_BASE}/api/projects/${project.id}`);
      let dbProject = project;
      if (projRes.ok) {
        dbProject = await projRes.json();
      }

      const connRes = await fetch(`${API_BASE}/api/projects/${project.id}/connections`);
      let connectionsData = [];
      let bcConn = null;
      let sfConn = null;
      if (connRes.ok) {
        connectionsData = await connRes.json();
        bcConn = connectionsData.find(c => c.platform === 'bigcommerce');
        sfConn = connectionsData.find(c => c.platform === 'shopify');
      }

      setProjectBcStoreHash(bcConn?.bc_store_hash || '');
      setProjectBcClientId(bcConn?.bc_client_id || '');
      setProjectBcAccessToken(bcConn?.bc_access_token || '');
      setBcValidationStatus(bcConn?.validation_status || 'NOT_TESTED');
      setBcValidationError(bcConn?.validation_error || null);

      setProjectSfStoreName(sfConn?.sf_store_name || '');
      setProjectSfAccessToken(sfConn?.sf_access_token || '');
      setSfValidationStatus(sfConn?.validation_status || 'NOT_TESTED');
      setSfValidationError(sfConn?.validation_error || null);

      const statsRes = await fetch(`${API_BASE}/api/projects/${project.id}/stats`);
      let statsData = {
        source_counts: { products: 0, categories: 0, brands: 0, customers: 0, orders: 0 },
        bc_connected: false,
        sf_connected: false,
        latest_job: null,
      };
      if (statsRes.ok) {
        statsData = await statsRes.json();
      }

      const updatedProject = {
        ...dbProject,
        connections: connectionsData,
        bc_connected: statsData.bc_connected,
        sf_connected: statsData.sf_connected,
        latest_job: statsData.latest_job,
      };

      const timeSinceModuleUpdate = Date.now() - moduleUpdateTimestampRef.current;
      if (timeSinceModuleUpdate < 5000) {
        setActiveProject(prev => {
          if (!prev) return updatedProject;
          return {
            ...updatedProject,
            selected_modules: prev.selected_modules,
          };
        });
      } else {
        setActiveProject(updatedProject);
      }
      setCounts(statsData.source_counts || { products: 0, categories: 0, brands: 0, customers: 0, orders: 0 });
      setBcConnected(statsData.bc_connected);

      await Promise.all([
        fetchProjectLifecycle(project.id),
        fetchProjectMappings(project.id),
      ]);

      const job = statsData.latest_job;
      if (job && (job.status === 'running' || job.status === 'pending')) {
        setProgress(job);
        startProjectPolling(project.id);
      } else {
        stopPolling();
        if (job) setProgress(job);
      }
    } catch (e) {
      console.error('Failed to load project details', e);
    } finally {
      if (showLoader) setProjectLoading(false);
    }
  };

  const startProjectPolling = projectId => {
    stopPolling();
    setPollErrorCount(0);
    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/projects/${projectId}/migration/status`);
        if (!res.ok) {
          setPollErrorCount(c => c + 1);
          return;
        }
        const data = await res.json();
        setPollErrorCount(0);
        setLastPollAt(new Date().toLocaleTimeString());

        if (data.job) setProgress(data.job);
        if (data.logs) setLogs(data.logs);
        if (data.status === 'completed') {
          stopPolling();
          setActivePage('complete');
          addToast('Migration completed!', 'success');
          loadProjectData({ id: projectId });
          fetchProjectLifecycle(projectId);
          fetchProjects();
        } else if (data.status === 'failed' || data.status === 'cancelled') {
          stopPolling();
          addToast(`Migration ${data.status}`, data.status === 'failed' ? 'error' : 'warning');
          loadProjectData({ id: projectId });
          fetchProjectLifecycle(projectId);
          fetchProjects();
        }
      } catch (e) {
        setPollErrorCount(c => c + 1);
      }
    }, 1000);
  };

  const parseUrl = async (projectsList = projects) => {
    const path = window.location.pathname;

    if (path === '/' || path === '/project' || path === '/projects') {
      stopPolling();
      setActivePage('projects');
      setActiveProject(null);
      return;
    }

    const stepMatch = path.match(/^\/project\/step([1-5])$/);
    if (stepMatch) {
      stopPolling();
      const step = parseInt(stepMatch[1], 10);
      setActivePage('new-project');
      setWizardStep(step);

      const savedDraftId = localStorage.getItem('bc_to_sf_wizard_draft_id');
      if (savedDraftId) {
        const draftId = parseInt(savedDraftId, 10);
        try {
          const res = await fetch(`${API_BASE}/api/projects/${draftId}/connections`);
          if (res.ok) {
            const connections = await res.json();
            const bcConn = connections.find(c => c.platform === 'bigcommerce');
            const sfConn = connections.find(c => c.platform === 'shopify');
            const isBcValid = bcConn?.validation_status === 'VALID';
            const isSfValid = sfConn?.validation_status === 'VALID';

            setWizardValidation(prev => ({
              bc: isBcValid ? 'valid' : bcConn?.validation_status === 'INVALID' ? 'invalid' : prev.bc,
              sf: isSfValid ? 'valid' : sfConn?.validation_status === 'INVALID' ? 'invalid' : prev.sf,
              bc_loading: false,
              sf_loading: false,
            }));

            if (step === 3 && isSfValid) {
              setWizardStep(4);
            }
          }
        } catch (e) {
          console.error('Failed to restore validation status from draft project', e);
        }
      }
      return;
    }

    const projectMatch = path.match(/^\/project\/([^/]+)(?:\/([a-zA-Z0-9_-]+))?$/);
    if (projectMatch) {
      const nameOrId = decodeURIComponent(projectMatch[1]);
      const subpage = projectMatch[2] || 'project-overview';

      let proj;
      const idParsed = parseInt(nameOrId, 10);
      if (!Number.isNaN(idParsed)) {
        proj = projectsList.find(p => p.id === idParsed);
      }
      if (!proj) {
        proj = projectsList.find(p => p.project_name.toLowerCase() === nameOrId.toLowerCase());
      }

      if (!proj) {
        try {
          const res = await fetch(`${API_BASE}/api/projects`);
          if (res.ok) {
            const allProjs = await res.json();
            setProjects(allProjs);
            if (!Number.isNaN(idParsed)) {
              proj = allProjs.find(p => p.id === idParsed);
            }
            if (!proj) {
              proj = allProjs.find(p => p.project_name.toLowerCase() === nameOrId.toLowerCase());
            }
          }
        } catch (e) {
          console.error('Failed to fetch project on route load', e);
        }
      }

      if (proj) {
        setActiveProject(proj);
        setActivePage(subpage);
        loadProjectData(proj, false);
      } else {
        stopPolling();
        window.history.replaceState(null, '', '/project');
        setActivePage('projects');
        setActiveProject(null);
      }
    }
  };

  const advanceLifecyclePhase = async phaseId => {
    if (!activeProject) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/lifecycle/advance/${phaseId}`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = await res.json();
        addToast(data.message || 'Phase marked as complete.', 'success');
        if (data.project_status) {
          setActiveProject(prev => (prev ? { ...prev, status: data.project_status } : null));
        }
        fetchProjectLifecycle(activeProject.id);
        fetchProjects();
      }
    } catch (e) {
      addToast('Failed to advance phase status', 'error');
    }
  };

  const handleUpdateMapping = async (mappingId, destType, destField) => {
    if (!activeProject) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/mappings/${mappingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination_type: destType,
          destination_field: destField,
          mapping_status: 'approved',
        }),
      });
      if (res.ok) {
        addToast('Mapping rule saved!', 'success');
        fetchProjectMappings(activeProject.id);
        fetchProjectLifecycle(activeProject.id);
      }
    } catch (e) {
      addToast('Failed to update mapping rule', 'error');
    }
  };

  const handleResetMappings = () => {
    if (!activeProject) return;
    setConfirmDialog({
      title: 'Reset field mappings',
      message: 'Are you sure you want to reset all mappings back to spec defaults?',
      confirmLabel: 'Reset mappings',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/mappings/reset`, {
            method: 'POST',
          });
          if (res.ok) {
            addToast('Mappings reset to spec defaults!', 'success');
            fetchProjectMappings(activeProject.id);
            fetchProjectLifecycle(activeProject.id);
          }
        } catch (e) {
          addToast('Failed to reset mapping rules', 'error');
        }
      },
    });
  };

  // ─── Lifecycle Effects ─────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      const projs = await fetchProjects();
      await fetchModules();
      await parseUrl(projs);
    };
    init();

    const handlePopState = () => {
      parseUrl();
    };
    window.addEventListener('popstate', handlePopState);

    const toastTimers = toastTimersRef.current;
    return () => {
      window.removeEventListener('popstate', handlePopState);
      stopPolling();
      toastTimers.forEach(t => clearTimeout(t));
      toastTimers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    const canFetch = activeProject ? bcValidationStatus === 'VALID' : bcConnected;
    let timeoutId;
    if (DATA_PAGES.includes(activePage) && canFetch) {
      timeoutId = setTimeout(() => {
        fetchPreview(activePage, 1);
      }, 0);
    }
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, bcConnected, activeProject, bcValidationStatus]);

  useEffect(() => {
    if (activePage === 'new-project') {
      const targetPath = `/project/step${wizardStep}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  }, [wizardStep, activePage]);

  useEffect(() => {
    if (wizardData && (wizardData.project_name || wizardData.bc_store_hash || wizardData.sf_store_name)) {
      localStorage.setItem('bc_to_sf_wizard_data', JSON.stringify(wizardData));
    }
  }, [wizardData]);

  useEffect(() => {
    if (wizardModules && wizardModules.length > 0) {
      localStorage.setItem('bc_to_sf_wizard_modules', JSON.stringify(wizardModules));
    }
  }, [wizardModules]);

  useEffect(() => {
    if (wizardCreatedProjectId) {
      localStorage.setItem('bc_to_sf_wizard_draft_id', wizardCreatedProjectId);
    } else {
      localStorage.removeItem('bc_to_sf_wizard_draft_id');
    }
  }, [wizardCreatedProjectId]);

  useEffect(() => {
    if (wizardValidation) {
      localStorage.setItem('bc_to_sf_wizard_validation', JSON.stringify(wizardValidation));
    }
  }, [wizardValidation]);

  useEffect(() => {
    const titles = {
      projects: 'Projects — Migration Engine',
      'new-project': `New project (Step ${wizardStep} of 5) — Migration Engine`,
      'project-overview': `${activeProject?.project_name || 'Project'} — Migration Engine`,
      lifecycle: `Lifecycle — ${activeProject?.project_name || 'Project'} — Migration Engine`,
      'mapping-rules': `Mapping rules — ${activeProject?.project_name || 'Project'} — Migration Engine`,
      progress: `Migration progress — ${activeProject?.project_name || 'Project'} — Migration Engine`,
      complete: `Migration complete — ${activeProject?.project_name || 'Project'} — Migration Engine`,
    };
    const dataLabel = DATA_BROWSER_ENTITIES.find(e => e.key === activePage)?.label;
    document.title = dataLabel
      ? `${dataLabel} — ${activeProject?.project_name || 'Data browser'} — Migration Engine`
      : titles[activePage] || 'Migration Engine — BigCommerce to Shopify';
  }, [activePage, activeProject, wizardStep]);

  // ─── Connection Handlers ───────────────────────────────────────
  const handleUpdateBC = async () => {
    if (!activeProject || bcValidatingRef.current) return;
    bcValidatingRef.current = true;
    setBcTestingProject(true);
    setBcValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'bigcommerce',
          bc_store_hash: projectBcStoreHash,
          bc_client_id: projectBcClientId,
          bc_access_token: projectBcAccessToken,
        }),
      });
      if (!saveRes.ok) throw new Error('Failed to update BigCommerce credentials');
      const conn = await saveRes.json();
      setBcValidationStatus(conn.validation_status || 'NOT_TESTED');
      addToast('BigCommerce credentials updated!', 'success');
      await loadProjectData(activeProject);
      fetchProjects();
    } catch (err) {
      setBcValidationError(err.message);
      addToast(err.message, 'error');
    } finally {
      bcValidatingRef.current = false;
      setBcTestingProject(false);
    }
  };

  const handleUpdateSF = async () => {
    if (!activeProject || sfValidatingRef.current) return;
    sfValidatingRef.current = true;
    setSfTestingProject(true);
    setSfValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'shopify',
          sf_store_name: projectSfStoreName,
          sf_access_token: projectSfAccessToken,
        }),
      });
      if (!saveRes.ok) throw new Error('Failed to update Shopify credentials');
      const conn = await saveRes.json();
      setSfValidationStatus(conn.validation_status || 'NOT_TESTED');
      addToast('Shopify credentials updated!', 'success');
      await loadProjectData(activeProject);
      fetchProjects();
    } catch (err) {
      setSfValidationError(err.message);
      addToast(err.message, 'error');
    } finally {
      sfValidatingRef.current = false;
      setSfTestingProject(false);
    }
  };

  const handleSaveAndValidateBC = async () => {
    if (!activeProject || bcValidatingRef.current) return;
    bcValidatingRef.current = true;
    setBcTestingProject(true);
    setBcValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'bigcommerce',
          bc_store_hash: projectBcStoreHash,
          bc_client_id: projectBcClientId,
          bc_access_token: projectBcAccessToken,
        }),
      });
      if (!saveRes.ok) throw new Error('Failed to save BigCommerce settings');
      const conn = await saveRes.json();

      const valRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections/${conn.id}/validate`, {
        method: 'POST',
      });
      const valData = await valRes.json();
      setBcValidationStatus(valData.validation_status);
      if (valData.validation_status === 'VALID') {
        addToast('BigCommerce credentials saved & validated!', 'success');
      } else {
        setBcValidationError(valData.error || 'Validation failed');
        addToast('BigCommerce validation failed', 'error');
      }

      await loadProjectData(activeProject);
      fetchProjects();
    } catch (err) {
      setBcValidationError(err.message);
      addToast(err.message, 'error');
    } finally {
      bcValidatingRef.current = false;
      setBcTestingProject(false);
    }
  };

  const handleSaveAndValidateSF = async () => {
    if (!activeProject || sfValidatingRef.current) return;
    sfValidatingRef.current = true;
    setSfTestingProject(true);
    setSfValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'shopify',
          sf_store_name: projectSfStoreName,
          sf_access_token: projectSfAccessToken,
        }),
      });
      if (!saveRes.ok) throw new Error('Failed to save Shopify settings');
      const conn = await saveRes.json();

      const valRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections/${conn.id}/validate`, {
        method: 'POST',
      });
      const valData = await valRes.json();
      setSfValidationStatus(valData.validation_status);
      if (valData.validation_status === 'VALID') {
        addToast('Shopify credentials saved & validated!', 'success');
      } else {
        setSfValidationError(valData.error || 'Validation failed');
        addToast('Shopify validation failed', 'error');
      }

      await loadProjectData(activeProject);
      fetchProjects();
    } catch (err) {
      setSfValidationError(err.message);
      addToast(err.message, 'error');
    } finally {
      sfValidatingRef.current = false;
      setSfTestingProject(false);
    }
  };

  const handleUpdateProjectModules = async updatedModules => {
    if (!activeProject) return;
    const previousModules = activeProject.selected_modules || [];
    moduleUpdateTimestampRef.current = Date.now();
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/modules`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modules: updatedModules }),
      });
      if (res.ok) {
        const data = await res.json();
        addToast(data.message || 'Modules updated!', 'success');
        fetchProjectLifecycle(activeProject.id);
        fetchProjects();
      } else {
        setActiveProject(prev => {
          if (!prev) return null;
          return { ...prev, selected_modules: previousModules };
        });
        addToast('Failed to update modules', 'error');
      }
    } catch (e) {
      setActiveProject(prev => {
        if (!prev) return null;
        return { ...prev, selected_modules: previousModules };
      });
      addToast('Failed to update modules', 'error');
    }
  };

  const openProject = project => {
    stopPolling();
    window.history.pushState(null, '', `/project/${encodeURIComponent(project.project_name)}`);
    setActiveProject(project);
    setActivePage('project-overview');
    loadProjectData(project, true);
  };

  const handlePageChange = newPage => {
    fetchPreview(activePage, newPage);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === previewData.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(previewData.map(item => item.id)));
    }
  };

  const toggleSelect = id => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ─── Migration Handlers ────────────────────────────────────────
  const handleStartMigration = async () => {
    if (!activeProject || migratingRef.current) return;
    migratingRef.current = true;
    setMigrating(true);
    try {
      const coreEntities = ['brands', 'categories', 'products', 'customers', 'orders'];
      const entitiesToMigrate = (activeProject.selected_modules || []).filter(m =>
        coreEntities.includes(m)
      );

      if (entitiesToMigrate.length === 0) {
        addToast(
          'No compatible modules selected for migration (e.g. Products, Categories, Customers, etc.)',
          'warning'
        );
        return;
      }
      const body = { entities: entitiesToMigrate };
      const url = `${API_BASE}/api/projects/${activeProject.id}/migrate`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setLogs([]);
        setProgress({
          id: data.job_id,
          status: data.status || 'pending',
          total_categories: 0,
          migrated_categories: 0,
          total_brands: 0,
          migrated_brands: 0,
          total_products: 0,
          migrated_products: 0,
          total_customers: 0,
          migrated_customers: 0,
          total_orders: 0,
          migrated_orders: 0,
        });
        setActivePage('progress');
        startProjectPolling(activeProject.id);
        addToast('Migration started!', 'success');
      } else {
        addToast(data.detail || 'Migration failed to start', 'error');
      }
    } catch {
      addToast('Error starting migration', 'error');
    } finally {
      migratingRef.current = false;
      setMigrating(false);
    }
  };

  const handleMigrateSelected = async entityType => {
    if (!activeProject || migratingRef.current) return;
    migratingRef.current = true;
    setMigrating(true);
    const ids = Array.from(selectedIds);
    try {
      const body = {
        entities: [entityType === 'categories' ? 'categories' : entityType],
        [`${entityType === 'categories' ? 'category' : entityType.replace(/s$/, '')}_ids`]:
          ids.length > 0 ? ids : null,
      };
      if (entityType === 'products' && !body.entities.includes('brands')) {
        body.entities.push('brands');
      }
      const url = `${API_BASE}/api/projects/${activeProject.id}/migrate`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setLogs([]);
        setProgress({
          id: data.job_id,
          status: data.status || 'pending',
          total_categories: 0,
          migrated_categories: 0,
          total_brands: 0,
          migrated_brands: 0,
          total_products: 0,
          migrated_products: 0,
          total_customers: 0,
          migrated_customers: 0,
          total_orders: 0,
          migrated_orders: 0,
        });
        setActivePage('progress');
        startProjectPolling(activeProject.id);
        addToast(
          `Migrating ${ids.length > 0 ? `${ids.length} selected ` : 'all '}${entityType}!`,
          'success'
        );
      } else {
        addToast(data.detail || 'Failed to start migration', 'error');
      }
    } catch (err) {
      addToast('Error starting migration', 'error');
    } finally {
      migratingRef.current = false;
      setMigrating(false);
    }
  };

  const handleCancel = async () => {
    if (!activeProject || cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelling(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/migration/cancel`, {
        method: 'POST',
      });
      if (res.ok) {
        addToast('Cancellation request submitted', 'info');
      } else {
        addToast('Unable to cancel job in its current state', 'warning');
      }
    } catch (e) {
      addToast('Failed to send cancellation request', 'error');
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  };

  const resetWizard = () => {
    setWizardStep(1);
    setWizardData({
      project_name: '',
      notes: '',
      bc_store_hash: '',
      bc_client_id: '',
      bc_access_token: '',
      sf_store_name: '',
      sf_access_token: '',
    });
    setWizardModules([]);
    setWizardValidation({ bc: null, sf: null, bc_loading: false, sf_loading: false });
    setWizardCreatedProjectId(null);
    localStorage.removeItem('bc_to_sf_wizard_data');
    localStorage.removeItem('bc_to_sf_wizard_modules');
    localStorage.removeItem('bc_to_sf_wizard_draft_id');
    localStorage.removeItem('bc_to_sf_wizard_validation');
  };

  // ─── Wizard Helpers ────────────────────────────────────────────
  const handleWizardCreateProject = async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setWizardCreating(true);
    try {
      let project;
      if (wizardCreatedProjectId) {
        const projRes = await fetch(`${API_BASE}/api/projects/${wizardCreatedProjectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_name: wizardData.project_name,
            notes: wizardData.notes,
          }),
        });
        if (!projRes.ok) throw new Error('Failed to update project details');
        project = await projRes.json();
      } else {
        const projRes = await fetch(`${API_BASE}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_name: wizardData.project_name,
            notes: wizardData.notes,
          }),
        });
        if (!projRes.ok) throw new Error('Failed to create project');
        project = await projRes.json();
      }

      // Save each connection, then run the project-level test so it is marked connected
      // (starting a migration requires both connections to be tested).
      const saveAndValidate = async res => {
        if (!res.ok) return;
        const conn = await res.json();
        await fetch(`${API_BASE}/api/projects/${project.id}/connections/${conn.id}/validate`, {
          method: 'POST',
        });
      };

      if (wizardData.bc_store_hash) {
        const bcRes = await fetch(`${API_BASE}/api/projects/${project.id}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: 'bigcommerce',
            bc_store_hash: wizardData.bc_store_hash,
            bc_client_id: wizardData.bc_client_id,
            bc_access_token: wizardData.bc_access_token,
          }),
        });
        await saveAndValidate(bcRes);
      }

      if (wizardData.sf_store_name) {
        const sfRes = await fetch(`${API_BASE}/api/projects/${project.id}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: 'shopify',
            sf_store_name: wizardData.sf_store_name,
            sf_access_token: wizardData.sf_access_token,
          }),
        });
        await saveAndValidate(sfRes);
      }

      if (wizardModules.length > 0) {
        await fetch(`${API_BASE}/api/projects/${project.id}/modules`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modules: wizardModules }),
        });
      }

      addToast(`Project "${project.project_name}" created!`, 'success');
      await fetchProjects();
      setActivePage('projects');
      window.history.pushState(null, '', '/project');
      resetWizard();
    } catch (err) {
      addToast(`Failed to create project: ${err.message}`, 'error');
    } finally {
      creatingRef.current = false;
      setWizardCreating(false);
    }
  };

  const handleWizardValidateBC = async () => {
    setWizardValidation(prev => ({ ...prev, bc_loading: true, bc_error: null }));
    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bc_store_hash: wizardData.bc_store_hash,
          bc_client_id: wizardData.bc_client_id,
          bc_access_token: wizardData.bc_access_token,
          sf_store_name: wizardData.sf_store_name || 'placeholder',
          sf_access_token: wizardData.sf_access_token || 'placeholder',
        }),
      });
      const data = await res.json();
      setWizardValidation(prev => ({
        ...prev,
        bc: data.bc_connected ? 'valid' : 'invalid',
        bc_error: data.bc_connected ? null : data.error || 'BigCommerce connection failed',
        bc_loading: false,
      }));
      if (data.bc_connected) {
        addToast('BigCommerce connected!', 'success');
      } else {
        addToast(data.error || 'BigCommerce connection failed', 'error');
      }
    } catch (err) {
      setWizardValidation(prev => ({
        ...prev,
        bc: 'invalid',
        bc_error: err.message,
        bc_loading: false,
      }));
      addToast('Connection test failed', 'error');
    }
  };

  const handleWizardValidateSF = async () => {
    setWizardValidation(prev => ({ ...prev, sf_loading: true, sf_error: null }));
    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bc_store_hash: wizardData.bc_store_hash || 'placeholder',
          bc_client_id: wizardData.bc_client_id || 'placeholder',
          bc_access_token: wizardData.bc_access_token || 'placeholder',
          sf_store_name: wizardData.sf_store_name,
          sf_access_token: wizardData.sf_access_token,
        }),
      });
      const data = await res.json();
      setWizardValidation(prev => ({
        ...prev,
        sf: data.sf_connected ? 'valid' : 'invalid',
        sf_error: data.sf_connected ? null : data.error || 'Shopify connection failed',
        sf_loading: false,
      }));
      if (data.sf_connected) {
        addToast('Shopify connected!', 'success');
      } else {
        addToast(data.error || 'Shopify connection failed', 'error');
      }
    } catch (err) {
      setWizardValidation(prev => ({
        ...prev,
        sf: 'invalid',
        sf_error: err.message,
        sf_loading: false,
      }));
      addToast('Connection test failed', 'error');
    }
  };

  const handleWizardOAuthSF = async () => {
    if (!wizardData.sf_store_name) {
      addToast('Please enter a Shopify Store Name first', 'warning');
      return;
    }
    setWizardValidation(prev => ({ ...prev, sf_loading: true }));
    try {
      let projectId = wizardCreatedProjectId;
      if (!projectId) {
        const projRes = await fetch(`${API_BASE}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_name: wizardData.project_name || 'OAuth Pending Project',
            notes: wizardData.notes,
          }),
        });
        if (!projRes.ok) throw new Error('Failed to initiate project for OAuth');
        const project = await projRes.json();
        projectId = project.id;
        setWizardCreatedProjectId(projectId);
        localStorage.setItem('bc_to_sf_wizard_draft_id', projectId);
      } else {
        localStorage.setItem('bc_to_sf_wizard_draft_id', projectId);
      }

      const connRes = await fetch(`${API_BASE}/api/projects/${projectId}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'shopify',
          sf_store_name: wizardData.sf_store_name,
        }),
      });
      if (!connRes.ok) throw new Error('Failed to initiate connection for OAuth');

      if (wizardData.bc_store_hash) {
        await fetch(`${API_BASE}/api/projects/${projectId}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: 'bigcommerce',
            bc_store_hash: wizardData.bc_store_hash,
            bc_client_id: wizardData.bc_client_id,
            bc_access_token: wizardData.bc_access_token,
          }),
        });
      }

      localStorage.setItem('bc_to_sf_wizard_data', JSON.stringify(wizardData));
      localStorage.setItem('bc_to_sf_wizard_validation', JSON.stringify(wizardValidation));
      const oauthUrl = `${API_BASE}/api/shopify/auth?project_id=${projectId}&shop=${encodeURIComponent(
        wizardData.sf_store_name
      )}&redirect_back=${encodeURIComponent(`${window.location.origin}/project/step${wizardStep}`)}`;
      window.location.assign(oauthUrl);
    } catch (err) {
      setWizardValidation(prev => ({ ...prev, sf_loading: false }));
      addToast(err.message, 'error');
    }
  };

  // ─── Module Dependency Graph Helpers ───────────────────────────
  const getDependentModules = (keyToDeselect, currentSelected) => {
    const toRemove = new Set([keyToDeselect]);
    let addedNew = true;
    while (addedNew) {
      addedNew = false;
      for (const otherKey of currentSelected) {
        if (toRemove.has(otherKey)) continue;
        const otherMod = availableModules[otherKey];
        if (otherMod && otherMod.hard_deps) {
          const hasDepInToRemove = otherMod.hard_deps.some(dep => toRemove.has(dep));
          if (hasDepInToRemove) {
            toRemove.add(otherKey);
            addedNew = true;
          }
        }
      }
    }
    return toRemove;
  };

  const getRequiredHardDependencies = key => {
    const toAdd = new Set();
    const queue = [key];
    while (queue.length > 0) {
      const currentKey = queue.shift();
      if (!toAdd.has(currentKey)) {
        toAdd.add(currentKey);
        const mod = availableModules[currentKey];
        if (mod && mod.hard_deps) {
          for (const dep of mod.hard_deps) {
            queue.push(dep);
          }
        }
      }
    }
    return toAdd;
  };

  const toggleWizardModule = key => {
    const isSelected = wizardModules.includes(key);
    const mod = availableModules[key];
    if (!mod) return;

    if (isSelected) {
      const toRemoveSet = getDependentModules(key, wizardModules);
      const dependentKeys = Array.from(toRemoveSet).filter(k => k !== key);
      setWizardModules(prev => prev.filter(m => !toRemoveSet.has(m)));

      if (dependentKeys.length > 0) {
        const dependentLabels = dependentKeys.map(k => availableModules[k]?.label || k);
        addToast(`Removed ${mod.label} and its dependent modules: ${dependentLabels.join(', ')}`, 'warning');
      } else {
        addToast(`Removed ${mod.label}`, 'info');
      }
    } else {
      const allRequired = getRequiredHardDependencies(key);
      const newlySelected = Array.from(allRequired).filter(k => !wizardModules.includes(k) && k !== key);
      setWizardModules(prev => Array.from(new Set([...prev, ...allRequired])));

      if (newlySelected.length > 0) {
        const newlySelectedLabels = newlySelected.map(k => availableModules[k]?.label || k);
        addToast(
          `Selected ${mod.label} and its required parent modules: ${newlySelectedLabels.join(', ')}`,
          'success'
        );
      } else {
        addToast(`Selected ${mod.label}`, 'success');
      }
    }
  };

  const handleToggleProjectModule = key => {
    if (!activeProject) return;
    const mod = availableModules[key];
    if (!mod) return;
    const current = activeProject.selected_modules || [];
    const isSelected = current.includes(key);
    let next;

    if (isSelected) {
      const toRemoveSet = getDependentModules(key, current);
      const dependentKeys = Array.from(toRemoveSet).filter(k => k !== key);
      next = current.filter(m => !toRemoveSet.has(m));

      if (dependentKeys.length > 0) {
        const dependentLabels = dependentKeys.map(k => availableModules[k]?.label || k);
        addToast(`Removed ${mod.label} and its dependent modules: ${dependentLabels.join(', ')}`, 'warning');
      } else {
        addToast(`Removed ${mod.label}`, 'info');
      }
    } else {
      const allRequired = getRequiredHardDependencies(key);
      const newlySelected = Array.from(allRequired).filter(k => !current.includes(k) && k !== key);
      next = Array.from(new Set([...current, ...allRequired]));

      if (newlySelected.length > 0) {
        const newlySelectedLabels = newlySelected.map(k => availableModules[k]?.label || k);
        addToast(
          `Selected ${mod.label} and its required parent modules: ${newlySelectedLabels.join(', ')}`,
          'success'
        );
      } else {
        addToast(`Selected ${mod.label}`, 'success');
      }
    }

    setActiveProject(prev => ({ ...prev, selected_modules: next }));
    handleUpdateProjectModules(next);
  };

  const handleSelectAllModules = () => {
    if (!activeProject) return;
    const allKeys = Object.keys(availableModules);
    setActiveProject(prev => ({ ...prev, selected_modules: allKeys }));
    handleUpdateProjectModules(allKeys);
  };

  const handleClearAllModules = () => {
    if (!activeProject) return;
    setConfirmDialog({
      title: 'Clear all modules',
      message: 'Are you sure you want to remove all selected modules?',
      confirmLabel: 'Clear all',
      danger: true,
      onConfirm: () => {
        setConfirmDialog(null);
        setActiveProject(prev => ({ ...prev, selected_modules: [] }));
        handleUpdateProjectModules([]);
      },
    });
  };

  const handleDeleteProject = proj => {
    setConfirmDialog({
      title: 'Delete project',
      message: `Are you sure you want to delete "${proj.project_name}"? This cannot be undone.`,
      confirmLabel: 'Delete project',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const res = await fetch(`${API_BASE}/api/projects/${proj.id}`, { method: 'DELETE' });
          if (res.ok) {
            addToast('Project deleted', 'success');
            await fetchProjects();
            if (activeProject?.id === proj.id) {
              stopPolling();
              setActiveProject(null);
              setActivePage('projects');
            }
          }
        } catch {
          addToast('Failed to delete project', 'error');
        }
      },
    });
  };

  const handleRunStoreAudit = async () => {
    const bcConn = activeProject?.connections?.find(c => c.platform === 'bigcommerce') || activeProject?.connections?.[0];
    if (bcConn?.id) {
      addToast('Starting store audit scan...', 'info');
      try {
        const valRes = await fetch(
          `${API_BASE}/api/projects/${activeProject.id}/connections/${bcConn.id}/validate`,
          { method: 'POST' }
        );
        if (valRes.ok) {
          addToast('Store audit complete!', 'success');
          advanceLifecyclePhase(2);
          loadProjectData(activeProject);
        } else {
          addToast('Audit connection check failed.', 'error');
        }
      } catch {
        addToast('Audit connection check failed.', 'error');
      }
    } else {
      addToast('Credentials not validated yet.', 'warning');
    }
  };

  const handleExportCsv = async () => {
    if (!activeProject) return;
    addToast('Exporting BigCommerce raw items to CSV...', 'info');
    const link = document.createElement('a');
    link.href = `${API_BASE}/api/projects/${activeProject.id}/export/csv`;
    link.setAttribute('download', '');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    await advanceLifecyclePhase(4);
  };

  // ─── Navigation ────────────────────────────────────────────────
  const navigateTo = page => {
    let path = '/project';
    if (page === 'projects') {
      stopPolling();
      path = '/project';
      setActiveProject(null);
    } else if (page === 'new-project') {
      stopPolling();
      path = `/project/step${wizardStep}`;
      setActiveProject(null);
    } else if (activeProject) {
      if (page === 'project-overview') {
        path = `/project/${encodeURIComponent(activeProject.project_name)}`;
      } else {
        path = `/project/${encodeURIComponent(activeProject.project_name)}/${page}`;
      }
    }

    window.history.pushState(null, '', path);
    setActivePage(page);
  };

  const firstBrowseableEntity = DATA_PAGES.find(k =>
    activeProject?.selected_modules?.includes(k)
  );
  const canBrowseData = bcValidationStatus === 'VALID' && Boolean(firstBrowseableEntity);
  const isDataBrowserPage = DATA_PAGES.includes(activePage);
  const activeProjectStatus = activeProject ? STATUS_CONFIG[activeProject.status] || STATUS_CONFIG.DRAFT : null;
  const showProgressTab =
    activePage === 'progress' ||
    progress.status === 'running' ||
    progress.status === 'pending' ||
    activeProject?.latest_job?.status === 'running' ||
    activeProject?.latest_job?.status === 'pending';

  const renderPage = () => {
    if (projectLoading) {
      return (
        <section className="panel panel-body" aria-busy="true" aria-label="Loading project">
          <span className="skel" style={{ width: '35%' }} />
          <span className="skel" style={{ width: '85%', marginTop: 12 }} />
          <span className="skel" style={{ width: '65%', marginTop: 12 }} />
        </section>
      );
    }

    switch (activePage) {
      case 'projects':
        return (
          <ProjectsView
            projects={projects}
            projectsLoading={projectsLoading}
            onNewProject={() => {
              resetWizard();
              navigateTo('new-project');
            }}
            onOpenProject={openProject}
            onDeleteProject={handleDeleteProject}
          />
        );
      case 'new-project':
        return (
          <WizardView
            wizardStep={wizardStep}
            setWizardStep={setWizardStep}
            wizardData={wizardData}
            setWizardData={setWizardData}
            wizardValidation={wizardValidation}
            wizardModules={wizardModules}
            availableModules={availableModules}
            wizardCreating={wizardCreating}
            onCancelWizard={() => {
              resetWizard();
              navigateTo('projects');
            }}
            onValidateBC={handleWizardValidateBC}
            onValidateSF={handleWizardValidateSF}
            onOAuthSF={handleWizardOAuthSF}
            onToggleModule={toggleWizardModule}
            onCreateProject={handleWizardCreateProject}
          />
        );
      case 'project-overview':
        return (
          <OverviewView
            activeProject={activeProject}
            counts={counts}
            availableModules={availableModules}
            projectBcStoreHash={projectBcStoreHash}
            setProjectBcStoreHash={setProjectBcStoreHash}
            projectBcClientId={projectBcClientId}
            setProjectBcClientId={setProjectBcClientId}
            projectBcAccessToken={projectBcAccessToken}
            setProjectBcAccessToken={setProjectBcAccessToken}
            projectSfStoreName={projectSfStoreName}
            setProjectSfStoreName={setProjectSfStoreName}
            projectSfAccessToken={projectSfAccessToken}
            setProjectSfAccessToken={setProjectSfAccessToken}
            bcValidationStatus={bcValidationStatus}
            sfValidationStatus={sfValidationStatus}
            bcValidationError={bcValidationError}
            sfValidationError={sfValidationError}
            bcTestingProject={bcTestingProject}
            sfTestingProject={sfTestingProject}
            migrating={migrating}
            onBackToProjects={() => navigateTo('projects')}
            onUpdateBC={handleUpdateBC}
            onSaveAndValidateBC={handleSaveAndValidateBC}
            onUpdateSF={handleUpdateSF}
            onSaveAndValidateSF={handleSaveAndValidateSF}
            onToggleProjectModule={handleToggleProjectModule}
            onSelectAllModules={handleSelectAllModules}
            onClearAllModules={handleClearAllModules}
            onStartMigration={handleStartMigration}
            onViewProgress={() => navigateTo('progress')}
            onViewResults={() => navigateTo('complete')}
          />
        );
      case 'lifecycle':
        return (
          <LifecycleView
            activeProject={activeProject}
            lifecyclePhases={lifecyclePhases}
            selectedPhaseId={selectedPhaseId}
            setSelectedPhaseId={setSelectedPhaseId}
            lifecycleLoading={lifecycleLoading}
            onNavigate={navigateTo}
            onRunStoreAudit={handleRunStoreAudit}
            onExportCsv={handleExportCsv}
            onAdvancePhase={advanceLifecyclePhase}
          />
        );
      case 'mapping-rules':
        return (
          <MappingRulesView
            activeProject={activeProject}
            mappings={mappings}
            mappingsLoading={mappingsLoading}
            onUpdateMapping={handleUpdateMapping}
            onResetMappings={handleResetMappings}
          />
        );
      case 'products':
      case 'categories':
      case 'customers':
      case 'orders':
      case 'brands':
      case 'product_variants':
      case 'inventory':
        return (
          <DataBrowserView
            entityType={activePage}
            activeProject={activeProject}
            counts={counts}
            bcConnected={bcConnected}
            previewData={previewData}
            previewTotal={previewTotal}
            previewPage={previewPage}
            previewTotalPages={previewTotalPages}
            previewLoading={previewLoading}
            selectedIds={selectedIds}
            migrating={migrating}
            onSelectEntityTab={navigateTo}
            onToggleSelectAll={toggleSelectAll}
            onToggleSelect={toggleSelect}
            onPageChange={handlePageChange}
            onMigrateSelected={handleMigrateSelected}
          />
        );
      case 'progress':
        return (
          <ProgressView
            activeProject={activeProject}
            bcStoreHash={projectBcStoreHash}
            bcValidationStatus={bcValidationStatus}
            sfStoreName={projectSfStoreName}
            sfValidationStatus={sfValidationStatus}
            progress={progress}
            logs={logs}
            cancelling={cancelling}
            pollErrorCount={pollErrorCount}
            lastPollAt={lastPollAt}
            terminalRef={terminalRef}
            onCancel={handleCancel}
            onBackToOverview={() => navigateTo('project-overview')}
          />
        );
      case 'complete':
        return (
          <CompleteView
            activeProject={activeProject}
            bcStoreHash={projectBcStoreHash}
            bcValidationStatus={bcValidationStatus}
            sfStoreName={projectSfStoreName}
            sfValidationStatus={sfValidationStatus}
            progress={progress}
            logs={logs}
            onBackToOverview={() => {
              navigateTo('project-overview');
              if (activeProject) loadProjectData(activeProject);
            }}
          />
        );
      default:
        return (
          <ProjectsView
            projects={projects}
            projectsLoading={projectsLoading}
            onNewProject={() => {
              resetWizard();
              navigateTo('new-project');
            }}
            onOpenProject={openProject}
            onDeleteProject={handleDeleteProject}
          />
        );
    }
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="app-header">
        <div className="app-bar">
          <div className="crumbs">
            <button
              type="button"
              className="product-link"
              onClick={() => navigateTo('projects')}
            >
              Migration Engine
            </button>

            {activePage === 'new-project' && (
              <>
                <IconChevronRight />
                <button
                  type="button"
                  className="crumb-btn"
                  onClick={() => navigateTo('projects')}
                >
                  Projects
                </button>
                <IconChevronRight />
                <span className="crumb-current">New project</span>
              </>
            )}

            {activeProject && (
              <>
                <IconChevronRight />
                <button
                  type="button"
                  className="crumb-btn"
                  onClick={() => navigateTo('projects')}
                >
                  Projects
                </button>
                <IconChevronRight />
                <span className="crumb-current">{activeProject.project_name}</span>
              </>
            )}
          </div>

          <div className="app-bar-meta">
            {activeProject && activeProjectStatus ? (
              <StatusBadge tone={activeProjectStatus.tone} label={activeProjectStatus.label} />
            ) : (
              <span className="small muted">BigCommerce to Shopify</span>
            )}
          </div>
        </div>

        {activeProject && (
          <div className="app-tabs-wrap">
            <nav className="app-tabs" aria-label="Project">
              <button
                type="button"
                className="app-tab"
                aria-current={activePage === 'project-overview' ? 'page' : undefined}
                onClick={() => navigateTo('project-overview')}
              >
                Overview
              </button>
              <button
                type="button"
                className="app-tab"
                aria-current={activePage === 'lifecycle' ? 'page' : undefined}
                onClick={() => navigateTo('lifecycle')}
              >
                Lifecycle
              </button>
              <button
                type="button"
                className="app-tab"
                aria-current={activePage === 'mapping-rules' ? 'page' : undefined}
                onClick={() => navigateTo('mapping-rules')}
              >
                Mapping rules
              </button>
              {canBrowseData && (
                <button
                  type="button"
                  className="app-tab"
                  aria-current={isDataBrowserPage ? 'page' : undefined}
                  onClick={() => navigateTo(isDataBrowserPage ? activePage : firstBrowseableEntity)}
                >
                  Data browser
                </button>
              )}
              {showProgressTab && (
                <button
                  type="button"
                  className="app-tab"
                  aria-current={activePage === 'progress' ? 'page' : undefined}
                  onClick={() => navigateTo('progress')}
                >
                  Job progress
                </button>
              )}
              {activePage === 'complete' && (
                <button
                  type="button"
                  className="app-tab"
                  aria-current="page"
                  onClick={() => navigateTo('complete')}
                >
                  Results
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <ErrorBoundary onReset={() => navigateTo('projects')}>
        <main id="main" className="app-main" tabIndex={-1}>
          {renderPage()}
        </main>
      </ErrorBoundary>

      <ConfirmModal dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
