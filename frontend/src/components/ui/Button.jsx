import { Spinner } from './Spinner'

const VARIANTS = {
  primary: 'bg-accent text-white shadow-[0_8px_20px_-10px_rgba(91,70,240,0.9)] hover:bg-accent-deep',
  secondary: 'border border-line bg-white text-ink hover:bg-canvas',
  ghost: 'bg-transparent text-muted hover:bg-black/5 hover:text-ink',
  danger: 'border border-red-200 bg-white text-red-600 hover:bg-red-50',
}

const SIZES = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-sm',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  type = 'button',
  disabled,
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}
