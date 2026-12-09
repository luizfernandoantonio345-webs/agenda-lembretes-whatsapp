import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import { iniciais, tomAvatar } from '../lib/format'

// ---------- Button ----------
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'danger-solid'
  size?: 'sm' | 'md' | 'lg'
  block?: boolean
  loading?: boolean
  icon?: IconName
}
export function Button({ variant = 'primary', size = 'md', block, loading, icon, children, className = '', disabled, ...rest }: BtnProps) {
  const cls = ['btn', `btn--${variant}`, size !== 'md' && `btn--${size}`, block && 'btn--block', className].filter(Boolean).join(' ')
  return (
    <button className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="btn__spinner" aria-hidden="true" /> : icon && <Icon name={icon} size={18} stroke={2.2} />}
      {children}
    </button>
  )
}

export function IconButton({ icon, label, bare, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; bare?: boolean }) {
  return (
    <button className={`icon-btn${bare ? ' icon-btn--bare' : ''}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  )
}

// ---------- Pill ----------
export function Pill({ tom, children, dot }: { tom: 'ok' | 'warn' | 'info' | 'danger' | 'muted'; children: ReactNode; dot?: boolean }) {
  const cls = tom === 'muted' ? 'pill' : `pill pill--${tom}`
  return (
    <span className={cls} style={tom === 'muted' ? { background: 'var(--surface-sunken)', color: 'var(--text-muted)' } : undefined}>
      {dot && <span className="pill__dot" />}
      {children}
    </span>
  )
}

// ---------- Avatar ----------
export function Avatar({ nome, seed, size }: { nome: string; seed?: string | number; size?: 'sm' | 'lg' }) {
  return (
    <span className={`avatar avatar--${tomAvatar(seed ?? nome)}${size ? ` avatar--${size}` : ''}`} aria-hidden="true">
      {iniciais(nome)}
    </span>
  )
}

// ---------- Switch ----------
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
      <span className="switch__knob" />
    </button>
  )
}

// ---------- Field ----------
export function Field({
  label,
  hint,
  error,
  prefix,
  suffix,
  children,
}: {
  label: string
  hint?: string
  error?: string | null
  prefix?: ReactNode
  suffix?: ReactNode
  children: (id: string, describedBy?: string) => ReactNode
}) {
  const id = useId()
  const descId = error || hint ? `${id}-d` : undefined
  return (
    <div className="field">
      <label htmlFor={id} className="section-label">
        {label}
      </label>
      <div className={`input-wrap${error ? ' input-wrap--error' : ''}`}>
        {prefix && <span className="input-wrap__affix">{prefix}</span>}
        {children(id, descId)}
        {suffix && <span className="input-wrap__affix">{suffix}</span>}
      </div>
      {error ? (
        <span id={descId} className="field__error" role="alert">
          {error}
        </span>
      ) : (
        hint && (
          <span id={descId} className="field__hint">
            {hint}
          </span>
        )
      )}
    </div>
  )
}

// ---------- Empty ----------
export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon name={icon} size={24} />
      </span>
      <span className="empty__title">{title}</span>
      {text && <span className="empty__text">{text}</span>}
      {action}
    </div>
  )
}

// ---------- Skeleton ----------
export const Skel = ({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) => (
  <div className="skel" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />
)

export function ErroBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <div className="banner banner--danger" role="alert">
      <Icon name="alert" size={18} />
      <div style={{ flex: 1 }}>
        <b>Não deu para carregar</b>
        {msg}
      </div>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry} style={{ color: 'inherit' }}>
          Tentar de novo
        </Button>
      )}
    </div>
  )
}

// ---------- utilitário: foco no primeiro campo ----------
export function useAutoFocus<T extends HTMLElement>(ativo = true) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (ativo) setTimeout(() => ref.current?.focus(), 250)
  }, [ativo])
  return ref
}
