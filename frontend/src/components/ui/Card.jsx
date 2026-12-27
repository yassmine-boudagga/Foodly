export function Card({ className = '', children, ...props }) {
  return (
    <div
      className={`rounded-2xl border border-line bg-white shadow-[0_12px_32px_-20px_rgba(28,34,51,0.45)] ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}
