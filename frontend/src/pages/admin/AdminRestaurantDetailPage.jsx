import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, messageFrom, readAccessToken } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input, TextArea } from '../../components/ui/Input'
import { PageState } from '../../components/ui/PageState'
import { useToast } from '../../components/ui/useToast'
import { MODE_LABELS, creditsLabel, formatDate } from '../../labels'
import { ActivityList } from './ActivityList'
import { AdminFrame, AdminOnly } from './AdminOnly'
import { StatusControl } from './StatusControl'

export default function AdminRestaurantDetailPage() {
  return (
    <AdminOnly>
      <Detail />
    </AdminOnly>
  )
}

function Detail() {
  const { restaurantId } = useParams()
  const toast = useToast()
  const [detail, setDetail] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [amount, setAmount] = useState('5')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api(`/v1/admin/restaurants/${restaurantId}`, { token: readAccessToken() })
      .then((body) => {
        if (cancelled) return
        setDetail(body)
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
  }, [restaurantId, attempt])

  async function grant(event) {
    event.preventDefault()
    setSaving(true)
    try {
      await api(`/v1/admin/restaurants/${restaurantId}/credits`, {
        method: 'POST',
        token: readAccessToken(),
        body: { amount: Number(amount), note: note.trim() },
      })
      setNote('')
      toast.success('Crédits mis à jour.')
      setStatus('loading')
      setAttempt((value) => value + 1)
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminFrame title="Restaurant" description="Historique et ajustement du solde partagé.">
      <PageState status={status} error={error} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>
        {detail && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="grid gap-4">
              <Card className="p-5">
                <h2 className="m-0 text-lg font-bold">{detail.restaurant.name}</h2>
                <p className="mt-1 text-sm text-muted">{detail.restaurant.address || 'Adresse non renseignée'}</p>
                <p className="text-sm text-muted">{detail.restaurant.phone || 'Téléphone non renseigné'}</p>
                <p className="mt-3 text-sm font-semibold">Solde : {creditsLabel(detail.restaurant.balance)}</p>
                <StatusControl
                  status={detail.restaurant.status}
                  path={`/v1/admin/restaurants/${restaurantId}/status`}
                  confirmText="Suspendre ce restaurant ? Son équipe pourra le consulter, mais plus rien créer ni modifier."
                  onChanged={() => setAttempt((value) => value + 1)}
                  locked={Boolean(detail.restaurant.deleted_at)}
                />
              </Card>
              <Card className="p-5">
                <h2 className="m-0 text-base font-bold">Membres</h2>
                <ul className="mt-3 grid gap-1 text-sm">
                  {detail.members.map((member) => (
                    <li key={member.user_id}>{member.email} · {member.role}</li>
                  ))}
                </ul>
              </Card>
              <Card className="overflow-hidden">
                <h2 className="m-0 px-5 pt-5 text-base font-bold">Générations</h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-line">
                      {detail.generations.map((row) => (
                        <tr key={row.id}>
                          <td className="px-5 py-3">{MODE_LABELS[row.mode] || row.mode}</td>
                          <td className="px-5 py-3">{row.status}</td>
                          <td className="px-5 py-3">{creditsLabel(row.cost_credits)}</td>
                          <td className="px-5 py-3 text-muted">{formatDate(row.created_at)}</td>
                        </tr>
                      ))}
                      {detail.generations.length === 0 && (
                        <tr><td className="px-5 py-4 text-muted">Aucune génération.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card className="p-5">
                <h2 className="m-0 mb-3 text-base font-bold">Activité</h2>
                <ActivityList items={detail.activity} />
              </Card>
            </div>
            <Card className="h-fit p-5">
              <h2 className="m-0 text-base font-bold">Donner des crédits</h2>
              <p className="mt-1 text-sm text-muted">Un montant négatif retire des crédits, sans descendre sous zéro.</p>
              <form className="mt-4 grid gap-3" onSubmit={grant}>
                <Input
                  label="Montant"
                  type="number"
                  required
                  min={-10000}
                  max={10000}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <TextArea
                  label="Note"
                  required
                  maxLength={300}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
                <Button type="submit" loading={saving}>Donner des crédits</Button>
              </form>
            </Card>
          </div>
        )}
      </PageState>
    </AdminFrame>
  )
}
