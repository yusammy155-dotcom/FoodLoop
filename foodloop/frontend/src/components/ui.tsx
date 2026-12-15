import { ReactNode, ButtonHTMLAttributes, useEffect } from 'react'

/* ===== Card ===== */
export function Card({ children, hover = true, className = '' }: {
  children: ReactNode; hover?: boolean; className?: string
}) {
  return <div className={`fc-card ${hover ? 'fc-card--hover' : ''} ${className}`}>{children}</div>
}

/* ===== Button ===== */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'sage'
  size?: 'md' | 'sm'
}
export function Button({ variant = 'primary', size = 'md', className = '', ...rest }: BtnProps) {
  const cls = [
    'fc-btn',
    variant === 'ghost' ? 'fc-btn--ghost' : '',
    variant === 'sage' ? 'fc-btn--sage' : '',
    size === 'sm' ? 'fc-btn--sm' : '',
    className,
  ].filter(Boolean).join(' ')
  return <button className={cls} {...rest} />
}

/* ===== Tag ===== */
export function Tag({ children, tone = 'default', className = '' }: {
  children: ReactNode; tone?: 'default' | 'warn' | 'danger' | 'muted' | 'peach' | 'blue'; className?: string
}) {
  const toneCls = tone === 'default' ? '' : `fc-tag--${tone}`
  return <span className={`fc-tag ${toneCls} ${className}`}>{children}</span>
}

/* ===== Modal ===== */
export function Modal({ open, title, children, onClose, footer }: {
  open: boolean; title: string; children: ReactNode; onClose: () => void; footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fc-modal-mask" onClick={onClose}>
      <div className="fc-modal" onClick={e => e.stopPropagation()}>
        <h3>{title}</h3>
        <div>{children}</div>
        {footer && <div className="fc-modal__actions">{footer}</div>}
      </div>
    </div>
  )
}

/* ===== Toast ===== */
export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1800)
    return () => clearTimeout(t)
  }, [message, onDone])
  return <div className="fc-toast">{message}</div>
}
