export function roleLabel(role) {
  if (role === 'owner') return 'Propriétaire'
  if (role === 'member') return 'Membre'
  return ''
}

export function initials(name, email) {
  const source = (name || email || '?').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

export const STATUS_LABELS = { active: 'Actif', suspended: 'Suspendu' }

export const MODE_LABELS = {
  enhancer: 'Enhancer',
  custom: 'Design personnalisé',
  premium: 'Design Premium',
}

export function creditsLabel(count) {
  const value = Number(count)
  if (!Number.isFinite(value)) return '—'
  return `${value} crédit${value === 1 ? '' : 's'}`
}

export function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function formatImageType(type) {
  if (type === 'image/jpeg' || type === 'image/jpg') return 'JPG'
  if (type === 'image/png') return 'PNG'
  if (type === 'image/webp') return 'WEBP'
  return 'Image'
}
