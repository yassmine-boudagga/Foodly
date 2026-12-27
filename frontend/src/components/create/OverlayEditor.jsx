import { useId } from 'react'
import { Check, ImageIcon, MapPin, Megaphone, MousePointerClick, Phone, Store, Type } from 'lucide-react'
import { fieldClass } from '../ui/Input'
import { Toggle } from '../ui/Toggle'
import { CTA_PRESETS } from './overlay'

function Row({ icon: Icon, label, hint, checked, onToggle, disabled = false, children }) {
  const id = useId()
  return (
    <div className={`p-4 transition ${checked ? 'bg-accent/[0.03]' : ''}`}>
      <div className="flex items-center gap-3">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${checked ? 'bg-accent/10 text-accent' : 'bg-canvas text-muted'}`}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <label htmlFor={id} className={`min-w-0 flex-1 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
          <span className="block text-sm font-semibold text-ink">{label}</span>
          {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
        </label>
        <button
          id={id}
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={label}
          disabled={disabled}
          onClick={() => onToggle(!checked)}
          className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition disabled:cursor-not-allowed disabled:opacity-50 ${
            checked ? 'border-accent bg-accent text-white' : 'border-line bg-white hover:border-accent/60'
          }`}
        >
          {checked ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : null}
        </button>
      </div>
      {checked && children ? <div className="mt-3 pl-12">{children}</div> : null}
    </div>
  )
}

function Field({ value, onChange, maxLength, placeholder, label, multiline = false }) {
  const Tag = multiline ? 'textarea' : 'input'
  return (
    <div className="grid gap-1">
      <Tag
        aria-label={label}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={`${fieldClass} ${multiline ? 'min-h-20 py-2.5' : 'h-10'}`}
      />
      <span className="text-right text-[11px] text-muted">{value.length}/{maxLength}</span>
    </div>
  )
}

export function OverlayEditor({ overlay, onChange, restaurant, mode }) {
  const hasLogo = Boolean(restaurant.logo_asset_id)
  const set = (key, patch) => onChange({ ...overlay, [key]: { ...overlay[key], ...patch } })
  const customCta = !CTA_PRESETS.includes(overlay.cta.value)

  return (
    <section className="border-t border-line pt-6">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
          <Type className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <Toggle
            checked={overlay.enabled}
            onChange={(enabled) => onChange({ ...overlay, enabled })}
            label="Texte et logo sur le visuel"
            description={
              overlay.enabled
                ? mode === 'enhancer'
                  ? 'La photo retouchée reste identique : le texte est posé par-dessus. Cochez uniquement ce que vous voulez voir écrit.'
                  : 'Cochez uniquement ce que vous voulez voir écrit. Les textes sont modifiables pour ce visuel.'
                : 'Désactivé : une image seule, sans texte, logo ni bouton.'
            }
          />
        </div>
      </div>

      {overlay.enabled && (
        <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          <Row icon={Store} label="Nom du restaurant" checked={overlay.name.on} onToggle={(on) => set('name', { on })}>
            <Field
              label="Nom du restaurant"
              value={overlay.name.value}
              maxLength={120}
              placeholder="Nom affiché sur le visuel"
              onChange={(value) => set('name', { value })}
            />
          </Row>

          <Row
            icon={Megaphone}
            label="Message promotionnel"
            hint="Le texte le plus visible, ex. une offre du jour."
            checked={overlay.promo.on}
            onToggle={(on) => set('promo', { on })}
          >
            <Field
              label="Message promotionnel"
              multiline
              value={overlay.promo.value}
              maxLength={160}
              placeholder="20% de réduction aujourd’hui !"
              onChange={(value) => set('promo', { value })}
            />
          </Row>

          <Row
            icon={MousePointerClick}
            label="Bouton d’action (CTA)"
            hint="Un court appel à l’action, affiché comme un bouton."
            checked={overlay.cta.on}
            onToggle={(on) => set('cta', { on })}
          >
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Bouton d’action">
              {CTA_PRESETS.map((item) => {
                const selected = overlay.cta.value === item
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => set('cta', { value: item })}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selected ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:border-accent/50 hover:text-accent'
                    }`}
                  >
                    {item}
                  </button>
                )
              })}
              <button
                type="button"
                role="radio"
                aria-checked={customCta}
                onClick={() => set('cta', { value: customCta ? overlay.cta.value : '' })}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  customCta ? 'border-accent bg-accent text-white' : 'border-dashed border-line text-muted hover:border-accent/50 hover:text-accent'
                }`}
              >
                Personnalisé…
              </button>
            </div>
            {customCta && (
              <div className="mt-3">
                <Field
                  label="Bouton d’action personnalisé"
                  value={overlay.cta.value}
                  maxLength={80}
                  placeholder="Ex. Livraison offerte ce soir"
                  onChange={(value) => set('cta', { value })}
                />
              </div>
            )}
          </Row>

          <Row icon={MapPin} label="Adresse" checked={overlay.address.on} onToggle={(on) => set('address', { on })}>
            <Field
              label="Adresse"
              value={overlay.address.value}
              maxLength={200}
              placeholder="12 rue de la Paix, Tunis"
              onChange={(value) => set('address', { value })}
            />
          </Row>

          <Row icon={Phone} label="Téléphone" checked={overlay.phone.on} onToggle={(on) => set('phone', { on })}>
            <Field
              label="Téléphone"
              value={overlay.phone.value}
              maxLength={40}
              placeholder="+216 00 000 000"
              onChange={(value) => set('phone', { value })}
            />
          </Row>

          <Row
            icon={ImageIcon}
            label="Logo du restaurant"
            hint={hasLogo ? 'Intégré discrètement dans un coin.' : 'Aucun logo : ajoutez-en un dans Mes restaurants.'}
            checked={hasLogo && overlay.logo.on}
            disabled={!hasLogo}
            onToggle={(on) => set('logo', { on })}
          />
        </div>
      )}
    </section>
  )
}
