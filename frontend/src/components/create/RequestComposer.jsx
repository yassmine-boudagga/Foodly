import { useId, useState } from 'react'
import { Check, Lightbulb, Plus, ShieldCheck, WandSparkles, X } from 'lucide-react'
import { REQUEST_IDEAS, REQUEST_LIMIT, addIdea, removeIdea } from './requestIdeas'

const PLACEHOLDERS = {
  enhancer: 'Ex. retirez les tasses autour de l’assiette et réchauffez un peu la lumière…',
  custom: 'Ex. ambiance de Noël, tons rouge et or, avec une nappe à carreaux…',
  premium: 'Ex. éclairage aux bougies, verres en cristal, ambiance noir et or…',
}

/** The owner's optional request: free text plus combinable inspiration chips. */
export function RequestComposer({ mode, value, onChange }) {
  const inputId = useId()
  const hintId = useId()
  const groups = REQUEST_IDEAS[mode] ?? []
  const [groupId, setGroupId] = useState(groups[0]?.id)
  const group = groups.find((item) => item.id === groupId) ?? groups[0]
  const length = value.length
  const counterTone = length >= REQUEST_LIMIT ? 'text-red-600' : length > REQUEST_LIMIT - 40 ? 'text-amber-600' : 'text-muted'

  function toggle(idea) {
    onChange(value.includes(idea) ? removeIdea(value, idea) : addIdea(value, idea))
  }

  return (
    <section>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
          <WandSparkles className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-base font-bold">
              <label htmlFor={inputId}>Votre demande</label>
            </h2>
            <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">Optionnel</span>
          </div>
          <p id={hintId} className="mt-0.5 text-sm text-muted">
            Ce que vous voulez de précis. Votre demande passe avant le style par défaut du mode.
          </p>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-white transition focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
        <textarea
          id={inputId}
          aria-describedby={hintId}
          value={value}
          maxLength={REQUEST_LIMIT}
          rows={3}
          placeholder={PLACEHOLDERS[mode]}
          onChange={(event) => onChange(event.target.value)}
          className="block min-h-24 w-full resize-y border-0 bg-transparent px-4 py-3 text-sm text-ink outline-none placeholder:text-muted/80"
        />
        <div className="flex items-center justify-between gap-3 border-t border-line bg-canvas/60 px-4 py-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="truncate">Le plat lui-même n’est jamais modifié.</span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className={`text-xs tabular-nums ${counterTone}`} aria-live="polite">
              {length}/{REQUEST_LIMIT}
            </span>
            {length > 0 && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-semibold text-muted hover:bg-white hover:text-ink"
              >
                <X className="size-3.5" aria-hidden="true" /> Effacer
              </button>
            )}
          </span>
        </div>
      </div>

      {groups.length > 0 && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Idées</span>
            <div className="flex gap-1 rounded-xl bg-canvas p-1" role="tablist" aria-label="Catégories d’idées">
              {groups.map((item) => {
                const selected = item.id === group.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setGroupId(item.id)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      selected ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="tabpanel" aria-label={group.label}>
            {group.ideas.map((idea) => {
              const added = value.includes(idea)
              const noRoom = !added && addIdea(value, idea).length > REQUEST_LIMIT
              return (
                <button
                  key={idea}
                  type="button"
                  aria-pressed={added}
                  disabled={noRoom}
                  title={noRoom ? 'Plus assez de place dans la demande' : undefined}
                  onClick={() => toggle(idea)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    added
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-line text-muted hover:border-accent/50 hover:text-accent'
                  }`}
                >
                  {added ? <Check className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
                  {idea}
                </button>
              )
            })}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
            <Lightbulb className="mt-px size-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            Cliquez pour ajouter ou retirer une idée, puis complétez librement. Soyez précis : couleurs,
            lumière, objets, ambiance.
          </p>
        </div>
      )}
    </section>
  )
}
