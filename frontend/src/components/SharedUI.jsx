import { Component, useEffect, useRef, useState } from 'react';
import {
  BigCommerceMark,
  ShopifyMark,
  IconAlert,
  IconCheckCircle,
  IconChevronRight,
  IconInfo,
  IconWarn,
  IconX,
} from './Icons';

/* ─── React Error Boundary ─────────────────────────────────────── */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="app-main" id="main">
          <div className="notice error" role="alert">
            <IconAlert />
            <div className="notice-body">
              <h1 className="notice-title">Something went wrong rendering this view</h1>
              <p className="long-text mono small">{this.state.error?.message || 'Unexpected rendering error'}</p>
              <div className="notice-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    this.setState({ hasError: false, error: null });
                    if (this.props.onReset) this.props.onReset();
                  }}
                >
                  Return to Projects
                </button>
              </div>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

/* ─── Status Badge ─────────────────────────────────────────────── */
export function StatusBadge({ tone = 'neutral', label, icon = null, showDot = true }) {
  return (
    <span className={`badge ${tone}`}>
      {icon || (showDot && <span className="dot" aria-hidden="true" />)}
      <span>{label}</span>
    </span>
  );
}

/* ─── Transfer Summary (Source -> Destination) ──────────────────── */
export function TransferSummary({
  bcStoreHash,
  bcStatus,
  sfStoreName,
  sfStatus,
  isRunning = false,
}) {
  const bcTone = bcStatus === 'VALID' ? 'success' : bcStatus === 'INVALID' ? 'error' : 'neutral';
  const bcLabel = bcStatus === 'VALID' ? 'Connected' : bcStatus === 'INVALID' ? 'Failed' : 'Not tested';

  const sfTone = sfStatus === 'VALID' ? 'success' : sfStatus === 'INVALID' ? 'error' : 'neutral';
  const sfLabel = sfStatus === 'VALID' ? 'Connected' : sfStatus === 'INVALID' ? 'Failed' : 'Not tested';

  const sfDisplay = sfStoreName
    ? (sfStoreName.includes('.myshopify.com') ? sfStoreName : `${sfStoreName}.myshopify.com`)
    : 'Not configured';

  return (
    <div
      className={`transfer${isRunning ? ' is-running' : ''}`}
      role="group"
      aria-label="Transfer direction: from BigCommerce source to Shopify destination"
    >
      <div className={`store${bcStatus === 'INVALID' ? ' is-error' : ''}`}>
        <span className="role">Source</span>
        <span className="platform">
          <BigCommerceMark />
          <span>BigCommerce</span>
        </span>
        <span className="ident">
          {bcStoreHash ? `Store hash · ${bcStoreHash}` : 'Store hash not configured'}
        </span>
        <span className="state" aria-live="polite">
          <StatusBadge tone={bcTone} label={bcLabel} />
        </span>
      </div>

      <div className="direction" aria-hidden="true">
        <svg viewBox="0 0 56 24" focusable="false">
          <path
            className="flow"
            d="M2 12h44"
            stroke="currentColor"
            strokeWidth="1.75"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="m42 6 8 6-8 6"
            stroke="currentColor"
            strokeWidth="1.75"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className={`store${sfStatus === 'INVALID' ? ' is-error' : ''}`}>
        <span className="role">Destination</span>
        <span className="platform">
          <ShopifyMark />
          <span>Shopify</span>
        </span>
        <span className="ident">{sfDisplay}</span>
        <span className="state" aria-live="polite">
          <StatusBadge tone={sfTone} label={sfLabel} />
        </span>
      </div>
    </div>
  );
}

