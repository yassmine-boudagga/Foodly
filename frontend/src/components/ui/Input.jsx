import { useId } from 'react'

export const fieldClass = 'w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none transition placeholder:text-muted/80 focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted'

export function Input({ label, hint, error, id, className = '', ...props }) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div className="grid gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`${fieldClass} h-11 ${error ? 'border-red-400' : ''} ${className}`}
        {...props}
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!error && hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  )
}

export function TextArea({ label, hint, error, id, className = '', ...props }) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div className="grid gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        className={`${fieldClass} min-h-24 py-2.5 ${error ? 'border-red-400' : ''} ${className}`}
        {...props}
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!error && hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  )
}
