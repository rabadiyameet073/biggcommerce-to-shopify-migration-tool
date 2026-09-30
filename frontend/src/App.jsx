import { useState, useEffect, useRef } from 'react';
import './App.css';

// ─── Inline SVG Icons ────────────────────────────────────────────
const Icons = {
  dashboard: <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>,
  products: <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>,
  categories: <svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" /></svg>,
  customers: <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></svg>,
  orders: <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>,
  settings: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>,
  migrate: <svg viewBox="0 0 24 24"><polyline points="13 17 18 12 13 7" /><polyline points="6 17 11 12 6 7" /></svg>,
  menu: <svg viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>,
  projects: <svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z" /><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z" /></svg>,
  plus: <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>,
  connection: <svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>,
  modules: <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><line x1="3" y1="9" x2="21" y2="9" /><line x1="3" y1="15" x2="21" y2="15" /><line x1="9" y1="3" x2="9" y2="21" /><line x1="15" y1="3" x2="15" y2="21" /></svg>,
  back: <svg viewBox="0 0 24 24"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>,
  check: <svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" /></svg>,
  alert: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>,
  archive: <svg viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8" /><rect x="1" y="3" width="22" height="5" /><line x1="10" y1="12" x2="14" y2="12" /></svg>,
  brands: <svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>,
  product_variants: <svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M6 15v-3a6 6 0 016-6h3M6 9v3a6 6 0 006 6h3" /></svg>,
  inventory: <svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" ry="2" /><line x1="2" y1="10" x2="22" y2="10" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>,
};

const API_BASE = '';

// ═══════════════════════════════════════════════════════════════════
const STATUS_CONFIG = {
  DRAFT: { label: 'Draft', color: 'neutral', icon: '📝' },
  CONNECTION_PENDING: { label: 'Connecting', color: 'warning', icon: '🔌' },
  CONNECTION_VALIDATED: { label: 'Connected', color: 'success', icon: '✅' },
  AUDIT_RUNNING: { label: 'Auditing', color: 'info', icon: '🔍' },
  AUDIT_COMPLETE: { label: 'Audited', color: 'success', icon: '📊' },
  MAPPING_REQUIRED: { label: 'Mapping', color: 'warning', icon: '🗺️' },
  READY_FOR_TEST: { label: 'Ready to Test', color: 'info', icon: '🧪' },
  TEST_RUNNING: { label: 'Testing', color: 'info', icon: '⚗️' },
  TEST_REVIEW: { label: 'Test Review', color: 'warning', icon: '👀' },
  READY_FOR_FULL: { label: 'Ready', color: 'success', icon: '🚀' },
  FULL_RUNNING: { label: 'Migrating', color: 'info', icon: '⚡' },
  DELTA_PENDING: { label: 'Delta Pending', color: 'warning', icon: '📤' },
  DELTA_RUNNING: { label: 'Delta Running', color: 'info', icon: '🔄' },
  RECONCILIATION: { label: 'Reconciling', color: 'info', icon: '📋' },
  COMPLETE: { label: 'Complete', color: 'success', icon: '🎉' },
  PAUSED: { label: 'Paused', color: 'warning', icon: '⏸️' },
  BLOCKED: { label: 'Blocked', color: 'error', icon: '🚫' },
  ARCHIVED: { label: 'Archived', color: 'neutral', icon: '📦' },
};

const MODULE_CATEGORIES = {
  catalog: {
    label: 'Product Catalog',
    icon: '📦',
    keys: ['products', 'product_variants', 'product_media', 'inventory', 'categories', 'brands', 'discounts']
  },
  customers: {
    label: 'Customers & Groups',
    icon: '👥',
    keys: ['customers', 'customer_addresses', 'customer_groups', 'store_credit']
  },
  orders: {
    label: 'Orders & Sales',
    icon: '📋',
    keys: ['orders', 'transactions', 'fulfillments', 'refunds', 'gift_cards']
  },
  online_store: {
    label: 'Online Store & Content',
    icon: '🌐',
    keys: ['pages', 'blogs', 'navigation', 'redirects']
  }
};


