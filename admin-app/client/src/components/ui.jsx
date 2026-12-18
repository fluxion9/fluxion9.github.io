import { useEffect, useId, useRef } from 'react';
import Icon from './Icon';

export function PageHeader({ eyebrow, title, description, actions, children, icon }) {
  return (
    <header className="animate-rise mb-8 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 items-start gap-4">
        {icon && <span className="hidden size-12 flex-none place-items-center rounded-2xl bg-accent-soft text-accent sm:grid"><Icon name={icon} size={22} /></span>}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[2rem]">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-[0.93rem] leading-relaxed text-ink-2">{description}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Field({ label, hint, error, children, className = '', count, max, required }) {
  const id = useId();
  return (
    <div className={className}>
      {label && (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="label">{label}{required === false && <span className="ml-1.5 font-normal text-ink-3">optional</span>}</label>
          {max ? <span className={`font-mono text-[0.68rem] ${count > max ? 'text-bad' : 'text-ink-3'}`}>{count}/{max}</span> : null}
        </div>
      )}
      {typeof children === 'function' ? children({ id, invalid: Boolean(error) }) : children}
      {error ? <span className="mt-1.5 flex items-center gap-1.5 text-[0.78rem] font-medium text-bad" role="alert"><Icon name="alert" size={13} />{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function TextInput({ label, hint, error, value, onChange, className, required, ...rest }) {
  return (
    <Field label={label} hint={hint} error={error} className={className} required={required}>
      {({ id, invalid }) => <input id={id} className="input" value={value ?? ''} aria-invalid={invalid} onChange={e => onChange(e.target.value)} {...rest} />}
    </Field>
  );
}

export function AutoTextArea({ value, onChange, rows = 3, className = '', ...rest }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(720, el.scrollHeight + 2)}px`; } }, [value]);
  return <textarea ref={ref} rows={rows} className={`input resize-y leading-relaxed ${className}`} value={value ?? ''} onChange={e => onChange(e.target.value)} {...rest} />;
}

export function Toggle({ label, hint, checked, onChange, className = '', compact = false }) {
  const id = useId();
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <button id={id} type="button" role="switch" aria-checked={Boolean(checked)} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 flex-none rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-surface-3 ring-1 ring-inset ring-line-2'}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-all duration-300 ${checked ? 'left-[1.375rem]' : 'left-0.5'}`} />
      </button>
      {(label || hint) && (
        <label htmlFor={id} className="cursor-pointer select-none">
          {label && <span className="label">{label}</span>}
          {hint && !compact && <span className="hint !mt-0.5">{hint}</span>}
        </label>
      )}
    </div>
  );
}

export function Card({ title, description, actions, children, className = '', padded = true, icon }) {
  return (
    <section className={`card min-w-0 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {icon && <span className="grid size-8 flex-none place-items-center rounded-lg bg-accent-soft text-accent"><Icon name={icon} size={16} /></span>}
            <div className="min-w-0">
              {title && <h2 className="text-[0.98rem] font-bold tracking-[-0.01em]">{title}</h2>}
              {description && <p className="mt-0.5 text-[0.8rem] text-ink-3">{description}</p>}
            </div>
          </div>
          {actions}
        </div>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export function Spinner({ className = '' }) {
  return <span className={`inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} aria-hidden="true" />;
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="space-y-4 py-4" role="status" aria-label={label}>
      <div className="h-9 w-64 animate-pulse rounded-xl bg-surface-3" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded-lg bg-surface-3" />
      <div className="mt-8 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-3" />)}</div>
      <div className="h-64 animate-pulse rounded-2xl bg-surface-3" />
    </div>
  );
}

export function Empty({ icon = 'info', title, children, action }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-2 bg-surface px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent"><Icon name={icon} size={24} /></span>
      <p className="mt-4 font-display text-[1.05rem] font-bold">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-ink-3">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', children, action, className = '' }) {
  const tones = {
    info: 'border-accent/25 bg-accent-soft text-ink',
    ok: 'border-ok/25 bg-ok/10 text-ink',
    warn: 'border-warn/30 bg-warn/10 text-ink',
    bad: 'border-bad/25 bg-bad/10 text-bad'
  };
  const icons = { info: 'info', ok: 'checkCircle', warn: 'alert', bad: 'alert' };
  const color = { info: 'text-accent', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' };
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-[0.88rem] leading-relaxed ${tones[tone]} ${className}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={icons[tone]} size={17} className={`mt-0.5 ${color[tone]}`} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return <Notice tone="bad" action={onRetry && <button className="btn btn-sm btn-ghost" onClick={onRetry}>Retry</button>}>{error.message || String(error)}</Notice>;
}

export function StatusPill({ published }) {
  return published
    ? <span className="badge bg-ok/12 text-ok"><span className="size-1.5 rounded-full bg-ok" />Live</span>
    : <span className="badge bg-surface-3 text-ink-3"><span className="size-1.5 rounded-full border border-ink-3" />Hidden</span>;
}

export function Modal({ open, onClose, title, children, wide = false, footer, description }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === ref.current) onClose(); }}
      className={`m-auto max-h-[88dvh] w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-pop)] ${wide ? 'max-w-5xl' : 'max-w-lg'}`}>
      {open && (
        <div className="animate-pop flex max-h-[88dvh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-lg font-bold tracking-[-0.01em]">{title}</h2>
              {description && <p className="mt-0.5 text-[0.82rem] text-ink-3">{description}</p>}
            </div>
            <button className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({ open, title, message, confirmLabel = 'Delete', tone = 'danger', onConfirm, onCancel, busy }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}
      footer={<><button className="btn btn-ghost" onClick={onCancel}>Cancel</button><button className={`btn ${tone === 'danger' ? 'bg-bad text-white hover:opacity-90' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy && <Spinner />}{confirmLabel}</button></>}>
      <p className="text-[0.95rem] leading-relaxed text-ink-2">{message}</p>
    </Modal>
  );
}

export function Tabs({ value, onChange, options, className = '' }) {
  return (
    <div className={`no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-surface-2 p-1 ${className}`} role="tablist">
      {options.map(option => (
        <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold transition-colors ${value === option.value ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink-3 hover:text-ink'}`}>
          {option.icon && <Icon name={option.icon} size={14} />}{option.label}
          {option.count != null && <span className={`rounded-full px-1.5 text-[0.68rem] tnum ${value === option.value ? 'bg-accent-soft text-accent' : 'bg-surface-3'}`}>{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ name, src, size = 36, className = '' }) {
  const letters = String(name || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  if (src) return <img src={src} alt="" width={size} height={size} className={`flex-none rounded-full object-cover ${className}`} style={{ width: size, height: size }} />;
  // A stable colour per name.
  const hue = [...String(name || '')].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 360;
  return (
    <span className={`grid flex-none place-items-center rounded-full font-display text-[0.75rem] font-extrabold text-white ${className}`}
      style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hue} 55% 42%), hsl(${(hue + 40) % 360} 60% 32%))` }} aria-hidden="true">{letters}</span>
  );
}
