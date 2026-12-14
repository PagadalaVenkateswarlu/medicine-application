import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Info, ShieldAlert, X } from 'lucide-react'
import { cn } from './cn'
import { ToastContext } from './ToastContext'
const toastIcons = { success: Check, error: ShieldAlert, info: Info }

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef(new Map())
  const nextId = useRef(0)

  const dismissToast = useCallback((id) => {
    const timer = timers.current.get(id)
    if (timer) globalThis.clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const pushToast = useCallback((message, { kind = 'info', duration = 5000 } = {}) => {
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${nextId.current++}`
    setToasts((current) => [...current, { id, kind, message: String(message) }])
    if (Number.isFinite(duration) && duration > 0) {
      timers.current.set(id, globalThis.setTimeout(() => dismissToast(id), duration))
    }
    return id
  }, [dismissToast])

  useEffect(() => () => {
    timers.current.forEach((timer) => globalThis.clearTimeout(timer))
    timers.current.clear()
  }, [])

  const contextValue = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast])
  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="ui-toast-stack" aria-label="Notifications">
        {toasts.map((toast) => {
          const Icon = toastIcons[toast.kind] || toastIcons.info
          return (
            <div className={cn('ui-toast', `ui-toast-${toast.kind}`)} key={toast.id} role={toast.kind === 'error' ? 'alert' : 'status'} aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}>
              <Icon size={18} aria-hidden="true" />
              <span>{toast.message}</span>
              <button type="button" className="ui-icon-button" aria-label="Dismiss notification" onClick={() => dismissToast(toast.id)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
