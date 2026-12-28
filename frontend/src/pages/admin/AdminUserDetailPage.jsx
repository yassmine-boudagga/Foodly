import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, messageFrom, readAccessToken } from '../../api'
import { Card } from '../../components/ui/Card'
import { PageState } from '../../components/ui/PageState'
import { formatDate } from '../../labels'
import { ActivityList } from './ActivityList'
import { AdminFrame, AdminOnly } from './AdminOnly'
import { StatusControl } from './StatusControl'

export default function AdminUserDetailPage() {
  return (
    <AdminOnly>
      <Detail />
    </AdminOnly>
  )
}

function Detail() {
  const { userId } = useParams()
  const [detail, setDetail] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api(`/v1/admin/users/${userId}`, { token: readAccessToken() })
      .then((body) => {
        if (!cancelled) {
          setDetail(body)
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
  }, [userId, attempt])

  return (
    <AdminFrame title="Utilisateur" description="Compte, restaurants et activité récente.">
      <PageState status={status} error={error} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>
        {detail && (
          <div className="grid gap-4">
            <Card className="p-5">
              <h2 className="m-0 text-lg font-bold">{detail.user.full_name || 'Compte'}</h2>
              <p className="mt-1 text-sm text-muted">{detail.user.email}</p>
              <p className="mt-1 text-sm text-muted">
                {detail.user.is_platform_admin ? 'Admin plateforme' : 'Compte'} · inscrit le {formatDate(detail.user.created_at)}
              </p>
              <StatusControl
                status={detail.user.status}
                path={`/v1/admin/users/${userId}/status`}
                confirmText="Suspendre ce compte ? L’utilisateur perdra immédiatement l’accès à Foodly."
                onChanged={() => setAttempt((value) => value + 1)}
                locked={detail.user.is_platform_admin && detail.user.status === 'active'}
              />
            </Card>
            <Card className="p-5">
              <h2 className="m-0 text-base font-bold">Restaurants</h2>
              <ul className="mt-3 grid gap-2">
                {detail.restaurants.map((restaurant) => (
                  <li key={restaurant.id}>
                    <Link className="font-semibold text-accent" to={`/admin/restaurants/${restaurant.id}`}>
                      {restaurant.name}
                    </Link>
                    <span className="text-sm text-muted"> · {restaurant.role}</span>
                  </li>
                ))}
                {detail.restaurants.length === 0 && <li className="text-sm text-muted">Aucun restaurant.</li>}
              </ul>
            </Card>
            <Card className="p-5">
              <h2 className="m-0 mb-3 text-base font-bold">Activité</h2>
              <ActivityList items={detail.activity} />
            </Card>
          </div>
        )}
      </PageState>
    </AdminFrame>
  )
}
