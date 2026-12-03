import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import {
  Component, forwardRef, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type ErrorInfo, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { springs } from '@/animations/presets';
import { useT } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { useCurrency } from '@/store/restaurant';
import { useToasts } from '@/store/toast';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export { cn, Icon };
export type { IconName };

// ── Button ─────────────────────────────────────────────────────────────────────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:brightness-110 active:brightness-95 shadow-[0_6px_20px_-8px_var(--brand)]',
  secondary: 'bg-ink text-bg hover:opacity-90',
  ghost: 'bg-transparent text-ink hover:bg-surface-2',
  outline: 'border border-line bg-surface text-ink hover:border-ink/40',
  danger: 'bg-danger text-white hover:brightness-110',
};
const sizes: Record<Size, string> = { sm: 'h-9 px-3 text-sm gap-1.5', md: 'h-11 px-4 text-[15px] gap-2', lg: 'h-14 px-6 text-base gap-2.5' };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: IconName;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-[var(--radius-brand)] font-semibold transition-[filter,background,opacity,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 select-none',
        variants[variant], sizes[size], block && 'w-full', className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={size === 'lg' ? 20 : 16} /> : icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children}
    </button>
  );
});

export function IconButton({ icon, label, className, size = 40, ...rest }: { icon: IconName; label: string; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button aria-label={label} title={label} className={cn('inline-flex shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-surface-2 disabled:opacity-40', className)} style={{ width: size, height: size }} {...rest}>
      <Icon name={icon} size={Math.round(size * 0.48)} />
    </button>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={cn('animate-spin', className)} role="status" aria-label="Loading">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// ── Form controls ──────────────────────────────────────────────────────────────────────
interface FieldProps { label?: string; error?: string; hint?: string }

function Field({ id, label, error, hint, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>}
      {children}
      {error ? <p id={`${id}-err`} className="text-sm text-danger" role="alert">{error}</p> : hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

const controlCls = 'w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] text-ink placeholder:text-muted/70 transition focus:border-brand focus:outline-none focus:ring-4 focus:ring-[color-mix(in_oklab,var(--brand)_18%,transparent)] aria-[invalid=true]:border-danger';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldProps>(function Input({ label, error, hint, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field id={fid} label={label} error={error} hint={hint}>
      <input ref={ref} id={fid} aria-invalid={!!error} aria-describedby={error ? `${fid}-err` : undefined} className={cn(controlCls, 'h-11', className)} {...rest} />
    </Field>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps>(function Textarea({ label, error, hint, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field id={fid} label={label} error={error} hint={hint}>
      <textarea ref={ref} id={fid} aria-invalid={!!error} className={cn(controlCls, 'min-h-24 py-2.5', className)} {...rest} />
    </Field>
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & FieldProps>(function Select({ label, error, hint, className, id, children, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field id={fid} label={label} error={error} hint={hint}>
      <select ref={ref} id={fid} aria-invalid={!!error} className={cn(controlCls, 'h-11 pe-8', className)} {...rest}>{children}</select>
    </Field>
  );
});

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-3 text-sm', disabled && 'opacity-50')}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative h-6 w-11 rounded-full transition', checked ? 'bg-brand' : 'bg-line')}>
        <motion.span layout transition={springs.snappy} className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', checked ? 'end-0.5' : 'start-0.5')} />
      </button>
      <span>{label}</span>
    </label>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4.5 accent-[var(--brand)]" />
      <span>{label}</span>
    </label>
  );
}

// ── Display ────────────────────────────────────────────────────────────────────────────
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'brand' | 'success' | 'danger' | 'warning' | 'dark'; className?: string }) {
  const tones = {
    neutral: 'bg-surface-2 text-ink',
    brand: 'bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-brand',
    success: 'bg-[color-mix(in_oklab,var(--success)_15%,transparent)] text-success',
    danger: 'bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger',
    warning: 'bg-[color-mix(in_oklab,var(--warning)_16%,transparent)] text-warning',
    dark: 'bg-ink text-bg',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{children}</span>;
}

export function Card({ children, className, as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' | 'li' }) {
  return <As className={cn('rounded-[calc(var(--radius-brand)+4px)] border border-line bg-surface shadow-card', className)}>{children}</As>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-surface-2', className)} aria-hidden="true" />;
}

export function EmptyState({ icon = 'bag', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="grid size-16 place-items-center rounded-full bg-surface-2 text-brand"><Icon name={icon} size={28} /></div>
      <h3 className="text-lg font-bold">{title}</h3>
      {text && <p className="max-w-sm text-muted">{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-8 text-center">
      <Icon name="alert" className="text-danger" size={28} />
      <p className="max-w-md text-muted">{message}</p>
      {onRetry && <Button variant="outline" icon="rotateCcw" onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}

/** Animated money value — counts between amounts instead of jumping. */
export function Price({ value, className, currency }: { value: number; className?: string; currency?: string }) {
  const fallback = useCurrency();
  const cur = currency ?? fallback;
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => formatMoney(Math.round(v), cur));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.45, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, mv, reduce]);
  return <motion.span className={cn('tabular', className)} aria-live="polite">{text}</motion.span>;
}

export function QuantityStepper({ value, min = 0, max, onChange, label, size = 'md', disabled }: { value: number; min?: number; max: number; onChange: (v: number) => void; label: string; size?: 'sm' | 'md'; disabled?: boolean }) {
  const s = size === 'sm' ? 30 : 36;
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface p-0.5" role="group" aria-label={label}>
      <IconButton icon="minus" label={`− ${label}`} size={s} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} />
      <span className="min-w-6 text-center text-sm font-bold tabular" aria-live="polite">{value}</span>
      <IconButton icon="plus" label={`+ ${label}`} size={s} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} />
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; className?: string }) {
  const id = useId();
  return (
    <div role="tablist" className={cn('relative flex gap-1 overflow-x-auto rounded-full bg-surface-2 p-1 scrollbar-none', className)}>
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)}
          className={cn('relative z-10 shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors', value === it.value ? 'text-ink' : 'text-muted hover:text-ink')}>
          {value === it.value && <motion.span layoutId={`tab-${id}`} transition={springs.snappy} className="absolute inset-0 -z-10 rounded-full bg-surface shadow-card" />}
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ── Overlays ───────────────────────────────────────────────────────────────────────────
function useFocusTrap(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [];
    window.setTimeout(() => focusables()[0]?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const list = Array.from(focusables());
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [open, onClose]);
  return ref;
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const ref = useFocusTrap(open, onClose);
  const t = useT();
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <motion.div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title}
            initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} transition={springs.soft}
            className={cn('relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-3xl bg-surface shadow-float', widths[size])}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-lg font-bold">{title}</h2>
              <IconButton icon="x" label={t('common.close')} onClick={onClose} />
            </div>
            <div className="overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Side drawer on desktop, bottom sheet on mobile. */
export function Drawer({ open, onClose, title, children, footer, side = 'end' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; side?: 'end' | 'bottom' }) {
  const ref = useFocusTrap(open, onClose);
  const t = useT();
  const rtl = document.documentElement.dir === 'rtl';
  const fromX = (rtl ? -1 : 1) * 420;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside ref={ref} role="dialog" aria-modal="true" aria-label={title}
            initial={side === 'bottom' ? { y: '100%' } : { x: fromX }} animate={side === 'bottom' ? { y: 0 } : { x: 0 }} exit={side === 'bottom' ? { y: '100%' } : { x: fromX }}
            transition={springs.soft}
            className={cn('absolute flex flex-col bg-surface shadow-float',
              side === 'bottom' ? 'inset-x-0 bottom-0 max-h-[88vh] rounded-t-3xl' : 'inset-y-0 end-0 w-full max-w-md')}>
            {side === 'bottom' && <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />}
            <div className="flex items-center justify-between px-5 py-4">
              <h2 className="text-lg font-bold">{title}</h2>
              <IconButton icon="x" label={t('common.close')} onClick={onClose} />
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
            {footer && <div className="border-t border-line px-5 py-4 safe-bottom">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onClose, danger }: { open: boolean; title: string; message: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button></>}>
      <p className="text-muted">{message}</p>
    </Modal>
  );
}

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 24, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={springs.soft}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-bg shadow-float">
            <Icon name={t.tone === 'success' ? 'check' : t.tone === 'error' ? 'alert' : 'info'} className={t.tone === 'success' ? 'text-[#69db7c]' : t.tone === 'error' ? 'text-[#ff8fab]' : 'text-[#74c0fc]'} />
            <span className="flex-1">{t.message}</span>
            {t.action && <button className="font-bold text-brand" onClick={() => { t.action!.onClick(); dismiss(t.id); }}>{t.action.label}</button>}
            <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="opacity-60 hover:opacity-100"><Icon name="x" size={16} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ── Error boundary ─────────────────────────────────────────────────────────────────────
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Hook point for Sentry or similar (window.__reportError is set by the observability snippet if configured).
    (window as unknown as { __reportError?: (e: Error, i: ErrorInfo) => void }).__reportError?.(error, info);
    console.error(error, info);
  }

  render() {
    if (this.state.error) {
      return this.props.fallback ?? (
        <div className="mx-auto max-w-lg p-8">
          <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-8 text-center">
            <Icon name="alert" className="text-danger" size={28} />
            <p className="font-semibold">Something went wrong in this section.</p>
            <Button variant="outline" icon="rotateCcw" onClick={() => this.setState({ error: null })}>Try again</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}
