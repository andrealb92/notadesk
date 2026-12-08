import React, { useEffect, useId } from 'react'
import { ChevronDown, X } from 'lucide-react'

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  disabled,
  ...props
}: ButtonProps): React.ReactElement {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-45 disabled:pointer-events-none cursor-pointer select-none'

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[var(--primary)] text-[var(--primary-fg)] hover:bg-[var(--primary-hover)]',
    secondary:
      'bg-[var(--bg)] text-[var(--fg)] border border-[var(--border-strong)] hover:bg-[var(--bg-muted)]',
    ghost: 'bg-transparent text-[var(--fg-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--fg)]',
    danger: 'bg-red-600 text-white hover:bg-red-700'
  }

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-3.5 text-[13px]',
    lg: 'h-10 px-4 text-sm'
  }

  return <button className={cn(base, variants[variant], sizes[size], className)} disabled={disabled} {...props} />
}

interface FieldProps {
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: React.ReactNode
}

export function Field({ label, hint, error, required, children }: FieldProps): React.ReactElement {
  const autoId = useId()
  const child = React.isValidElement<{ id?: string }>(children) ? children : null
  const inputId = child?.props?.id ?? autoId
  const enhancedChild = child && !child.props.id ? React.cloneElement(child, { id: inputId }) : children

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-[12px] font-medium text-[var(--fg-secondary)]">
          {label}
          {required && <span className="ml-0.5 text-red-500 dark:text-red-400">*</span>}
        </label>
        {hint && <span className="text-[11px] text-[var(--fg-muted)]">{hint}</span>}
      </div>
      {enhancedChild}
      {error && <p className="text-[12px] text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

export const inputClass =
  'w-full h-9 px-3 text-[13px] rounded-lg bg-[var(--bg)] text-[var(--fg)] border border-[var(--border-strong)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] focus:border-transparent transition-shadow'

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>): React.ReactElement {
  return <input className={cn(inputClass, className)} {...props} />
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>): React.ReactElement {
  return (
    <div className="relative">
      <select className={cn(inputClass, 'appearance-none pr-9 cursor-pointer', className)} {...props} />
      <ChevronDown className="w-4 h-4 text-[var(--fg-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
    </div>
  )
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>): React.ReactElement {
  return (
    <textarea
      className={cn(
        'w-full px-3 py-2 text-[13px] rounded-lg bg-[var(--bg)] text-[var(--fg)] border border-[var(--border-strong)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] focus:border-transparent transition-shadow resize-y',
        className
      )}
      {...props}
    />
  )
}

export function Card({
  className,
  children
}: {
  className?: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--border)] bg-[var(--bg)]',
        className
      )}
    >
      {children}
    </div>
  )
}

export function Badge({
  className,
  children
}: {
  className?: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-full border',
        className
      )}
    >
      {children}
    </span>
  )
}

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: React.ReactNode
  maxWidthClass?: string
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg'
}: ModalProps): React.ReactElement | null {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={cn(
          'relative z-10 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] shadow-2xl overflow-hidden',
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--border)]">
          <div>
            <h3 className="text-[15px] font-semibold text-[var(--fg)]">{title}</h3>
            {subtitle && <p className="text-[12px] text-[var(--fg-muted)] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-md text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

interface DrawerProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: React.ReactNode
}

export function Drawer({ open, onClose, title, subtitle, children }: DrawerProps): React.ReactElement | null {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-black/25 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-[460px] h-full bg-[var(--bg)] border-l border-[var(--border-strong)] shadow-2xl flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[var(--border)]">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-[var(--fg)] truncate">{title}</h3>
            {subtitle && <p className="text-[12px] text-[var(--fg-muted)] mt-0.5 tabular-nums">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-md text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
}): React.ReactElement {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="w-11 h-11 rounded-xl bg-[var(--bg-muted)] border border-[var(--border)] flex items-center justify-center text-[var(--fg-muted)] mb-4">
        {icon}
      </div>
      <h3 className="text-[14px] font-medium text-[var(--fg)]">{title}</h3>
      <p className="text-[13px] text-[var(--fg-muted)] mt-1 max-w-sm">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
