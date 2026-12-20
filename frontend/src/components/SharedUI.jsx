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

/* ─── Shopify Custom App Disclosure Guide ──────────────────────── */
export function ShopifyTokenGuide() {
  return (
    <details className="disclosure">
      <summary>
        <IconChevronRight className="icon chev" />
        <span>How to create a Custom App Admin API token</span>
      </summary>
      <ol>
        <li>
          Open <strong>Shopify Store Admin</strong>, then go to <strong>Settings</strong> &rarr;{' '}
          <strong>Apps and sales channels</strong> &rarr; <strong>Develop apps</strong>.
        </li>
        <li>
          Click <strong>Create an app</strong>, name it (for example, <code>StoreMigrate</code>), and save.
        </li>
        <li>
          Open <strong>Configure Admin API scopes</strong> and grant <strong>Read &amp; Write</strong> access for:
          <div className="scope-chips">
            {['Products', 'Customers', 'Orders', 'Inventory'].map(scope => (
              <span key={scope} className="scope-chip">{scope}</span>
            ))}
          </div>
        </li>
        <li>
          Click <strong>Save</strong> and <strong>Install app</strong>.
        </li>
        <li>
          In <strong>API credentials</strong>, copy the <strong>Admin API access token</strong> (starts with{' '}
          <code>shpat_</code>). If standard OAuth is blocked by organization restrictions, use this token directly.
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
