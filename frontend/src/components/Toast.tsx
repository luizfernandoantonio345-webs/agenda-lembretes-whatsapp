import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

type Toast = { id: number; msg: string; tom?: 'ok' | 'error'; acao?: { label: string; onClick: () => void }; ms?: number }
type Ctx = (t: Omit<Toast, 'id'>) => void

const ToastCtx = createContext<Ctx>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const seq = useRef(0)

  const remover = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), [])
  const show = useCallback<Ctx>(
    (t) => {
      const id = ++seq.current
      setItems((xs) => [...xs.slice(-2), { ...t, id }])
      setTimeout(() => remover(id), t.ms ?? (t.acao ? 5000 : 2800))
    },
    [remover],
  )

  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.tom === 'error' ? ' toast--error' : ''}`}>
            {t.tom === 'ok' && <Icon name="check" size={18} stroke={2.6} />}
            {t.tom === 'error' && <Icon name="alert" size={18} />}
            <span className="toast__msg">{t.msg}</span>
            {t.acao && (
              <button
                className="toast__action"
                onClick={() => {
                  t.acao!.onClick()
                  remover(t.id)
                }}
              >
                {t.acao.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
