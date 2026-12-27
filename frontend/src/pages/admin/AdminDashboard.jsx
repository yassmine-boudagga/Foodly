import { useEffect, useState } from 'react'
import { api, messageFrom, readAccessToken } from '../../api'
import { Card } from '../../components/ui/Card'
import { PageState } from '../../components/ui/PageState'
import { creditsLabel } from '../../labels'
import { AdminFrame, AdminOnly } from './AdminOnly'
import { DayChart } from './DayChart'

export default function AdminDashboard() {
  return (
    <AdminOnly>
      <Dashboard />
    </AdminOnly>
  )
}

function Dashboard() {
  const [stats, setStats] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api('/v1/admin/stats', { token: readAccessToken() })
      .then((body) => {
        if (cancelled) return
        setStats(body)
        setStatus('ready')
      })
      .catch((requestError) => {
        if (cancelled) return
        setError(messageFrom(requestError))
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const cards = stats
    ? [
        ['Utilisateurs', stats.users],
        ['Restaurants', stats.restaurants],
        ['Générations', stats.generations_total],
        ['Aujourd’hui', stats.generations_today],
        ['7 derniers jours', stats.generations_last_7_days],
        ['Taux de réussite', `${Math.round(stats.success_rate * 100)} %`],
        ['Crédits offerts', creditsLabel(stats.credits_granted)],
        ['Crédits consommés', creditsLabel(stats.credits_spent)],
      ]
    : []

  return (
    <AdminFrame title="Tableau de bord" description="L’activité de la plateforme sur les 30 derniers jours.">
      <PageState status={status} error={error} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>
        {stats && (
          <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {cards.map(([label, value]) => (
                <Card key={label} className="p-5">
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
                  <p className="mt-2 text-3xl font-extrabold tracking-tight">{value}</p>
                </Card>
              ))}
            </div>
            <Card className="p-5">
              <h2 className="m-0 text-base font-bold">Générations par jour</h2>
              <div className="mt-4">
                <DayChart series={stats.generations_per_day} />
              </div>
            </Card>
          </div>
        )}
      </PageState>
    </AdminFrame>
  )
}
