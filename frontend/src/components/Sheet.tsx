import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './ui'

/**
 * Bottom sheet acessível:
 * - Esc fecha, toque fora fecha, arrastar pra baixo fecha
 * - trava o scroll do fundo e devolve o foco a quem abriu
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [dy, setDy] = useState(0)
  const start = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    const anterior = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && ref.current) {
        // focus trap simples
        const f = ref.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      anterior?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <>
      <div className="backdrop" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="sheet"
        style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
        onTouchStart={(e) => {
          if ((ref.current?.scrollTop ?? 0) <= 0) start.current = e.touches[0].clientY
        }}
        onTouchMove={(e) => {
          if (start.current == null) return
          setDy(Math.max(0, e.touches[0].clientY - start.current))
        }}
        onTouchEnd={() => {
          if (dy > 110) onClose()
          setDy(0)
          start.current = null
        }}
      >
        <div className="sheet__handle" aria-hidden="true" />
        {children}
      </div>
    </>,
    document.body,
  )
}

/** Confirmação para ações destrutivas. */
export function ConfirmSheet({
  open,
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
  loading,
}: {
  open: boolean
  title: string
  text: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  loading?: boolean
}) {
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <h2 className="sheet__title">{title}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {text}
      </p>
      <div className="stack">
        <Button variant="danger-solid" size="lg" block onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" block onClick={onClose}>
          Voltar
        </Button>
      </div>
    </Sheet>
  )
}
