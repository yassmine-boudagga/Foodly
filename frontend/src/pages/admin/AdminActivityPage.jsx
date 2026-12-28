import { useEffect, useState } from 'react'
import { api, messageFrom, readAccessToken } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageState } from '../../components/ui/PageState'
import { fieldClass } from '../../components/ui/Input'
import { ActivityList } from './ActivityList'
import { AdminFrame, AdminOnly } from './AdminOnly'
import { Pager } from './AdminUsersPage'

const FILTERS = {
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

export default function AdminActivityPage() {
  return (
    <AdminOnly>
      <Feed />
    </AdminOnly>
  )
}

function Feed() {
  const [action, setAction] = useState('')
  const [applied, setApplied] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({ limit: '50', offset: String(offset) })
    if (applied) params.set('action', applied)
    api(`/v1/admin/activity?${params}`, { token: readAccessToken() })
      .then((body) => {
        if (!cancelled) {
          setPage(body)
          setStatus('ready')
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(messageFrom(requestError))
          setStatus('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [applied, offset])

  return (
    <AdminFrame title="Activité" description="Le journal des actions sur la plateforme.">
      <form
        className="mb-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          setOffset(0)
          setApplied(action)
          setStatus('loading')
        }}
      >
        <select
          className={`${fieldClass} h-11 sm:max-w-xs`}
          aria-label="Filtrer par action"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value="">Toutes les actions</option>
          {Object.entries(FILTERS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <Button type="submit">Filtrer</Button>
      </form>
      <PageState status={status} error={error} onRetry={() => setApplied((current) => current)}>
        {page && (
          <Card className="p-5">
            <ActivityList items={page.items} />
            <Pager page={page} onOffset={setOffset} />
          </Card>
        )}
      </PageState>
    </AdminFrame>
  )
}
