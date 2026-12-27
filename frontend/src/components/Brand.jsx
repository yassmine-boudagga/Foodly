export function FoodlyMark({ className = 'size-9' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl bg-accent text-white ${className}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="size-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 37a15 15 0 0 1 30 0" />
        <path d="M14 40h36" />
        <path d="M18 44c2.5 5 7 8 14 8s11.5-3 14-8" />
        <path d="M32 22v-3" />
        <circle cx="32" cy="15" r="2" fill="currentColor" stroke="none" />
        <path d="M50 12v10m-5-5h10m-8.5-3.5 7 7m0-7-7 7" stroke="#ffe18a" />
      </svg>
    </span>
  )
}