/* ─── Masked Secret Input with Show/Hide Reveal ────────────────── */
export function SecretField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
  error,
  errorId,
  hintId,
  disabled = false,
  required = false,
}) {
  const [revealed, setRevealed] = useState(false);

  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      <div className="input-wrap">
        <input
          id={id}
          type={revealed ? 'text' : 'password'}
          className="input mono"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm reveal"
          aria-pressed={revealed}
          aria-controls={id}
          onClick={() => setRevealed(prev => !prev)}
        >
          {revealed ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && (
        <span id={hintId} className="hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field-error">
          <IconAlert />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}

/* ─── Shopify credentials: access token, or Dev Dashboard client ID + secret ── */
// The value is one string so it travels through the existing "sf_access_token" field:
//   "shpat_..."                       an Admin API access token
//   "cc:<client id>:<client secret>"  a Dev Dashboard app; the server exchanges it for a token
const CC_PREFIX = 'cc:';

function splitClientCredentials(value) {
  const rest = (value || '').slice(CC_PREFIX.length);
  const i = rest.indexOf(':');
  return i === -1 ? { clientId: rest, clientSecret: '' } : { clientId: rest.slice(0, i), clientSecret: rest.slice(i + 1) };
}

export function ShopifyCredentialInput({ idPrefix, value, onChange, error }) {
  // A saved value decides the mode; with nothing entered yet, the user's choice does
  // (defaulting to Client ID + secret, the only kind of app Shopify lets new users create).
  const [chosenMode, setChosenMode] = useState('client');
  const current = value || '';
  const mode = current.startsWith(CC_PREFIX) ? 'client' : current ? 'token' : chosenMode;
  const { clientId, clientSecret } = splitClientCredentials(current);
  const emit = next => onChange({ target: { value: next } });
  const setClient = (id, secret) => emit(`${CC_PREFIX}${id.trim()}:${secret.trim()}`);

  const switchMode = next => {
    if (next === mode) return;
    setChosenMode(next);
    emit('');
  };

  return (
    <div className="form-stack">
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>What do you have from Shopify? *</legend>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="radio"
            name={`${idPrefix}-mode`}
            checked={mode === 'client'}
            onChange={() => switchMode('client')}
          />
          Client ID and Client secret (app made in the Shopify Dev Dashboard)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="radio"
            name={`${idPrefix}-mode`}
            checked={mode === 'token'}
            onChange={() => switchMode('token')}
          />
          Admin API access token (<code>shpat_…</code>, from an older custom app)
        </label>
      </fieldset>

      {mode === 'token' ? (
        <SecretField
          id={`${idPrefix}-token`}
          label="Admin access token"
          required
          value={value}
          onChange={onChange}
          placeholder="shpat_..."
          hint={
            <>
              Starts with <code>shpat_</code>
            </>
          }
          hintId={`${idPrefix}-token-hint`}
          error={error}
          errorId={`${idPrefix}-token-err`}
        />
      ) : (
        <>
          <div className="field">
            <label htmlFor={`${idPrefix}-client-id`}>Client ID *</label>
            <input
              id={`${idPrefix}-client-id`}
              className="input mono"
              value={clientId}
              onChange={e => setClient(e.target.value, clientSecret)}
              placeholder="Client ID from the app's Settings page"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <SecretField
            id={`${idPrefix}-client-secret`}
            label="Client secret"
            required
            value={clientSecret}
            onChange={e => setClient(clientId, e.target.value)}
            placeholder="shpss_..."
            hint="The tool trades these for a short-lived access token and renews it automatically."
            hintId={`${idPrefix}-client-secret-hint`}
            error={error}
            errorId={`${idPrefix}-client-secret-err`}
          />
        </>
      )}
    </div>
  );
}

/* ─── How to get Shopify credentials ──────────────────────────────── */
export function ShopifyTokenGuide() {
  return (
    <details className="disclosure">
      <summary>
        <IconChevronRight className="icon chev" />
        <span>How to get your Shopify Client ID and secret</span>
      </summary>
      <ol>
        <li>
          Open the <strong>Shopify Dev Dashboard</strong> (<code>dev.shopify.com</code>) with the same account
          that owns the store, and click <strong>Create app</strong>.
        </li>
        <li>
          In the app&rsquo;s <strong>Versions</strong>, add these Admin API scopes and release the version:
          <div className="scope-chips">
            {['write_products', 'write_customers', 'write_orders', 'read_inventory'].map(scope => (
              <span key={scope} className="scope-chip">{scope}</span>
            ))}
          </div>
        </li>
        <li>
          Choose <strong>Install app</strong> and install it on your store.
        </li>
        <li>
          On the app&rsquo;s <strong>Settings</strong> page, copy the <strong>Client ID</strong> and{' '}
          <strong>Client secret</strong> and paste them here.
        </li>
        <li>
          Already have an older custom app with an Admin API access token (<code>shpat_</code>)? Choose that
          option above instead.
        </li>
      </ol>
    </details>
  );
}

/* ─── Accessible Confirmation Modal ────────────────────────────── */
export function ConfirmModal({ dialog, onCancel }) {
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!dialog) return;
    openerRef.current = document.activeElement;
    const timer = setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 0);

    const onKeyDown = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Tab') {
        const focusables = [cancelBtnRef.current, confirmBtnRef.current].filter(Boolean);
        if (focusables.length < 2) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      if (openerRef.current && typeof openerRef.current.focus === 'function') {
        openerRef.current.focus();
      }
    };
  }, [dialog, onCancel]);

  if (!dialog) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="confirm-dialog-title">{dialog.title}</h2>
        </div>
        <div className="modal-body">
          <p id="confirm-dialog-desc">{dialog.message}</p>
        </div>
        <div className="modal-foot">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            className={`btn btn-sm${dialog.danger ? ' btn-danger' : ''}`}
            onClick={dialog.onConfirm}
          >
            {dialog.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Toast Host ───────────────────────────────────────────────── */
export function ToastHost({ toasts, onDismiss }) {
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map(t => {
        const icon =
          t.type === 'success' ? (
            <IconCheckCircle />
          ) : t.type === 'error' ? (
            <IconAlert />
          ) : t.type === 'warning' ? (
            <IconWarn />
          ) : (
            <IconInfo />
          );
        return (
          <div key={t.id} className={`toast ${t.type}`}>
            {icon}
            <span>{t.message}</span>
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(t.id)}
            >
              <IconX />
            </button>
          </div>
        );
      })}
    </div>
  );
}
