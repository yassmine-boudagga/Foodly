export function ReferenceGrid({ label, options, value, onChange, onUpload, uploading }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{label}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {options.map((option) => {
          const selected = value?.id === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : option)}
              className={`overflow-hidden rounded-xl border text-left ${
                selected ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:border-accent/40'
              }`}
            >
              <img src={option.previewUrl} alt="" className="h-20 w-full object-cover" />
              <span className="block px-2 py-2 text-xs font-semibold">{option.label}</span>
            </button>
          )
        })}
        <label className="grid min-h-28 cursor-pointer place-items-center rounded-xl border border-dashed border-line px-3 text-center text-xs font-semibold text-accent hover:border-accent">
          {uploading ? 'Envoi…' : 'Importer la mienne'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) onUpload(file)
            }}
          />
        </label>
      </div>
    </div>
  )
}
