import { formatDate } from '../../labels'

const ACTIONS = {
  'user.signup': 'Inscription',
  'user.login': 'Connexion',
  'user.suspend': 'Compte suspendu',
  'user.reactivate': 'Compte réactivé',
  'restaurant.create': 'Restaurant créé',
  'restaurant.update': 'Restaurant modifié',
  'restaurant.delete': 'Restaurant supprimé',
  'restaurant.suspend': 'Restaurant suspendu',
  'restaurant.reactivate': 'Restaurant réactivé',
  'asset.upload': 'Photo importée',
  'asset.delete': 'Photo supprimée',
  'generation.succeeded': 'Visuel généré',
  'generation.failed': 'Génération échouée',
  'credit.grant': 'Crédits mis à jour',
  'pricing.update': 'Tarif modifié',
}

function actionLabel(action) {
  return ACTIONS[action] || action
}

export function ActivityList({ items }) {
  if (!items?.length) return <p className="text-sm text-muted">Aucune activité.</p>
  return (
    <ul className="grid gap-3">
      {items.map((item) => (
        <li key={item.id} className="border-b border-line pb-3 last:border-0">
          <p className="text-sm font-semibold">{actionLabel(item.action)}</p>
          <p className="text-xs text-muted">{formatDate(item.created_at)}</p>
          {item.metadata && Object.keys(item.metadata).length > 0 && (
            <p className="mt-1 text-xs text-muted">{summarize(item.metadata)}</p>
          )}
        </li>
      ))}
    </ul>
  )
}

function summarize(metadata) {
  return Object.entries(metadata)
    .map(([key, value]) => `${key} : ${typeof value === 'object' ? JSON.stringify(value) : value}`)
    .join(' · ')
}
