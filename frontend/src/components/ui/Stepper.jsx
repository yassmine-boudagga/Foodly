import { Check } from 'lucide-react'

export function Stepper({ steps, current }) {
  return (
    <ol className="flex w-full items-center gap-1 sm:gap-2" aria-label="Étapes">
      {steps.map((label, index) => {
        const done = index < current
        const active = index === current
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                active || done ? 'bg-accent text-white' : 'bg-line text-muted'
              }`}
              aria-current={active ? 'step' : undefined}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={`truncate text-xs sm:text-sm ${active ? 'font-semibold text-ink' : 'text-muted'}`}>{label}</span>
          </li>
        )
      })}
    </ol>
  )
}