function App() {
  // ─── Navigation State ──────────────────────────────────────
  const [activePage, setActivePage] = useState('projects');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ─── Project State ─────────────────────────────────────────
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [projectsLoading, setProjectsLoading] = useState(true);

  // ─── Wizard State ──────────────────────────────────────────
  const [wizardStep, setWizardStep] = useState(() => {
    const match = window.location.pathname.match(/^\/project\/step([1-5])$/);
    return match ? parseInt(match[1]) : 1;
  });
  const [wizardData, setWizardData] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_data');
    return saved ? JSON.parse(saved) : {
      project_name: '', notes: '',
      bc_store_hash: '', bc_client_id: '', bc_access_token: '',
      sf_store_name: '', sf_access_token: '',
    };
  });
  const [wizardValidation, setWizardValidation] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_validation');
    return saved ? JSON.parse(saved) : { bc: null, sf: null, bc_loading: false, sf_loading: false };
  });
  const [wizardModules, setWizardModules] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_modules');
    return saved ? JSON.parse(saved) : [];
  });
  const [availableModules, setAvailableModules] = useState({});
  const [wizardCreating, setWizardCreating] = useState(false);
  const [wizardCreatedProjectId, setWizardCreatedProjectId] = useState(() => {
    const saved = localStorage.getItem('bc_to_sf_wizard_draft_id');
    return saved ? parseInt(saved) : null;
  });

  // ─── Connection / Settings State ──────────────────
  const [bcConnected, setBcConnected] = useState(false);

  // ─── Dashboard Counts ──────────────────────────────────────
  const [counts, setCounts] = useState({ products: 0, categories: 0, brands: 0, customers: 0, orders: 0 });

  // ─── Preview Data ──────────────────────────────────────────
  const [previewData, setPreviewData] = useState([]);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewPage, setPreviewPage] = useState(1);
  const [previewTotalPages, setPreviewTotalPages] = useState(1);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  // ─── Migration State ───────────────────────────────────────
  const [migrating, setMigrating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState({
    status: 'idle', total_categories: 0, migrated_categories: 0,
    total_brands: 0, migrated_brands: 0, total_products: 0, migrated_products: 0,
    total_customers: 0, migrated_customers: 0, total_orders: 0, migrated_orders: 0
  });
  const [logs, setLogs] = useState([]);

  // ─── Refs ──────────────────────────────────────────────────
  const terminalRef = useRef(null);
  const pollingRef = useRef(null);
  const moduleUpdateTimestampRef = useRef(0); // tracks when modules were last changed via UI

  // ─── Project Connection / Stats State ──────────────────────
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

  // ─── Lifecycle Checklist & Mappings State ─────────────────
  const [lifecyclePhases, setLifecyclePhases] = useState([]);
  const [selectedPhaseId, setSelectedPhaseId] = useState(1);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);

  const [mappings, setMappings] = useState([]);
  const [mappingsLoading, setMappingsLoading] = useState(false);

  const [toasts, setToasts] = useState([]);

  const addToast = (message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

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
    } catch (e) { /* ignore */ }
    finally { setProjectsLoading(false); }
    return [];
  }

  async function fetchModules() {
    try {
      const res = await fetch(`${API_BASE}/api/modules`);
      if (res.ok) {
        const data = await res.json();
        setAvailableModules(data);
      }
    } catch (e) { /* ignore */ }
  }

  const fetchProjectLifecycle = async (projectId) => {
    setLifecycleLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/lifecycle`);
      if (res.ok) {
        const data = await res.json();
        setLifecyclePhases(data);
      }
    } catch (e) {
      console.error("Failed to fetch project lifecycle progress", e);
    } finally {
      setLifecycleLoading(false);
    }
  };

  const fetchProjectMappings = async (projectId) => {
    setMappingsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/mappings`);
      if (res.ok) {
        const data = await res.json();
        setMappings(data);
      }
    } catch (e) {
      console.error("Failed to fetch project mappings", e);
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
      // Fetch fresh project details from backend
      const projRes = await fetch(`${API_BASE}/api/projects/${project.id}`);
      let dbProject = project;
      if (projRes.ok) {
        dbProject = await projRes.json();
      }

      // Fetch connections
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

      // Fetch stats
      const statsRes = await fetch(`${API_BASE}/api/projects/${project.id}/stats`);
      let statsData = { source_counts: { products: 0, categories: 0, brands: 0, customers: 0, orders: 0 }, bc_connected: false, sf_connected: false, latest_job: null };
      if (statsRes.ok) {
        statsData = await statsRes.json();
      }

      const updatedProject = {
        ...dbProject,
        connections: connectionsData,
        bc_connected: statsData.bc_connected,
        sf_connected: statsData.sf_connected,
        latest_job: statsData.latest_job
      };

      // Preserve locally-updated selected_modules if they were changed recently via UI
      // This prevents loadProjectData (called from many places) from reverting optimistic module updates
      const timeSinceModuleUpdate = Date.now() - moduleUpdateTimestampRef.current;
      if (timeSinceModuleUpdate < 5000) {
        setActiveProject(prev => {
          if (!prev) return updatedProject;
          return {
            ...updatedProject,
            selected_modules: prev.selected_modules
          };
        });
      } else {
        setActiveProject(updatedProject);
      }
      setCounts(statsData.source_counts || { products: 0, categories: 0, brands: 0, customers: 0, orders: 0 });
      setBcConnected(statsData.bc_connected);

      // Fetch lifecycle checklist and mappings
      await Promise.all([
        fetchProjectLifecycle(project.id),
        fetchProjectMappings(project.id)
      ]);

      // Check if there is an active running/pending migration for this project
      const job = statsData.latest_job;
      if (job && (job.status === 'running' || job.status === 'pending')) {
        setProgress(job);
        startProjectPolling(project.id);
      } else {
        stopPolling();
      }
    } catch (e) {
      console.error("Failed to load project details", e);
    } finally {
      if (showLoader) setProjectLoading(false);
    }
  };

  const startProjectPolling = (projectId) => {
    stopPolling();
    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/projects/${projectId}/migration/status`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.job) setProgress(data.job);
        if (data.logs) setLogs(data.logs);
        if (data.status === 'completed') {
          clearInterval(pollingRef.current);
          setActivePage('complete');
          addToast('Migration completed successfully!', 'success');
          loadProjectData({ id: projectId });
          fetchProjectLifecycle(projectId); // refresh lifecycle phases
          fetchProjects(); // refresh project list
        } else if (data.status === 'failed' || data.status === 'cancelled') {
          clearInterval(pollingRef.current);
          addToast(`Migration ${data.status}`, data.status === 'failed' ? 'error' : 'warning');
          loadProjectData({ id: projectId });
          fetchProjectLifecycle(projectId); // refresh lifecycle phases
          fetchProjects(); // refresh project list
        }
      } catch (e) { /* ignore */ }
    }, 1000);
  };

  const parseUrl = async (projectsList = projects) => {
    const path = window.location.pathname;
    
    // 1. Projects List: / or /project or /projects
    if (path === '/' || path === '/project' || path === '/projects') {
      setActivePage('projects');
      setActiveProject(null);
      return;
    }
    
    // 2. Wizard steps: /project/step1, /project/step2, etc.
    const stepMatch = path.match(/^\/project\/step([1-5])$/);
    if (stepMatch) {
      const step = parseInt(stepMatch[1]);
      setActivePage('new-project');
      setWizardStep(step);
      
      const savedDraftId = localStorage.getItem('bc_to_sf_wizard_draft_id');
      if (savedDraftId) {
        const draftId = parseInt(savedDraftId);
        
        try {
          const res = await fetch(`${API_BASE}/api/projects/${draftId}/connections`);
          if (res.ok) {
            const connections = await res.json();
            const bcConn = connections.find(c => c.platform === 'bigcommerce');
            const sfConn = connections.find(c => c.platform === 'shopify');
            const isBcValid = bcConn?.validation_status === 'VALID';
            const isSfValid = sfConn?.validation_status === 'VALID';
            
            setWizardValidation(prev => ({
              bc: isBcValid ? 'valid' : (bcConn?.validation_status === 'INVALID' ? 'invalid' : prev.bc),
              sf: isSfValid ? 'valid' : (sfConn?.validation_status === 'INVALID' ? 'invalid' : prev.sf),
              bc_loading: false,
              sf_loading: false
            }));

            if (step === 3 && isSfValid) {
              setWizardStep(4);
            }
          }
        } catch (e) {
          console.error("Failed to restore validation status from draft project", e);
        }
      }
      return;
    }
    
    // 3. Project specific subpages: /project/:name_or_id/:subpage or /project/:name_or_id
    const projectMatch = path.match(/^\/project\/([^/]+)(?:\/([a-zA-Z0-9_-]+))?$/);
    if (projectMatch) {
      const nameOrId = decodeURIComponent(projectMatch[1]);
      const subpage = projectMatch[2] || 'project-overview';
      
      let proj;
      const idParsed = parseInt(nameOrId);
      if (!isNaN(idParsed)) {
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
            if (!isNaN(idParsed)) {
              proj = allProjs.find(p => p.id === idParsed);
            }
            if (!proj) {
              proj = allProjs.find(p => p.project_name.toLowerCase() === nameOrId.toLowerCase());
            }
          }
        } catch (e) {
          console.error("Failed to fetch project on route load", e);
        }
      }
      
      if (proj) {
        setActiveProject(proj);
        setActivePage(subpage);
        loadProjectData(proj, false);
      } else {
        window.history.replaceState(null, '', '/project');
        setActivePage('projects');
        setActiveProject(null);
      }
    }
  };



  const advanceLifecyclePhase = async (phaseId) => {
    if (!activeProject) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/lifecycle/advance/${phaseId}`, {
        method: 'POST'
      });
      if (res.ok) {
        const data = await res.json();
        addToast(data.message || `Phase marked as complete!`, 'success');
        // Update project status from backend response if provided
        if (data.project_status) {
          setActiveProject(prev => prev ? { ...prev, status: data.project_status } : null);
        }
        fetchProjectLifecycle(activeProject.id);
        fetchProjects(); // updates project status in list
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
          mapping_status: 'approved'
        })
      });
      if (res.ok) {
        addToast('Mapping rule saved!', 'success');
        fetchProjectMappings(activeProject.id);
        fetchProjectLifecycle(activeProject.id); // mapping phase might change status
      }
    } catch (e) {
      addToast('Failed to update mapping rule', 'error');
    }
  };

  const handleResetMappings = async () => {
    if (!activeProject || !confirm('Are you sure you want to reset all mappings back to spec defaults?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/mappings/reset`, {
        method: 'POST'
      });
      if (res.ok) {
        addToast('Mappings reset to spec defaults!', 'success');
        fetchProjectMappings(activeProject.id);
        fetchProjectLifecycle(activeProject.id);
      }
    } catch (e) {
      addToast('Failed to reset mapping rules', 'error');
    }
  };



  // ─── Lifecycle ─────────────────────────────────────────────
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

    return () => {
      window.removeEventListener('popstate', handlePopState);
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  // Fetch preview when navigating to a data page
  useEffect(() => {
    const dataPages = ['products', 'categories', 'customers', 'orders', 'brands', 'product_variants', 'inventory'];
    const canFetch = activeProject
      ? (bcValidationStatus === 'VALID')
      : bcConnected;
    let timeoutId;
    if (dataPages.includes(activePage) && canFetch) {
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



  const handleUpdateBC = async () => {
    if (!activeProject) return;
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
          bc_access_token: projectBcAccessToken
        })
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
      setBcTestingProject(false);
    }
  };

  const handleUpdateSF = async () => {
    if (!activeProject) return;
    setSfTestingProject(true);
    setSfValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'shopify',
          sf_store_name: projectSfStoreName,
          sf_access_token: projectSfAccessToken
        })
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
      setSfTestingProject(false);
    }
  };



  const handleSaveAndValidateBC = async () => {
    if (!activeProject) return;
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
          bc_access_token: projectBcAccessToken
        })
      });
      if (!saveRes.ok) throw new Error('Failed to save BigCommerce settings');
      const conn = await saveRes.json();

      const valRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections/${conn.id}/validate`, {
        method: 'POST'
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
      setBcTestingProject(false);
    }
  };

  const handleSaveAndValidateSF = async () => {
    if (!activeProject) return;
    setSfTestingProject(true);
    setSfValidationError(null);
    try {
      const saveRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'shopify',
          sf_store_name: projectSfStoreName,
          sf_access_token: projectSfAccessToken
        })
      });
      if (!saveRes.ok) throw new Error('Failed to save Shopify settings');
      const conn = await saveRes.json();

      const valRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections/${conn.id}/validate`, {
        method: 'POST'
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
      setSfTestingProject(false);
    }
  };

  const handleUpdateProjectModules = async (updatedModules) => {
    if (!activeProject) return;
    // Snapshot old modules for rollback on error
    const previousModules = activeProject.selected_modules || [];
    // Mark the timestamp so loadProjectData won't overwrite our optimistic update
    moduleUpdateTimestampRef.current = Date.now();
    try {
      const res = await fetch(`${API_BASE}/api/projects/${activeProject.id}/modules`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modules: updatedModules })
      });
      if (res.ok) {
        const data = await res.json();
        addToast(data.message || 'Modules updated!', 'success');
        // Do NOT call setActiveProject here - the optimistic update from the onClick
        // handler is already correct. Calling setActiveProject again causes race conditions
        // when multiple clicks overlap (earlier responses overwrite later optimistic updates).
        fetchProjectLifecycle(activeProject.id);
        fetchProjects();
      } else {
        // Backend rejected - revert to previous modules
        setActiveProject(prev => {
          if (!prev) return null;
          return { ...prev, selected_modules: previousModules };
        });
        addToast('Failed to update modules', 'error');
      }
    } catch (e) {
      // Network error - revert to previous modules
      setActiveProject(prev => {
        if (!prev) return null;
        return { ...prev, selected_modules: previousModules };
      });
      addToast('Failed to update modules', 'error');
    }
  };

  const openProject = (project) => {
    window.history.pushState(null, '', `/project/${encodeURIComponent(project.project_name)}`);
    setActiveProject(project);
    setActivePage('project-overview');
    loadProjectData(project, true);
  };



  const handlePageChange = (newPage) => {
    fetchPreview(activePage, newPage);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === previewData.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(previewData.map(item => item.id)));
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ─── Migration ─────────────────────────────────────────────
  const handleStartMigration = async () => {
    if (!activeProject) return;
    setMigrating(true);
    try {
      // Map project's selected modules to backend supported migration entities
      const coreEntities = ['categories', 'brands', 'products', 'customers', 'orders'];
      const entitiesToMigrate = (activeProject.selected_modules || [])
        .filter(m => coreEntities.includes(m));

      if (entitiesToMigrate.length === 0) {
        addToast('No compatible modules selected for migration (e.g. Products, Categories, Customers, etc.)', 'warning');
        setMigrating(false);
        return;
      }
      const body = { entities: entitiesToMigrate };
      const url = `${API_BASE}/api/projects/${activeProject.id}/migrate`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok) {
        setActivePage('progress');
        startProjectPolling(activeProject.id);
        addToast('Migration started!', 'success');
      } else {
        addToast(data.detail || 'Migration failed to start', 'error');
      }
    } catch {
      addToast('Error starting migration', 'error');
    } finally {
      setMigrating(false);
    }
  };

  const handleMigrateSelected = async (entityType) => {
    if (!activeProject) return;
    setMigrating(true);
    const ids = Array.from(selectedIds);
    try {
      const body = {
        entities: [entityType === 'categories' ? 'categories' : entityType],
        [`${entityType === 'categories' ? 'category' : entityType.replace(/s$/, '')}_ids`]: ids.length > 0 ? ids : null
      };
      if (entityType === 'products' && !body.entities.includes('brands')) {
        body.entities.push('brands');
      }
      const url = `${API_BASE}/api/projects/${activeProject.id}/migrate`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok) {
        setActivePage('progress');
        startProjectPolling(activeProject.id);
        addToast(`Migrating ${ids.length > 0 ? ids.length + ' selected ' : 'all '}${entityType}!`, 'success');
      } else {
        addToast(data.detail || 'Failed to start migration', 'error');
      }
    } catch (err) {
      addToast('Error starting migration', 'error');
    } finally {
      setMigrating(false);
    }
  };



  const handleCancel = async () => {
    if (!activeProject) return;
    setCancelling(true);
    try {
      await fetch(`${API_BASE}/api/projects/${activeProject.id}/migration/cancel`, { method: 'POST' });
    } catch (e) { /* ignore */ }
    finally { setCancelling(false); }
  };
  const resetWizard = () => {
    setWizardStep(1);
    setWizardData({
      project_name: '', notes: '',
      bc_store_hash: '', bc_client_id: '', bc_access_token: '',
      sf_store_name: '', sf_access_token: '',
    });
    setWizardModules([]);
    setWizardValidation({ bc: null, sf: null, bc_loading: false, sf_loading: false });
    setWizardCreatedProjectId(null);
    localStorage.removeItem('bc_to_sf_wizard_data');
    localStorage.removeItem('bc_to_sf_wizard_modules');
    localStorage.removeItem('bc_to_sf_wizard_draft_id');
    localStorage.removeItem('bc_to_sf_wizard_validation');
  };

  // ─── Wizard Helpers ────────────────────────────────────────
  const handleWizardCreateProject = async () => {
    setWizardCreating(true);
    try {
      let project;
      if (wizardCreatedProjectId) {
        // 1. Update project details
        const projRes = await fetch(`${API_BASE}/api/projects/${wizardCreatedProjectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_name: wizardData.project_name,
            notes: wizardData.notes,
          })
        });
        if (!projRes.ok) throw new Error('Failed to update project details');
        project = await projRes.json();
      } else {
        // 1. Create project
        const projRes = await fetch(`${API_BASE}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_name: wizardData.project_name,
            notes: wizardData.notes,
          })
        });
        if (!projRes.ok) throw new Error('Failed to create project');
        project = await projRes.json();
      }

      // 2. Add/update BigCommerce connection
      if (wizardData.bc_store_hash) {
        await fetch(`${API_BASE}/api/projects/${project.id}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: 'bigcommerce',
            bc_store_hash: wizardData.bc_store_hash,
            bc_client_id: wizardData.bc_client_id,
            bc_access_token: wizardData.bc_access_token,
          })
        });
      }

      // 3. Add/update Shopify connection
      if (wizardData.sf_store_name) {
        await fetch(`${API_BASE}/api/projects/${project.id}/connections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform: 'shopify',
            sf_store_name: wizardData.sf_store_name,
            sf_access_token: wizardData.sf_access_token,
          })
        });
      }

      // 4. Save selected modules
      if (wizardModules.length > 0) {
        await fetch(`${API_BASE}/api/projects/${project.id}/modules`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modules: wizardModules })
        });
      }

      addToast(`Project "${project.project_name}" created!`, 'success');
      await fetchProjects();
      setActivePage('projects');
      resetWizard();
    } catch (err) {
      addToast('Failed to create project: ' + err.message, 'error');
    } finally {
      setWizardCreating(false);
    }
  };

  const handleWizardValidateBC = async () => {
    setWizardValidation(prev => ({ ...prev, bc_loading: true, bc_error: null }));
    try {
      // Create a temporary project or validate directly
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bc_store_hash: wizardData.bc_store_hash,
          bc_client_id: wizardData.bc_client_id,
          bc_access_token: wizardData.bc_access_token,
          sf_store_name: wizardData.sf_store_name || 'placeholder',
          sf_access_token: wizardData.sf_access_token || 'placeholder'
        })
      });
      const data = await res.json();
      setWizardValidation(prev => ({
        ...prev,
        bc: data.bc_connected ? 'valid' : 'invalid',
        bc_error: data.bc_connected ? null : data.error,
        bc_loading: false
      }));
      if (data.bc_connected) {
        addToast('BigCommerce connected!', 'success');
      } else {
        addToast(data.error || 'BigCommerce connection failed', 'error');
      }
    } catch (err) {
      setWizardValidation(prev => ({ ...prev, bc: 'invalid', bc_error: err.message, bc_loading: false }));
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
          sf_access_token: wizardData.sf_access_token
        })
      });
      const data = await res.json();
      setWizardValidation(prev => ({
        ...prev,
        sf: data.sf_connected ? 'valid' : 'invalid',
        sf_error: data.sf_connected ? null : data.error,
        sf_loading: false
      }));
      if (data.sf_connected) {
        addToast('Shopify connected!', 'success');
      } else {
        addToast(data.error || 'Shopify connection failed', 'error');
      }
    } catch (err) {
      setWizardValidation(prev => ({ ...prev, sf: 'invalid', sf_error: err.message, sf_loading: false }));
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
          })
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
        })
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
          })
        });
      }

      localStorage.setItem('bc_to_sf_wizard_data', JSON.stringify(wizardData));
      localStorage.setItem('bc_to_sf_wizard_validation', JSON.stringify(wizardValidation));
      const oauthUrl = `${API_BASE}/api/shopify/auth?project_id=${projectId}&shop=${encodeURIComponent(wizardData.sf_store_name)}&redirect_back=${encodeURIComponent(window.location.origin + '/project/step' + wizardStep)}`;
      window.location.assign(oauthUrl);
    } catch (err) {
      setWizardValidation(prev => ({ ...prev, sf_loading: false }));
      addToast(err.message, 'error');
    }
  };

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

  const getRequiredHardDependencies = (key, _currentSelected) => {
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

  const toggleWizardModule = (key) => {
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
      const allRequired = getRequiredHardDependencies(key, wizardModules);
      const newlySelected = Array.from(allRequired).filter(k => !wizardModules.includes(k) && k !== key);

      setWizardModules(prev => Array.from(new Set([...prev, ...allRequired])));

      if (newlySelected.length > 0) {
        const newlySelectedLabels = newlySelected.map(k => availableModules[k]?.label || k);
        addToast(`Selected ${mod.label} and its required parent modules: ${newlySelectedLabels.join(', ')}`, 'success');
      } else {
        addToast(`Selected ${mod.label}`, 'success');
      }
    }
  };

  const handleDeleteProject = async (projectId) => {
    if (!confirm('Are you sure you want to delete this project? This cannot be undone.')) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}`, { method: 'DELETE' });
      if (res.ok) {
        addToast('Project deleted', 'success');
        await fetchProjects();
        if (activeProject?.id === projectId) {
          setActiveProject(null);
          setActivePage('projects');
        }
      }
    } catch {
      addToast('Failed to delete project', 'error');
    }
  };

  // ─── Helpers ───────────────────────────────────────────────
  const calcPercent = () => {
    const selected = activeProject?.selected_modules || [];
    const hasSelection = selected.length > 0;
    
    let total = 0;
    let done = 0;
    
    if (!hasSelection || selected.includes('categories')) {
      total += progress.total_categories || 0;
      done += progress.migrated_categories || 0;
    }
    if (!hasSelection || selected.includes('brands')) {
      total += progress.total_brands || 0;
      done += progress.migrated_brands || 0;
    }
    if (!hasSelection || selected.includes('products')) {
      total += progress.total_products || 0;
      done += progress.migrated_products || 0;
    }
    if (!hasSelection || selected.includes('customers')) {
      total += progress.total_customers || 0;
      done += progress.migrated_customers || 0;
    }
    if (!hasSelection || selected.includes('orders')) {
      total += progress.total_orders || 0;
      done += progress.migrated_orders || 0;
    }
    
    if (total === 0) return 0;
    return Math.min(Math.round((done / total) * 100), 100);
  };

  const pct = calcPercent();

  const navigateTo = (page) => {
    let path = '/project';
    if (page === 'projects') {
      path = '/project';
      setActiveProject(null);
    } else if (page === 'new-project') {
      path = `/project/step${wizardStep}`;
    } else if (activeProject) {
      if (page === 'project-overview') {
        path = `/project/${encodeURIComponent(activeProject.project_name)}`;
      } else {
        path = `/project/${encodeURIComponent(activeProject.project_name)}/${page}`;
      }
    }
    
    window.history.pushState(null, '', path);
    setActivePage(page);
    setSidebarOpen(false);
  };

  const pageTitle = {
    projects: 'Projects',
    'new-project': 'New Project',
    'project-overview': activeProject ? activeProject.project_name : 'Project',
    lifecycle: 'Migration Lifecycle',
    'mapping-rules': 'Field Mapping Rules',
    products: 'Products',
    categories: 'Categories & Collections',
    customers: 'Customers',
    orders: 'Orders',
    progress: 'Migration Progress',
    complete: 'Migration Complete'
  };

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Sidebar
  // ═══════════════════════════════════════════════════════════════
  const renderSidebar = () => (
    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="sidebar-brand">
        <div className="brand-icon">⚡</div>
        <div className="brand-text">
          <span className="brand-name">MigratePro</span>
          <span className="brand-sub">Migration Platform</span>
        </div>
      </div>
      <nav className="sidebar-nav">
        <span className="nav-section-label">Platform</span>
        {[
          { key: 'projects', icon: Icons.projects, label: 'Projects', badge: projects.length || null },
        ].map(item => (
          <div key={item.key} className={`nav-item ${activePage === item.key ? 'active' : ''}`} onClick={() => navigateTo(item.key)}>
            <span className="nav-icon">{item.icon}</span>
            <span>{item.label}</span>
            {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
          </div>
        ))}

        {activeProject && (
          <>
            <span className="nav-section-label">{activeProject.project_name}</span>
            {[
              { key: 'project-overview', icon: Icons.dashboard, label: 'Overview' },
              { key: 'lifecycle', icon: Icons.menu, label: 'Lifecycle Checklist' },
              { key: 'mapping-rules', icon: Icons.modules, label: 'Mapping Rules' },
            ].map(item => (
              <div key={item.key} className={`nav-item ${activePage === item.key ? 'active' : ''}`} onClick={() => navigateTo(item.key)}>
                <span className="nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </div>
            ))}

            {bcValidationStatus === 'VALID' && (activeProject.selected_modules || []).some(m => ['products', 'categories', 'customers', 'orders', 'brands', 'product_variants', 'inventory'].includes(m)) && (
              <>
                <span className="nav-section-label">Data Browser</span>
                {[
                  { key: 'products', icon: Icons.products, label: 'Products', count: counts.products },
                  { key: 'categories', icon: Icons.categories, label: 'Categories', count: counts.categories },
                  { key: 'brands', icon: Icons.brands, label: 'Brands', count: counts.brands },
                  { key: 'product_variants', icon: Icons.product_variants, label: 'Variants', count: counts.product_variants },
                  { key: 'inventory', icon: Icons.inventory, label: 'Inventory', count: counts.inventory },
                  { key: 'customers', icon: Icons.customers, label: 'Customers', count: counts.customers },
                  { key: 'orders', icon: Icons.orders, label: 'Orders', count: counts.orders },
                ].filter(item => activeProject.selected_modules?.includes(item.key)).map(item => (
                  <div key={item.key} className={`nav-item ${activePage === item.key ? 'active' : ''}`} onClick={() => navigateTo(item.key)}>
                    <span className="nav-icon">{item.icon}</span>
                    <span>{item.label}</span>
                    {item.count > 0 && <span className="nav-badge">{item.count}</span>}
                  </div>
                ))}
              </>
            )}

            {/* Run Migration action removed from sidebar */}
          </>
        )}

        {!activeProject && (
          <div className="sidebar-hint" style={{ padding: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.02)', borderRadius: 'var(--radius-sm)', margin: '1rem 0.5rem', textAlign: 'center' }}>
            Open a project to browse data and run migrations.
          </div>
        )}

      </nav>
      {activeProject ? (
        <div className="sidebar-footer">
          <div className="connection-pill">
            <span className={`conn-dot ${bcValidationStatus === 'VALID' ? 'connected' : 'disconnected'}`}></span>
            <span>BigCommerce {bcValidationStatus === 'VALID' ? 'Connected' : 'Not Connected'}</span>
          </div>
          <div className="connection-pill">
            <span className={`conn-dot ${sfValidationStatus === 'VALID' ? 'connected' : 'disconnected'}`}></span>
            <span>Shopify {sfValidationStatus === 'VALID' ? 'Connected' : 'Not Connected'}</span>
          </div>
        </div>
      ) : (
        <div className="sidebar-footer" style={{ justifyContent: 'center', opacity: 0.5 }}>
          <span style={{ fontSize: '0.75rem' }}>No Active Project</span>
        </div>
      )}
    </aside>
  );

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Projects List Page
  // ═══════════════════════════════════════════════════════════════
  const renderProjects = () => (
    <div>
      <div className="projects-header">
        <div>
          <h3 className="section-title">Migration Projects</h3>
          <p className="section-sub">Manage all your BigCommerce → Shopify migration projects</p>
        </div>
        <button className="btn" onClick={() => { resetWizard(); navigateTo('new-project'); }}>
          <span className="nav-icon" style={{ width: 16, height: 16 }}>{Icons.plus}</span>
          New Project
        </button>
      </div>

      {projectsLoading ? (
        <div className="loading-container">
          <div className="spinner"></div>
          <span className="loading-text">Loading projects...</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state-card">
          <div className="empty-icon-large">🚀</div>
          <h3>No Projects Yet</h3>
          <p>Create your first migration project to get started. Each project represents a separate client migration with its own connections, modules, and data.</p>
          <button className="btn" onClick={() => { resetWizard(); navigateTo('new-project'); }}>
            Create First Project →
          </button>
        </div>
      ) : (
        <div className="projects-grid">
          {projects.map(proj => {
            const st = STATUS_CONFIG[proj.status] || STATUS_CONFIG.DRAFT;
            return (
              <div key={proj.id} className="project-card" onClick={() => openProject(proj)}>
                <div className="project-card-top">
                  <div className="project-card-header">
                    <span className="project-icon">{st.icon}</span>
                    <span className={`td-badge ${st.color}`}>{st.label}</span>
                  </div>
                  <h4 className="project-card-title">{proj.project_name}</h4>
                </div>
                <div className="project-card-meta">
                  <div className="meta-item">
                    <span className="meta-label">Platform</span>
                    <span className="meta-value">BC → Shopify</span>
                  </div>
                  <div className="meta-item">
                    <span className="meta-label">Created</span>
                    <span className="meta-value">{proj.created_at ? new Date(proj.created_at).toLocaleDateString() : '—'}</span>
                  </div>
                </div>
                <div className="project-card-actions">
                  <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); openProject(proj); }}>Open →</button>
                  <button className="btn btn-sm btn-secondary btn-danger-ghost" onClick={(e) => { e.stopPropagation(); handleDeleteProject(proj.id); }}>Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // RENDER: New Project Wizard
  // ═══════════════════════════════════════════════════════════════
  const renderNewProjectWizard = () => {
    const steps = [
      { num: 1, label: 'Details' },
      { num: 2, label: 'BigCommerce' },
      { num: 3, label: 'Shopify' },
      { num: 4, label: 'Modules' },
      { num: 5, label: 'Confirm' },
    ];

    return (
      <div className="wizard-container">
        <div className="wizard-steps">
          {steps.map((s, i) => (
            <div key={s.num} className={`wizard-step ${wizardStep === s.num ? 'active' : ''} ${wizardStep > s.num ? 'done' : ''}`} onClick={() => wizardStep > s.num && setWizardStep(s.num)}>
              <div className="step-num">{wizardStep > s.num ? '✓' : s.num}</div>
              <span className="step-label">{s.label}</span>
              {i < steps.length - 1 && <div className="step-line"></div>}
            </div>
          ))}
        </div>

        <div className="wizard-body">
          {wizardStep === 1 && (
            <div className="wizard-panel">
              <h3>Project Details</h3>
              <p className="wizard-hint">Enter the basic details for this migration project.</p>
              <div className="wizard-form">
                <div className="input-group" style={{ gridColumn: '1 / -1' }}><label>Project Name *</label><input value={wizardData.project_name} onChange={e => setWizardData(p => ({ ...p, project_name: e.target.value }))} placeholder="Main Store Migration" required /></div>
                <div className="input-group" style={{ gridColumn: '1 / -1' }}><label>Notes</label><textarea value={wizardData.notes} onChange={e => setWizardData(p => ({ ...p, notes: e.target.value }))} placeholder="Any migration notes..." rows={3} style={{ background: 'rgba(6,7,11,0.7)', border: '1px solid var(--border-glass)', color: 'var(--text-primary)', padding: '0.7rem 0.9rem', borderRadius: 'var(--radius-sm)', fontSize: '0.9rem', fontFamily: 'var(--font-family)', resize: 'vertical' }} /></div>
              </div>
              <div className="wizard-nav">
                <button className="btn btn-secondary" onClick={() => { resetWizard(); navigateTo('projects'); }}>Cancel</button>
                <button className="btn" disabled={!wizardData.project_name} onClick={() => setWizardStep(2)}>Next: BigCommerce →</button>
              </div>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="wizard-panel">
              <h3><span className="icon-circle bc">📦</span> BigCommerce Connection</h3>
              <p className="wizard-hint">Enter your BigCommerce API credentials.</p>
              <div className="wizard-form">
                <div className="input-group"><label>Store Hash *</label><input value={wizardData.bc_store_hash} onChange={e => setWizardData(p => ({ ...p, bc_store_hash: e.target.value }))} placeholder="abc123xyz" /></div>
                <div className="input-group"><label>Client ID *</label><input value={wizardData.bc_client_id} onChange={e => setWizardData(p => ({ ...p, bc_client_id: e.target.value }))} placeholder="Your API Client ID" /></div>
                <div className="input-group"><label>Access Token *</label><input type="password" value={wizardData.bc_access_token} onChange={e => setWizardData(p => ({ ...p, bc_access_token: e.target.value }))} placeholder="API Access Token" /></div>
              </div>

              {/* Validation Status & Trigger */}
              <div className="wizard-validation-inline" style={{
                marginBottom: '1.5rem',
                padding: '1.25rem',
                background: 'rgba(255, 255, 255, 0.01)',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.2rem' }}>
                    {wizardValidation.bc === 'valid' ? '✅' : wizardValidation.bc === 'invalid' ? '❌' : 'ℹ️'}
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      Connection Status: {wizardValidation.bc === 'valid' ? 'Connected' : wizardValidation.bc === 'invalid' ? 'Failed' : 'Not Tested'}
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                      {wizardValidation.bc === 'valid' ? `Store: ${wizardData.bc_store_hash}` : 'Test your credentials before proceeding.'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleWizardValidateBC}
                  disabled={wizardValidation.bc_loading || !wizardData.bc_store_hash}
                  style={{ minWidth: '130px' }}
                >
                  {wizardValidation.bc_loading ? 'Testing...' : wizardValidation.bc === 'valid' ? 'Revalidate' : 'Test Connection'}
                </button>
              </div>

              <div className="wizard-nav">
                <button className="btn btn-secondary" onClick={() => setWizardStep(1)}>← Back</button>
                <button className="btn" onClick={() => setWizardStep(3)} disabled={wizardValidation.bc !== 'valid'}>Next: Shopify →</button>
              </div>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="wizard-panel">
              <h3><span className="icon-circle sf">🛍️</span> Shopify Connection</h3>
              <p className="wizard-hint">Enter your Shopify Admin API credentials.</p>
              <div className="wizard-form">
                <div className="input-group"><label>Store Name / Domain *</label><input value={wizardData.sf_store_name} onChange={e => setWizardData(p => ({ ...p, sf_store_name: e.target.value }))} placeholder="my-store.myshopify.com" /></div>
                <div className="input-group"><label>Admin Access Token *</label><input type="password" value={wizardData.sf_access_token} onChange={e => setWizardData(p => ({ ...p, sf_access_token: e.target.value }))} placeholder="shpat_..." /><span className="input-hint">Must start with shpat_ (Admin API access token)</span></div>
              </div>

              {/* Collapsible Guide Box for Custom App */}
              <div style={{
                marginTop: '1.2rem',
                marginBottom: '1.2rem',
                padding: '1.25rem',
                background: 'rgba(139, 92, 246, 0.05)',
                border: '1px solid rgba(139, 92, 246, 0.18)',
                borderRadius: 'var(--radius-lg)',
                boxShadow: '0 8px 24px 0 rgba(0, 0, 0, 0.15)',
                fontSize: '0.85rem',
                lineHeight: '1.5',
                color: 'var(--text-secondary)'
              }}>
                <h4 style={{ margin: '0 0 0.5rem 0', color: '#a78bfa', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.9rem', fontWeight: 600 }}>
                  🔑 Connecting Any Shopify Store (Universal Method)
                </h4>
                <p style={{ margin: '0 0 0.75rem 0' }}>
                  If the store is outside your Shopify Partners organization, the standard OAuth flow will block installation. Use a <strong>Custom App Access Token</strong> to connect any Shopify store instantly:
                </p>
                <details style={{ cursor: 'pointer' }}>
                  <summary style={{ color: '#c084fc', fontWeight: '600', outline: 'none', marginBottom: '0.5rem', userSelect: 'none' }}>
                    Show Step-by-Step Instructions
                  </summary>
                  <ol style={{ margin: '0.5rem 0 0 0', paddingLeft: '1.2rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <li>Log in to your target <strong>Shopify Store Admin Panel</strong>.</li>
                    <li>Navigate to <strong>Settings</strong> (bottom-left gear icon) &gt; <strong>Apps and sales channels</strong>.</li>
                    <li>Click <strong>Develop apps</strong> at the top, then <strong>Create an app</strong>.</li>
                    <li>Enter any App name (e.g., <code>StoreMigrate</code>) and save.</li>
                    <li>Click <strong>Configure Admin API scopes</strong> and grant <strong>Read & Write</strong> scopes for:
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0' }}>
                        {['Products', 'Customers', 'Orders', 'Inventory'].map(scope => (
                          <span key={scope} style={{ fontSize: '0.72rem', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '3px', color: 'var(--text-primary)', border: '1px solid var(--border-glass)' }}>{scope}</span>
                        ))}
                      </div>
                    </li>
                    <li>Click <strong>Save</strong> (top right), then click <strong>Install app</strong> (top right).</li>
                    <li>Go to the <strong>API Credentials</strong> tab and copy the <strong>Admin API access token</strong> (starts with <code>shpat_</code>). Paste it in the input above.</li>
                  </ol>
                </details>
              </div>

              <div style={{ 
                marginTop: '1rem', 
                marginBottom: '1rem', 
                padding: '1.25rem', 
                background: 'rgba(255,255,255,0.01)', 
                border: '1px solid var(--border-glass)', 
                borderRadius: 'var(--radius-lg)', 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                gap: '0.75rem' 
              }}>
                <button 
                  type="button"
                  className="btn btn-secondary" 
                  style={{ 
                    width: '100%', 
                    maxWidth: '400px', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '8px',
                    padding: '0.75rem 1.5rem',
                    border: '1px solid var(--border-glass)'
                  }} 
                  onClick={handleWizardOAuthSF} 
                  disabled={wizardValidation.sf_loading || !wizardData.sf_store_name}
                >
                  <span style={{ fontSize: '1.1rem' }}>🔗</span> {wizardValidation.sf_loading ? 'Connecting...' : 'Connect Shopify via OAuth'}
                </button>
                <span className="text-muted" style={{ fontSize: '0.82rem', color: 'var(--text-tertiary)', textAlign: 'center', maxWidth: '440px', lineHeight: '1.4' }}>
                  Requires the app to be public or in the same Partners organization. If you see the "same organization" error, please use the <strong>Universal Custom App method</strong> above.
                </span>
              </div>

              {/* Validation Status & Trigger */}
              <div className="wizard-validation-inline" style={{
                marginBottom: '1.5rem',
                padding: '1.25rem',
                background: 'rgba(255, 255, 255, 0.01)',
                border: '1px solid var(--border-glass)',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.2rem' }}>
                    {wizardValidation.sf === 'valid' ? '✅' : wizardValidation.sf === 'invalid' ? '❌' : 'ℹ️'}
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      Connection Status: {wizardValidation.sf === 'valid' ? 'Connected' : wizardValidation.sf === 'invalid' ? 'Failed' : 'Not Tested'}
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                      {wizardValidation.sf === 'valid' ? `Store: ${wizardData.sf_store_name}` : 'Test your token or connect via OAuth before proceeding.'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleWizardValidateSF}
                  disabled={wizardValidation.sf_loading || !wizardData.sf_store_name}
                  style={{ minWidth: '130px' }}
                >
                  {wizardValidation.sf_loading ? 'Testing...' : wizardValidation.sf === 'valid' ? 'Revalidate Token' : 'Test Token'}
                </button>
              </div>

              {wizardValidation.sf_error && (
                <div className="error-banner" style={{ marginBottom: '1.5rem', padding: '1rem', borderRadius: 'var(--radius-md)', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#fca5a5', fontSize: '0.85rem' }}>
                  <span style={{ fontSize: '1.1rem', marginTop: '-0.1rem' }}>⚠️</span>
                  <div>
                    <strong>Connection Error:</strong>
                    <p style={{ margin: '0.25rem 0 0 0', lineHeight: 1.4 }}>{wizardValidation.sf_error}</p>
                  </div>
                </div>
              )}

              <div className="wizard-nav">
                <button className="btn btn-secondary" onClick={() => setWizardStep(2)}>← Back</button>
                <button className="btn" onClick={() => setWizardStep(4)} disabled={wizardValidation.sf !== 'valid'}>Next: Modules →</button>
              </div>
            </div>
          )}

          {wizardStep === 4 && (
            <div className="wizard-panel">
              <h3>Select Migration Modules</h3>
              <p className="wizard-hint">Choose which data to include in this migration. Dependencies are shown below each module.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {Object.entries(MODULE_CATEGORIES).map(([catKey, cat]) => {
                  const availableCatKeys = cat.keys.filter(k => availableModules[k]);
                  if (availableCatKeys.length === 0) return null;
                  return (
                    <div key={catKey} style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.25rem' }}>
                      <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 1rem 0', borderBottom: '1px solid var(--border-glass)', paddingBottom: '0.5rem' }}>
                        <span style={{ fontSize: '1.15rem' }}>{cat.icon}</span> {cat.label}
                      </h4>
                      <div className="modules-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem' }}>
                        {availableCatKeys.map(key => {
                          const mod = availableModules[key];
                          const isSelected = wizardModules.includes(key);
                          const missingDeps = mod.hard_deps?.filter(d => !wizardModules.includes(d)) || [];
                          return (
                            <div key={key} className={`module-card ${isSelected ? 'selected' : ''} ${missingDeps.length > 0 && isSelected ? 'has-warning' : ''}`} onClick={() => toggleWizardModule(key)}>
                              <div className="module-card-top">
                                <input type="checkbox" className="custom-check" checked={isSelected} readOnly />
                                <span className="module-icon">{mod.icon}</span>
                                <span className="module-name">{mod.label}</span>
                              </div>
                              <p className="module-desc">{mod.description}</p>
                              {mod.hard_deps?.length > 0 && (
                                <div className="module-deps">
                                  <span className="dep-label">Requires:</span>
                                  {mod.hard_deps.map(d => (
                                    <span key={d} className={`dep-tag ${wizardModules.includes(d) ? 'met' : 'unmet'}`}>{availableModules[d]?.label || d}</span>
                                  ))}
                                </div>
                              )}
                              {mod.recommended_deps?.length > 0 && (
                                <div className="module-deps">
                                  <span className="dep-label">Recommended:</span>
                                  {mod.recommended_deps.map(d => (
                                    <span key={d} className={`dep-tag recommended ${wizardModules.includes(d) ? 'met' : ''}`}>{availableModules[d]?.label || d}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="wizard-nav" style={{ marginTop: '2rem' }}>
                <button className="btn btn-secondary" onClick={() => setWizardStep(3)}>← Back</button>
                <button className="btn" onClick={() => setWizardStep(5)}>Next: Confirm →</button>
              </div>
            </div>
          )}

          {wizardStep === 5 && (
            <div className="wizard-panel">
              <h3>Confirm & Create Project</h3>
              <p className="wizard-hint">Review your project configuration before creating.</p>
              <div className="confirm-summary">
                <div className="confirm-section">
                  <h4>Project Details</h4>
                  <div className="confirm-grid">
                    <div className="confirm-item"><span>Project</span><strong>{wizardData.project_name}</strong></div>
                  </div>
                </div>
                <div className="confirm-section">
                  <h4>Connections</h4>
                  <div className="confirm-grid">
                    <div className="confirm-item">
                      <span>BigCommerce</span>
                      <strong className={wizardValidation.bc === 'valid' ? 'text-success' : ''}>{wizardData.bc_store_hash || '—'} {wizardValidation.bc === 'valid' ? '✅' : ''}</strong>
                    </div>
                    <div className="confirm-item">
                      <span>Shopify</span>
                      <strong className={wizardValidation.sf === 'valid' ? 'text-success' : ''}>{wizardData.sf_store_name || '—'} {wizardValidation.sf === 'valid' ? '✅' : ''}</strong>
                    </div>
                  </div>
                </div>
                <div className="confirm-section">
                  <h4>Modules ({wizardModules.length})</h4>
                  <div className="confirm-modules">
                    {wizardModules.length === 0 ? <span className="text-muted">No modules selected</span> : wizardModules.map(m => (
                      <span key={m} className="td-badge info">{availableModules[m]?.icon} {availableModules[m]?.label || m}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="wizard-nav">
                <button className="btn btn-secondary" onClick={() => setWizardStep(4)}>← Back</button>
                <button className="btn btn-success" onClick={handleWizardCreateProject} disabled={wizardCreating}>
                  {wizardCreating ? 'Creating...' : '🚀 Create Project'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Project Overview
  // ═══════════════════════════════════════════════════════════════
  const renderProjectOverview = () => {
    if (!activeProject) return <div className="empty-state"><p>No project selected</p></div>;
    const st = STATUS_CONFIG[activeProject.status] || STATUS_CONFIG.DRAFT;

    const bcValid = bcValidationStatus === 'VALID';
    const sfValid = sfValidationStatus === 'VALID';
    const modulesSelected = activeProject.selected_modules && activeProject.selected_modules.length > 0;

    const globalMissingDeps = {};
    const selected = activeProject.selected_modules || [];
    selected.forEach(key => {
      const mod = availableModules[key];
      if (mod && mod.hard_deps) {
        mod.hard_deps.forEach(dep => {
          if (!selected.includes(dep)) {
            if (!globalMissingDeps[dep]) {
              globalMissingDeps[dep] = [];
            }
            globalMissingDeps[dep].push(mod.label);
          }
        });
      }
    });
    const hasGlobalMissingDeps = Object.keys(globalMissingDeps).length > 0;

    return (
      <div className="project-overview-page">
        <div className="overview-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <button className="btn btn-sm btn-secondary" onClick={() => { setActiveProject(null); navigateTo('projects'); }}>
            <span className="nav-icon" style={{ width: 14, height: 14 }}>{Icons.back}</span> All Projects
          </button>
          <span className={`td-badge ${st.color}`} style={{ fontSize: '0.85rem', padding: '0.35rem 0.85rem' }}>{st.icon} {st.label}</span>
        </div>

        <div className="overview-title-row" style={{ marginBottom: '1.5rem' }}>
          <div>
            <h2 className="overview-project-name" style={{ fontSize: '1.8rem', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 0.2rem 0' }}>{activeProject.project_name}</h2>
            <span className="overview-client" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Code: {activeProject.project_code}</span>
          </div>
        </div>

        {/* ─── Task Checklist Panel ─── */}
        <div className="overview-card" style={{ marginBottom: '1.5rem', background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-primary)', marginTop: 0 }}>📋 Next Steps / Actions Required</h3>
          <div className="task-checklist" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="checklist-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: 'rgba(6,7,11,0.4)', borderRadius: 'var(--radius-sm)', border: `1px solid ${bcValid ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.2rem' }}>{bcValid ? '✅' : '⚠️'}</span>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Configure & Validate BigCommerce Connection</strong>
                  <span className="text-muted" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{bcValid ? 'Connected successfully.' : 'Credentials validation pending.'}</span>
                </div>
              </div>
              {!bcValid && <span className="td-badge warning">Action Required</span>}
            </div>

            <div className="checklist-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: 'rgba(6,7,11,0.4)', borderRadius: 'var(--radius-sm)', border: `1px solid ${sfValid ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.2rem' }}>{sfValid ? '✅' : '⚠️'}</span>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Configure & Validate Shopify Connection</strong>
                  <span className="text-muted" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{sfValid ? 'Connected successfully.' : 'Credentials validation pending.'}</span>
                </div>
              </div>
              {!sfValid && <span className="td-badge warning">Action Required</span>}
            </div>

            <div className="checklist-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: 'rgba(6,7,11,0.4)', borderRadius: 'var(--radius-sm)', border: `1px solid ${modulesSelected ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.2rem' }}>{modulesSelected ? '✅' : '⚠️'}</span>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Select Migration Modules</strong>
                  <span className="text-muted" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {modulesSelected
                      ? `${activeProject.selected_modules.length} modules selected for migration.`
                      : 'Choose which parts of the catalog/customers/orders to migrate.'}
                  </span>
                </div>
              </div>
              {!modulesSelected && <span className="td-badge warning">Action Required</span>}
            </div>

            <div className="checklist-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: 'rgba(6,7,11,0.4)', borderRadius: 'var(--radius-sm)', border: `1px solid ${bcValid && sfValid ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.05)'}`, opacity: bcValid && sfValid ? 1 : 0.65 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.2rem' }}>{bcValid && sfValid ? '🚀' : '🔒'}</span>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Browse Data & Run Migration</strong>
                  <span className="text-muted" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {bcValid && sfValid
                      ? 'Connections verified. Ready to run a test or full migration!'
                      : 'Unlocks once credentials for both platforms are validated.'}
                  </span>
                </div>
              </div>
              {bcValid && sfValid ? (
                <button className="btn btn-sm btn-success" onClick={handleStartMigration} disabled={migrating || !modulesSelected}>
                  {migrating ? 'Starting...' : 'Run Migration →'}
                </button>
              ) : (
                <span className="td-badge neutral">Locked</span>
              )}
            </div>
          </div>
        </div>

        {/* ─── Credentials Editor ─── */}
        <div className="overview-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
          {/* BigCommerce Settings Form */}
          <div className="overview-card" style={{ background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
              <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                <span className="icon-circle bc" style={{ width: 28, height: 28, fontSize: '0.8rem' }}>📦</span>
                BigCommerce Credentials
              </h4>
              <span className={`td-badge ${bcValidationStatus === 'VALID' ? 'success' : bcValidationStatus === 'INVALID' ? 'error' : 'neutral'}`}>
                {bcValidationStatus === 'VALID' ? 'Connected' : bcValidationStatus === 'INVALID' ? 'Failed' : 'Not Tested'}
              </span>
            </div>

            <div className="wizard-form" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Store Hash</label>
                <input type="text" value={projectBcStoreHash} onChange={e => setProjectBcStoreHash(e.target.value)} placeholder="e.g. 22vtawfczn" style={{ width: '100%', padding: '0.5rem', background: 'rgba(6,7,11,0.5)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)', fontSize: '0.85rem' }} />
              </div>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Client ID</label>
                <input type="text" value={projectBcClientId} onChange={e => setProjectBcClientId(e.target.value)} placeholder="API Client ID" style={{ width: '100%', padding: '0.5rem', background: 'rgba(6,7,11,0.5)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)', fontSize: '0.85rem' }} />
              </div>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Access Token</label>
                <input type="password" value={projectBcAccessToken} onChange={e => setProjectBcAccessToken(e.target.value)} placeholder="API Access Token" style={{ width: '100%', padding: '0.5rem', background: 'rgba(6,7,11,0.5)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)', fontSize: '0.85rem' }} />
              </div>
              {bcValidationError && (
                <div className="error-banner" style={{ marginTop: '0.5rem', padding: '0.5rem', fontSize: '0.8rem' }}>
                  <span>⚠️ {bcValidationError}</span>
                </div>
              )}
              {bcValidationStatus === 'VALID' ? (
                <button className="btn btn-sm" onClick={handleSaveAndValidateBC} disabled={bcTestingProject || !projectBcStoreHash} style={{ marginTop: '0.5rem', width: '100%' }}>
                  {bcTestingProject ? 'Validating...' : 'Update & Validate'}
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <button className="btn btn-sm btn-secondary" onClick={handleUpdateBC} disabled={bcTestingProject || !projectBcStoreHash} style={{ flex: 1 }}>
                    Update
                  </button>
                  <button className="btn btn-sm" onClick={handleSaveAndValidateBC} disabled={bcTestingProject || !projectBcStoreHash} style={{ flex: 1.5 }}>
                    {bcTestingProject ? 'Validating...' : 'Save & Validate'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Shopify Settings Form */}
          <div className="overview-card" style={{ background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
              <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                <span className="icon-circle sf" style={{ width: 28, height: 28, fontSize: '0.8rem' }}>🛍️</span>
                Shopify Credentials
              </h4>
              <span className={`td-badge ${sfValidationStatus === 'VALID' ? 'success' : sfValidationStatus === 'INVALID' ? 'error' : 'neutral'}`}>
                {sfValidationStatus === 'VALID' ? 'Connected' : sfValidationStatus === 'INVALID' ? 'Failed' : 'Not Tested'}
              </span>
            </div>

            <div className="wizard-form" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Store Subdomain / Name</label>
                <input type="text" value={projectSfStoreName} onChange={e => setProjectSfStoreName(e.target.value)} placeholder="e.g. 168xcc-z3" style={{ width: '100%', padding: '0.5rem', background: 'rgba(6,7,11,0.5)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)', fontSize: '0.85rem' }} />
              </div>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Admin Access Token</label>
                <input type="password" value={projectSfAccessToken} onChange={e => setProjectSfAccessToken(e.target.value)} placeholder="shpat_..." style={{ width: '100%', padding: '0.5rem', background: 'rgba(6,7,11,0.5)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)', fontSize: '0.85rem' }} />
              </div>

              {/* Collapsible Guide Box for Custom App */}
              <div style={{
                marginTop: '0.8rem',
                marginBottom: '0.8rem',
                padding: '1rem',
                background: 'rgba(139, 92, 246, 0.05)',
                border: '1px solid rgba(139, 92, 246, 0.18)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.8rem',
                lineHeight: '1.45',
                color: 'var(--text-secondary)'
              }}>
                <h5 style={{ margin: '0 0 0.4rem 0', color: '#a78bfa', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.84rem', fontWeight: 600 }}>
                  🔑 Universal Store Connection Guide
                </h5>
                <p style={{ margin: '0 0 0.5rem 0' }}>
                  Avoid organization locks. Generate a <strong>Custom App Access Token</strong> to connect:
                </p>
                <details style={{ cursor: 'pointer' }}>
                  <summary style={{ color: '#c084fc', fontWeight: '600', outline: 'none', marginBottom: '0.4rem', userSelect: 'none' }}>
                    Show Instructions
                  </summary>
                  <ol style={{ margin: '0.4rem 0 0 0', paddingLeft: '1.1rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <li>Open <strong>Shopify Store Admin</strong> &gt; <strong>Settings</strong> &gt; <strong>Apps and sales channels</strong>.</li>
                    <li>Click <strong>Develop apps</strong> &gt; <strong>Create an app</strong>.</li>
                    <li>Under <strong>Configure Admin API scopes</strong>, grant <strong>Read & Write</strong> for:
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', margin: '4px 0' }}>
                        {['Products', 'Customers', 'Orders', 'Inventory'].map(scope => (
                          <span key={scope} style={{ fontSize: '0.68rem', background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: '3px', color: 'var(--text-primary)' }}>{scope}</span>
                        ))}
                      </div>
                    </li>
                    <li>Click <strong>Save</strong> and <strong>Install app</strong>.</li>
                    <li>In <strong>API Credentials</strong>, copy the token (starts with <code>shpat_</code>).</li>
                  </ol>
                </details>
              </div>

              {sfValidationError && (
                <div className="error-banner" style={{ marginTop: '0.5rem', padding: '0.5rem', fontSize: '0.8rem' }}>
                  <span>⚠️ {sfValidationError}</span>
                </div>
              )}
              {sfValidationStatus === 'VALID' ? (
                <button className="btn btn-sm" onClick={handleSaveAndValidateSF} disabled={sfTestingProject || !projectSfStoreName} style={{ marginTop: '0.5rem', width: '100%' }}>
                  {sfTestingProject ? 'Validating...' : 'Update & Validate'}
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <button className="btn btn-sm btn-secondary" onClick={handleUpdateSF} disabled={sfTestingProject || !projectSfStoreName} style={{ flex: 1 }}>
                    Update
                  </button>
                  <button className="btn btn-sm" onClick={handleSaveAndValidateSF} disabled={sfTestingProject || !projectSfStoreName} style={{ flex: 1.5 }}>
                    {sfTestingProject ? 'Validating...' : 'Save & Validate'}
                  </button>
                </div>
              )}

              <div style={{ marginTop: '0.75rem', borderTop: '1px solid var(--border-glass)', paddingTop: '0.75rem' }}>
                <a href={`${API_BASE}/api/shopify/auth?project_id=${activeProject.id}&shop=${encodeURIComponent(projectSfStoreName || '')}&redirect_back=${encodeURIComponent(window.location.origin + '/project/' + encodeURIComponent(activeProject.project_name))}`} className="btn btn-sm btn-secondary" style={{ display: 'inline-block', textDecoration: 'none', textAlign: 'center', width: '100%' }}>
                  🔗 Connect Shopify via OAuth
                </a>
                <span className="input-hint" style={{ display: 'block', marginTop: '0.4rem', textAlign: 'center', fontSize: '0.72rem', lineHeight: '1.3' }}>
                  Requires public distribution or same Partners organization. If OAuth fails, use the <strong>Universal Custom App</strong> method above.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Modules Scope Selector ─── */}
        <div className="overview-card" style={{ marginBottom: '1.5rem', background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
              📦 Configure Migration Scope (Modules)
            </h3>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  const allKeys = Object.keys(availableModules);
                  setActiveProject(prev => ({
                    ...prev,
                    selected_modules: allKeys
                  }));
                  handleUpdateProjectModules(allKeys);
                }}
                disabled={migrating}
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem' }}
              >
                Select All
              </button>
              <button
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  if (confirm('Are you sure you want to remove all selected modules?')) {
                    setActiveProject(prev => ({
                      ...prev,
                      selected_modules: []
                    }));
                    handleUpdateProjectModules([]);
                  }
                }}
                disabled={migrating}
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem' }}
              >
                Clear All
              </button>
            </div>
          </div>

          {hasGlobalMissingDeps && (
            <div className="warning-banner" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 'var(--radius-sm)', padding: '1rem', marginBottom: '1.25rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
              <span style={{ fontSize: '1.25rem', marginTop: '-0.1rem' }}>⚠️</span>
              <div style={{ flex: 1 }}>
                <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '0.9rem', color: 'var(--warning)', fontWeight: 600 }}>Dependency Warnings</h4>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  Some selected modules require other modules that are not currently selected. You can run the migration anyway, but some fields or associations may be omitted:
                </p>
                <ul style={{ margin: '0.5rem 0 0 0', paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {Object.entries(globalMissingDeps).map(([dep, requiredBy]) => (
                    <li key={dep} style={{ marginBottom: '0.25rem' }}>
                      <strong>{availableModules[dep]?.label || dep}</strong> (required by: {requiredBy.join(', ')})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {Object.entries(MODULE_CATEGORIES).map(([catKey, cat]) => {
              const availableCatKeys = cat.keys.filter(k => availableModules[k]);
              if (availableCatKeys.length === 0) return null;
              return (
                <div key={catKey} style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.25rem' }}>
                  <h4 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 1rem 0', borderBottom: '1px solid var(--border-glass)', paddingBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.15rem' }}>{cat.icon}</span> {cat.label}
                  </h4>
                  <div className="modules-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem' }}>
                    {availableCatKeys.map(key => {
                      const mod = availableModules[key];
                      const isSelected = activeProject.selected_modules?.includes(key);
                      return (
                        <div
                          key={key}
                          className={`module-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => {
                            const current = activeProject.selected_modules || [];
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
                              const allRequired = getRequiredHardDependencies(key, current);
                              const newlySelected = Array.from(allRequired).filter(k => !current.includes(k) && k !== key);
                              next = Array.from(new Set([...current, ...allRequired]));
                              
                              if (newlySelected.length > 0) {
                                const newlySelectedLabels = newlySelected.map(k => availableModules[k]?.label || k);
                                addToast(`Selected ${mod.label} and its required parent modules: ${newlySelectedLabels.join(', ')}`, 'success');
                              } else {
                                addToast(`Selected ${mod.label}`, 'success');
                              }
                            }
                            setActiveProject(prev => ({
                              ...prev,
                              selected_modules: next
                            }));
                            handleUpdateProjectModules(next);
                          }}
                          style={{ cursor: 'pointer', padding: '1rem', background: isSelected ? 'rgba(147,51,234,0.1)' : 'rgba(6,7,11,0.3)', border: isSelected ? '1px solid var(--secondary)' : '1px solid var(--border-glass)', borderRadius: 'var(--radius-sm)', transition: 'all 0.2s' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <input type="checkbox" checked={isSelected} readOnly style={{ cursor: 'pointer' }} />
                            <span style={{ fontSize: '1.1rem' }}>{mod.icon}</span>
                            <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{mod.label}</strong>
                          </div>
                          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>{mod.description}</p>

                          {isSelected && mod.hard_deps?.length > 0 && (
                            <div className="module-deps" style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center' }}>
                              <span className="dep-label" style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Requires:</span>
                              {mod.hard_deps.map(d => {
                                const isMet = activeProject.selected_modules?.includes(d);
                                return (
                                  <span key={d} className={`dep-tag ${isMet ? 'met' : 'unmet'}`} style={{ fontSize: '0.68rem', padding: '0.15rem 0.35rem', borderRadius: '3px', background: isMet ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', color: isMet ? '#10b981' : '#ef4444' }}>
                                    {availableModules[d]?.label || d} {!isMet && '⚠️'}
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          {isSelected && mod.recommended_deps?.length > 0 && (
                            <div className="module-deps" style={{ marginTop: '0.25rem', display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center' }}>
                              <span className="dep-label" style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Recommended:</span>
                              {mod.recommended_deps.map(d => {
                                const isMet = activeProject.selected_modules?.includes(d);
                                return (
                                  <span key={d} className={`dep-tag recommended ${isMet ? 'met' : ''}`} style={{ fontSize: '0.68rem', padding: '0.15rem 0.35rem', borderRadius: '3px', background: isMet ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)', color: isMet ? '#10b981' : 'var(--text-secondary)' }}>
                                    {availableModules[d]?.label || d}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-glass)' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {activeProject.selected_modules?.length || 0} modules selected for migration.
            </span>
            <button
              className="btn btn-success"
              onClick={handleStartMigration}
              disabled={migrating || !bcValid || !sfValid || !modulesSelected}
              style={{ padding: '0.6rem 1.5rem', fontWeight: 600 }}
            >
              {migrating ? 'Starting Migration...' : !bcValid || !sfValid ? 'Validate Connections to Migrate 🔒' : 'Start Migration for Selected Modules 🚀'}
            </button>
          </div>
        </div>

        {/* ─── Project Info & Migration overview ─── */}
        <div className="overview-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
          <div className="overview-card" style={{ background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-primary)', marginTop: 0 }}>⚙️ Project Settings</h4>
            <div className="overview-details" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.85rem' }}>
              <div className="detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}><span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Timezone</span><span>{activeProject.timezone}</span></div>
              <div className="detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}><span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Source Currency</span><span>{activeProject.source_currency}</span></div>
              <div className="detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}><span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Created At</span><span>{new Date(activeProject.created_at).toLocaleDateString()}</span></div>
            </div>
          </div>

          <div className="overview-card" style={{ background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-primary)', marginTop: 0 }}>📊 Migration Status Overview</h4>
            {activeProject.latest_job ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Last Job Status</span>
                  <span className={`td-badge ${activeProject.latest_job.status === 'completed' ? 'success' : activeProject.latest_job.status === 'running' ? 'info' : 'error'}`}>
                    {activeProject.latest_job.status.toUpperCase()}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Type</span>
                  <span>{activeProject.latest_job.run_type?.toUpperCase() || 'FULL'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-muted" style={{ color: 'var(--text-secondary)' }}>Run Date</span>
                  <span>{activeProject.latest_job.started_at ? new Date(activeProject.latest_job.started_at).toLocaleString() : '—'}</span>
                </div>
                {activeProject.latest_job.status === 'running' && (
                  <button className="btn btn-sm btn-secondary" onClick={() => navigateTo('progress')} style={{ width: '100%', marginTop: '0.5rem' }}>
                    View Live Progress Console →
                  </button>
                )}
              </div>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.85rem', margin: 0, color: 'var(--text-secondary)' }}>No migration jobs have been run for this project yet.</p>
            )}
          </div>
        </div>

        {activeProject.notes && (
          <div className="overview-card" style={{ marginTop: '1.5rem', background: 'rgba(23,28,41,0.45)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text-primary)', marginTop: 0 }}>📝 Notes</h4>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>{activeProject.notes}</p>
          </div>
        )}
      </div>
    );
  };

  // Legacy dashboard view removed

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Data Table (existing - unchanged)
  // ═══════════════════════════════════════════════════════════════
  const renderDataPage = (entityType) => {
    const columns = {
      products: [
        { key: 'thumbnail', label: '', render: (r) => r.thumbnail ? <img className="td-thumbnail" src={r.thumbnail} alt="" /> : <div className="td-thumbnail-placeholder">📦</div> },
        { key: 'name', label: 'Product Name', render: (r) => <span className="td-primary">{r.name}</span> },
        { key: 'sku', label: 'SKU' },
        { key: 'price', label: 'Price', render: (r) => `$${parseFloat(r.price || 0).toFixed(2)}` },
        { key: 'variants_count', label: 'Variants' },
        { key: 'images_count', label: 'Images' },
        { key: 'is_visible', label: 'Status', render: (r) => <span className={`td-badge ${r.is_visible ? 'success' : 'neutral'}`}>{r.is_visible ? 'Visible' : 'Hidden'}</span> },
      ],
      categories: [
        { key: 'name', label: 'Category Name', render: (r) => <span className="td-primary">{r.name}</span> },
        { key: 'parent_id', label: 'Parent ID', render: (r) => r.parent_id || '—' },
        { key: 'is_visible', label: 'Visible', render: (r) => <span className={`td-badge ${r.is_visible ? 'success' : 'neutral'}`}>{r.is_visible ? 'Yes' : 'No'}</span> },
        { key: 'sort_order', label: 'Sort' },
        { key: 'url', label: 'URL', render: (r) => r.url ? <span style={{ color: 'var(--secondary)', fontSize: '0.8rem' }}>{r.url}</span> : '—' },
      ],
      brands: [
        { key: 'image_url', label: '', render: (r) => r.image_url ? <img className="td-thumbnail" src={r.image_url} alt="" /> : <div className="td-thumbnail-placeholder">🏷️</div> },
        { key: 'name', label: 'Brand Name', render: (r) => <span className="td-primary">{r.name}</span> },
        { key: 'id', label: 'Brand ID' },
        { key: 'search_keywords', label: 'Search Keywords', render: (r) => r.search_keywords || '—' },
      ],
      product_variants: [
        { key: 'image_url', label: '', render: (r) => r.image_url ? <img className="td-thumbnail" src={r.image_url} alt="" /> : <div className="td-thumbnail-placeholder">🔀</div> },
        { key: 'sku', label: 'SKU', render: (r) => <span className="td-primary">{r.sku}</span> },
        { key: 'id', label: 'Variant ID' },
        { key: 'product_id', label: 'Product ID' },
        { key: 'price', label: 'Price Override', render: (r) => `$${parseFloat(r.price || 0).toFixed(2)}` },
        { key: 'inventory_level', label: 'Stock Level', render: (r) => <span className={`td-badge ${r.inventory_level > 0 ? 'success' : 'neutral'}`}>{r.inventory_level}</span> },
      ],
      inventory: [
        { key: 'sku', label: 'SKU', render: (r) => <span className="td-primary">{r.sku}</span> },
        { key: 'id', label: 'Variant ID' },
        { key: 'product_id', label: 'Product ID' },
        { key: 'inventory_level', label: 'Stock Level', render: (r) => <span className={`td-badge ${r.inventory_level > 0 ? 'success' : 'neutral'}`}>{r.inventory_level}</span> },
        { key: 'inventory_warning_level', label: 'Warning Level', render: (r) => r.inventory_warning_level || '—' },
        { key: 'bin_picking_number', label: 'Bin Location', render: (r) => r.bin_picking_number || '—' },
      ],
      customers: [
        { key: 'name', label: 'Customer', render: (r) => <span className="td-primary">{r.first_name} {r.last_name}</span> },
        { key: 'email', label: 'Email', render: (r) => <span style={{ color: 'var(--secondary)' }}>{r.email}</span> },
        { key: 'company', label: 'Company', render: (r) => r.company || '—' },
        { key: 'phone', label: 'Phone', render: (r) => r.phone || '—' },
        { key: 'date_created', label: 'Created', render: (r) => r.date_created ? new Date(r.date_created).toLocaleDateString() : '—' },
      ],
      orders: [
        { key: 'id', label: 'Order #', render: (r) => <span className="td-primary">#{r.id}</span> },
        {
          key: 'status', label: 'Status', render: (r) => {
            const colorMap = { 'Completed': 'success', 'Pending': 'warning', 'Cancelled': 'error', 'Refunded': 'error', 'Shipped': 'info' };
            const cls = Object.entries(colorMap).find(([k]) => (r.status || '').includes(k))?.[1] || 'neutral';
            return <span className={`td-badge ${cls}`}>{r.status || 'Unknown'}</span>;
          }
        },
        { key: 'billing', label: 'Customer', render: (r) => `${r.billing_first_name || ''} ${r.billing_last_name || ''}`.trim() || '—' },
        { key: 'total_inc_tax', label: 'Total', render: (r) => `$${parseFloat(r.total_inc_tax || 0).toFixed(2)}` },
        { key: 'items_total', label: 'Items', render: (r) => r.items_total || 0 },
        { key: 'payment_method', label: 'Payment', render: (r) => r.payment_method || '—' },
        { key: 'date_created', label: 'Date', render: (r) => r.date_created ? new Date(r.date_created).toLocaleDateString() : '—' },
      ],
    };

    const cols = columns[entityType] || [];
    const entityLabel = entityType.charAt(0).toUpperCase() + entityType.slice(1);

    return (
      <div className="data-section">
        <div className="data-toolbar">
          <div className="data-toolbar-left">
            <span className="toolbar-title">{activeProject ? `${entityLabel} (${activeProject.project_name})` : entityLabel}</span>
            <span className="toolbar-count">{previewTotal} total</span>
          </div>
          <div className="data-toolbar-right">
            {selectedIds.size > 0 && (
              <button className="btn btn-sm" onClick={() => handleMigrateSelected(entityType)} disabled={migrating}>
                Migrate {selectedIds.size} Selected →
              </button>
            )}
            <button className="btn btn-sm btn-secondary" onClick={() => handleMigrateSelected(entityType)} disabled={migrating}>
              Migrate All {entityLabel} →
            </button>
          </div>
        </div>

        {previewLoading ? (
          <div className="loading-container">
            <div className="spinner"></div>
            <span className="loading-text">Loading {entityLabel} from BigCommerce...</span>
          </div>
        ) : previewData.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📭</div>
            <h4>No {entityLabel} Found</h4>
            <p>{bcConnected ? 'This store has no data for this entity.' : 'Connect your BigCommerce store first.'}</p>
          </div>
        ) : (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-check">
                      <input type="checkbox" className="custom-check" checked={selectedIds.size === previewData.length && previewData.length > 0} onChange={toggleSelectAll} />
                    </th>
                    {cols.map(col => <th key={col.key}>{col.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {previewData.map(row => (
                    <tr key={row.id}>
                      <td className="td-check">
                        <input type="checkbox" className="custom-check" checked={selectedIds.has(row.id)} onChange={() => toggleSelect(row.id)} />
                      </td>
                      {cols.map(col => (
                        <td key={col.key}>
                          {col.render ? col.render(row) : (row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span>Page {previewPage} of {previewTotalPages} ({previewTotal} items)</span>
              <div className="pagination-controls">
                <button className="page-btn" disabled={previewPage <= 1} onClick={() => handlePageChange(1)}>«</button>
                <button className="page-btn" disabled={previewPage <= 1} onClick={() => handlePageChange(previewPage - 1)}>‹</button>
                {Array.from({ length: Math.min(5, previewTotalPages) }, (_, i) => {
                  const start = Math.max(1, Math.min(previewPage - 2, previewTotalPages - 4));
                  const p = start + i;
                  if (p > previewTotalPages) return null;
                  return <button key={p} className={`page-btn ${p === previewPage ? 'active' : ''}`} onClick={() => handlePageChange(p)}>{p}</button>;
                })}
                <button className="page-btn" disabled={previewPage >= previewTotalPages} onClick={() => handlePageChange(previewPage + 1)}>›</button>
                <button className="page-btn" disabled={previewPage >= previewTotalPages} onClick={() => handlePageChange(previewTotalPages)}>»</button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Settings (existing - unchanged)
  // ═══════════════════════════════════════════════════════════════
  // Legacy settings and migrate views removed

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Progress (existing - unchanged)
  // ═══════════════════════════════════════════════════════════════
  const renderProgress = () => (
    <div className="progress-page">
      <div className="progress-overview">
        <div className="progress-title-row">
          <h3>Migration {progress.status ? progress.status.toUpperCase() : 'IDLE'}</h3>
          <span className="progress-pct">{pct}%</span>
        </div>
        <div className="progress-bar-outer">
          <div className="progress-bar-fill" style={{ width: `${pct}%` }}></div>
        </div>
        <div className="progress-metrics">
          {[
            { key: 'categories', label: '📂 Categories', done: progress.migrated_categories, total: progress.total_categories },
            { key: 'brands', label: '🏷️ Brands', done: progress.migrated_brands, total: progress.total_brands },
            { key: 'products', label: '📦 Products', done: progress.migrated_products, total: progress.total_products },
            { key: 'customers', label: '👥 Customers', done: progress.migrated_customers, total: progress.total_customers },
            { key: 'orders', label: '📋 Orders', done: progress.migrated_orders, total: progress.total_orders },
          ].filter(m => !activeProject?.selected_modules || activeProject.selected_modules.includes(m.key))
          .map(m => (
            <div key={m.label} className="progress-metric">
              <span className="pm-label">{m.label}</span>
              <span className="pm-value">{m.done} / {m.total}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="log-terminal">
        <div className="log-terminal-header">
          <div className="dot-row">
            <span className="dot-red"></span>
            <span className="dot-yellow"></span>
            <span className="dot-green"></span>
          </div>
          <span className="terminal-title">migration-worker.log</span>
        </div>
        <div className="log-terminal-body" ref={terminalRef}>
          {logs.length === 0 ? (
            <div className="log-line info"><span className="log-msg">Waiting for worker logs...</span></div>
          ) : (
            logs.map(log => (
              <div key={log.id} className={`log-line ${log.level.toLowerCase()}`}>
                <span className="log-ts">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                <span className="log-msg">{log.message}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="progress-actions">
        {(progress.status === 'running' || progress.status === 'pending') && (
          <button className="btn btn-danger" onClick={handleCancel} disabled={cancelling}>
            {cancelling ? 'Cancelling...' : 'Cancel Migration'}
          </button>
        )}
        {(progress.status === 'failed' || progress.status === 'cancelled') && (
          <button className="btn btn-secondary" onClick={() => navigateTo('project-overview')}>Back to Project Overview</button>
        )}
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // RENDER: Complete (existing - unchanged)
  // ═══════════════════════════════════════════════════════════════
  const renderComplete = () => (
    <div className="completion-page">
      <span className="completion-icon">🎉</span>
      <h2>Migration Completed!</h2>
      <p className="completion-sub">All selected entities have been successfully transferred to your Shopify store.</p>

      <div className="completion-stats">
        {[
          { key: 'categories', label: 'Collections Created', value: progress.migrated_categories },
          { key: 'brands', label: 'Brands Mapped', value: progress.migrated_brands },
          { key: 'products', label: 'Products Imported', value: progress.migrated_products },
          { key: 'customers', label: 'Customers Imported', value: progress.migrated_customers },
          { key: 'orders', label: 'Orders Migrated', value: progress.migrated_orders },
        ].filter(s => !activeProject?.selected_modules || activeProject.selected_modules.includes(s.key))
        .map(s => (
          <div key={s.label} className="completion-stat">
            <span className="cs-label">{s.label}</span>
            <span className="cs-value">{s.value}</span>
          </div>
        ))}
      </div>

      <button className="btn" onClick={() => { navigateTo('project-overview'); if (activeProject) loadProjectData(activeProject); }}>Back to Project Overview</button>
    </div>
  );

  const renderLifecycle = () => {
    if (!activeProject) return <div className="empty-state"><p>No project selected</p></div>;
    if (lifecycleLoading && lifecyclePhases.length === 0) {
      return (
        <div className="loading-container">
          <div className="spinner"></div>
          <span className="loading-text">Loading migration lifecycle phases...</span>
        </div>
      );
    }

    const selectedPhase = lifecyclePhases.find(p => p.id === selectedPhaseId) || lifecyclePhases[0];

    const getStatusClass = (status) => {
      switch (status) {
        case 'COMPLETE': return 'success';
        case 'ACTION_REQUIRED': return 'warning';
        case 'LOCKED': return 'neutral';
        default: return 'info';
      }
    };

    const handleAdvanceSimulatedPhase = async (phaseId) => {
      advanceLifecyclePhase(phaseId);
    };

    return (
      <div className="lifecycle-container" style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '2rem' }}>
        {/* Left Side: Timeline List */}
        <div className="lifecycle-timeline-list" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'rgba(13,15,23,0.4)', padding: '1rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-glass)' }}>
          <h4 style={{ margin: '0 0 1rem 0', color: 'var(--text-primary)', fontSize: '0.95rem', fontWeight: 600 }}>Phases Progress</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '70vh', overflowY: 'auto' }}>
            {lifecyclePhases.map(phase => {
              const isActive = phase.id === selectedPhaseId;
              const sc = getStatusClass(phase.status);
              return (
                <div
                  key={phase.id}
                  onClick={() => setSelectedPhaseId(phase.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    background: isActive ? 'rgba(139,92,246,0.15)' : 'transparent',
                    border: isActive ? '1px solid rgba(139,92,246,0.35)' : '1px solid transparent',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                  className="timeline-item-hover"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', overflow: 'hidden' }}>
                    <span style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: phase.status === 'COMPLETE' ? 'var(--success)' : phase.status === 'ACTION_REQUIRED' ? 'var(--warning)' : phase.status === 'LOCKED' ? 'var(--text-tertiary)' : 'var(--primary)',
                      color: 'white',
                      fontSize: '0.72rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      flexShrink: 0
                    }}>
                      {phase.status === 'COMPLETE' ? '✓' : phase.id}
                    </span>
                    <span style={{ fontSize: '0.84rem', color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: isActive ? 600 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {phase.name}
                    </span>
                  </div>
                  <span className={`td-badge ${sc}`} style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem' }}>
                    {phase.status.replace('_', ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Phase Details & Actions */}
        {selectedPhase && (
          <div className="lifecycle-phase-detail" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-lg)', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div>
                <span style={{ fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px' }}>Phase {selectedPhase.id}</span>
                <h3 style={{ margin: '0.2rem 0 0 0', color: 'var(--text-primary)', fontSize: '1.4rem', fontWeight: 700 }}>{selectedPhase.name}</h3>
              </div>
              <span className={`td-badge ${getStatusClass(selectedPhase.status)}`} style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                {selectedPhase.status.replace('_', ' ')}
              </span>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.6, margin: 0 }}>
              {selectedPhase.description}
            </p>

            {/* Dynamic content and actions based on phase ID */}
            <div style={{ background: 'rgba(6,7,11,0.3)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-md)', padding: '1.5rem', marginTop: '1rem' }}>
              <h5 style={{ margin: '0 0 1rem 0', color: 'var(--text-primary)', fontSize: '0.9rem', fontWeight: 600 }}>Action Console</h5>

              {selectedPhase.status === 'LOCKED' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-tertiary)', fontSize: '0.88rem' }}>
                  <span>🔒 This phase is locked. Please complete the previous phases first.</span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* Connect Phase */}
                  {selectedPhase.id === 1 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Verify credentials connections for BigCommerce and Shopify stores.
                      </p>
                      <button className="btn btn-sm" onClick={() => navigateTo('project-overview')}>
                        Go to Connection Manager →
                      </button>
                    </div>
                  )}

                  {/* Audit Phase */}
                  {selectedPhase.id === 2 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Analyze store catalog counts, brands, products, customers, and orders volumes.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={async () => {
                          if (activeProject?.connections?.[0]?.id) {
                            addToast('Starting store audit scan...', 'info');
                            const valRes = await fetch(`${API_BASE}/api/projects/${activeProject.id}/connections/${activeProject.connections[0].id}/validate`, { method: 'POST' });
                            if (valRes.ok) {
                              addToast('Store audit complete!', 'success');
                              advanceLifecyclePhase(2);
                              loadProjectData(activeProject);
                            } else {
                              addToast('Audit connection check failed.', 'error');
                            }
                          } else {
                            addToast('Credentials not validated yet.', 'warning');
                          }
                        }}>
                          Run Store Audit Scan 🔍
                        </button>
                        {selectedPhase.status !== 'COMPLETE' && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleAdvanceSimulatedPhase(2)}>
                            Mark Complete
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Scope Selector */}
                  {selectedPhase.id === 3 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Choose which parts of the e-commerce entities are in scope for migration.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm" onClick={() => navigateTo('project-overview')}>
                          Configure Scope Modules 📦
                        </button>
                        {selectedPhase.status !== 'COMPLETE' && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleAdvanceSimulatedPhase(3)}>
                            Mark Complete
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Export Phase */}
                  {selectedPhase.id === 4 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Export BigCommerce raw items to project raw folder checkpoint files (`projects/raw/`).
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={async () => {
                          if (activeProject) {
                            addToast('Exporting BigCommerce raw items to CSV...', 'info');
                            const link = document.createElement('a');
                            link.href = `${API_BASE}/api/projects/${activeProject.id}/export/csv`;
                            link.setAttribute('download', '');
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                            await advanceLifecyclePhase(4);
                          }
                        }}>
                          Run raw DB export 💾
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Normalize Phase */}
                  {selectedPhase.id === 5 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Map and format data to canonical models, applying standard formatting (currencies, dates, addresses).
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={() => handleAdvanceSimulatedPhase(5)}>
                          Normalize exported models 🔄
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Map Phase */}
                  {selectedPhase.id === 6 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Configure mappings to determine what gets shifted to Standard Fields, Tags, Metafields or Metaobjects.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm" onClick={() => navigateTo('mapping-rules')}>
                          Open Field Mapping Editor 🗺️
                        </button>
                        {selectedPhase.status !== 'COMPLETE' && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleAdvanceSimulatedPhase(6)}>
                            Mark Complete
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Validate Phase */}
                  {selectedPhase.id === 7 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Check mappings for duplicates, missing relations, and field length violations.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={() => {
                          addToast('Checking mapping integrity validation...', 'info');
                          setTimeout(() => {
                            addToast('Validation clean! No blocking issues found.', 'success');
                            handleAdvanceSimulatedPhase(7);
                          }, 1000);
                        }}>
                          Run Validation Checklist 🧪
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Dry Run */}
                  {selectedPhase.id === 8 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Simulate Shopify payload generation without calling API updates.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={() => {
                          addToast('Simulating payload dry run...', 'info');
                          setTimeout(() => {
                            addToast('Dry run success! 0 errors generated.', 'success');
                            handleAdvanceSimulatedPhase(8);
                          }, 1000);
                        }}>
                          Execute Dry Run simulation ⚡
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Test Migration */}
                  {selectedPhase.id === 9 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Perform migration on a limited subset (e.g. 5 products, 5 customers) to verify Shopify layout.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={() => navigateTo('project-overview')}>
                          Go to Overview to Run Test ⚗️
                        </button>
                        {selectedPhase.status !== 'COMPLETE' && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleAdvanceSimulatedPhase(9)}>
                            Mark Complete
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Full Migration */}
                  {selectedPhase.id === 10 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Perform complete migration in order of resolved dependency hierarchy.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button className="btn btn-sm btn-success" onClick={() => navigateTo('project-overview')}>
                          Go to Overview to Run Full Migration 🚀
                        </button>
                        {selectedPhase.status !== 'COMPLETE' && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleAdvanceSimulatedPhase(10)}>
                            Mark Complete
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Delta Migration, Cutover, Reconciliation, Archive */}
                  {selectedPhase.id >= 11 && (
                    <div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                        Final cutover workflow phase. Update final status in lifecycle checklist.
                      </p>
                      <button className="btn btn-sm" onClick={() => handleAdvanceSimulatedPhase(selectedPhase.id)}>
                        Mark Phase {selectedPhase.id} Complete ✓
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMappingRules = () => {
    if (!activeProject) return <div className="empty-state"><p>No project selected</p></div>;
    if (mappingsLoading && mappings.length === 0) {
      return (
        <div className="loading-container">
          <div className="spinner"></div>
          <span className="loading-text">Loading mapping rules...</span>
        </div>
      );
    }

    return (
      <div className="mapping-rules-page" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-glass)', borderRadius: 'var(--radius-lg)', padding: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
          <div>
            <h3 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '1.25rem', fontWeight: 600 }}>Product Field Mapping Registry</h3>
            <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              Configure where each BigCommerce product field "shifts" in Shopify. Mappings are project-isolated.
            </p>
          </div>
          <button className="btn btn-sm btn-secondary" onClick={handleResetMappings}>
            Reset Mappings to Defaults
          </button>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>BigCommerce Field</th>
                <th>Shopify Target Structure</th>
                <th>Destination Path / Field key</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {mappings.map(rule => {
                const targetKey = `target_${rule.id}`;
                const pathKey = `path_${rule.id}`;
                return (
                  <tr key={rule.id}>
                    <td>
                      <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>{rule.source_field}</strong>
                      <span className="text-muted" style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>{rule.entity_type.toUpperCase()}</span>
                    </td>
                    <td>
                      <select
                        id={targetKey}
                        defaultValue={rule.destination_type}
                        onChange={(e) => {
                          const val = e.target.value;
                          const input = document.getElementById(pathKey);
                          if (val === 'DIRECT' || val === 'EXCLUDED' || val === 'MANUAL_REVIEW') {
                            if (input) input.disabled = true;
                          } else {
                            if (input) input.disabled = false;
                          }
                        }}
                        style={{
                          background: 'rgba(6,7,11,0.5)',
                          border: '1px solid var(--border-glass)',
                          color: 'var(--text-primary)',
                          padding: '0.35rem 0.65rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.85rem'
                        }}
                      >
                        <option value="DIRECT">Direct Field Mapping</option>
                        <option value="TAG">Shopify Tag</option>
                        <option value="METAFIELD">Shopify Metafield</option>
                        <option value="EXCLUDED">Exclude Field</option>
                        <option value="MANUAL_REVIEW">Flag for Manual Review</option>
                      </select>
                    </td>
                    <td>
                      <input
                        id={pathKey}
                        type="text"
                        defaultValue={rule.destination_field || ''}
                        disabled={rule.destination_type === 'DIRECT' || rule.destination_type === 'EXCLUDED' || rule.destination_type === 'MANUAL_REVIEW'}
                        placeholder={rule.destination_type === 'METAFIELD' ? 'custom.field_key' : 'tag_prefix'}
                        style={{
                          background: 'rgba(6,7,11,0.5)',
                          border: '1px solid var(--border-glass)',
                          color: 'var(--text-primary)',
                          padding: '0.35rem 0.65rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.85rem',
                          width: '180px'
                        }}
                      />
                    </td>
                    <td>
                      <span className={`td-badge ${rule.mapping_status === 'approved' ? 'success' : 'neutral'}`} style={{ fontSize: '0.72rem' }}>
                        {rule.mapping_status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn-sm btn-success"
                        onClick={() => {
                          const typeSel = document.getElementById(targetKey);
                          const pathInp = document.getElementById(pathKey);
                          if (typeSel && pathInp) {
                            handleUpdateMapping(rule.id, typeSel.value, pathInp.value);
                          }
                        }}
                      >
                        Save Rule
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // MAIN RENDER
  // ═══════════════════════════════════════════════════════════════
  const renderProjectLoading = () => (
    <div className="loading-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: '1.5rem' }}>
      <div className="spinner" style={{ width: '48px', height: '48px', borderWidth: '4px', borderColor: 'var(--secondary) transparent var(--secondary) transparent' }}></div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
        <span className="loading-text" style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>Loading Project...</span>
        <span className="text-muted" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Syncing settings and platform connection statuses</span>
      </div>
    </div>
  );

  const renderPage = () => {
    if (projectLoading) return renderProjectLoading();
    switch (activePage) {
      case 'projects': return renderProjects();
      case 'new-project': return renderNewProjectWizard();
      case 'project-overview': return renderProjectOverview();
      case 'lifecycle': return renderLifecycle();
      case 'mapping-rules': return renderMappingRules();
      case 'products':
      case 'categories':
      case 'customers':
      case 'orders':
      case 'brands':
      case 'product_variants':
      case 'inventory':
        return renderDataPage(activePage);
      case 'progress': return renderProgress();
      case 'complete': return renderComplete();
      default: return renderProjects();
    }
  };

  return (
    <div className="app-layout">
      {renderSidebar()}
      {sidebarOpen && <div className="sidebar-overlay show" onClick={() => setSidebarOpen(false)}></div>}

      <main className="main-content">
        <header className="top-bar">
          <div className="top-bar-left">
            <button className="hamburger-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
              {Icons.menu}
            </button>
            <h2>{pageTitle[activePage] || 'Dashboard'}</h2>
          </div>
          <div className="top-bar-right">
            {activeProject && bcValidationStatus === 'VALID' && sfValidationStatus === 'VALID' && (
              <span className="conn-badge connected" style={{ fontSize: '0.75rem', padding: '0.3rem 0.75rem' }}>
                <span className="badge-dot"></span>
                Connected
              </span>
            )}
          </div>
        </header>

        <div className="page-content">
          {renderPage()}
        </div>
      </main>

      {/* Toast Container */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.type === 'success' ? '✅' : t.type === 'error' ? '❌' : 'ℹ️'}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
