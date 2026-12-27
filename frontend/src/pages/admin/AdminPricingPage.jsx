import { useEffect, useState } from 'react'
import { api, messageFrom, readAccessToken } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageState } from '../../components/ui/PageState'
import { useToast } from '../../components/ui/useToast'
import { AdminFrame, AdminOnly } from './AdminOnly'

export default function AdminPricingPage() {
  return (
    <AdminOnly>
      <Pricing />
    </AdminOnly>
  )
}

function Pricing() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [drafts, setDrafts] = useState({})
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    api('/v1/admin/pricing', { token: readAccessToken() })
      .then((body) => {
        if (cancelled) return
        setRows(body)
        setDrafts(Object.fromEntries(body.map((row) => [row.mode, String(row.credits)])))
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

  async function save(mode) {
    const credits = Number(drafts[mode])
    if (!Number.isInteger(credits) || credits < 0 || credits > 100) {
      toast.error('Indiquez un nombre de crédits entre 0 et 100.')
      return
    }
    setSaving(mode)
    try {
      await api(`/v1/admin/pricing/${mode}`, {
        method: 'PUT',
        token: readAccessToken(),
        body: { credits },
      })
      toast.success('Tarif enregistré.')
      setStatus('loading')
      setAttempt((value) => value + 1)
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setSaving('')
    }
  }

  return (
    <AdminFrame title="Tarifs" description="Le coût en crédits de chaque mode. Le changement est immédiat.">
      <PageState status={status} error={error} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>
        <div className="grid gap-3">
          {rows.map((row) => (
            <Card key={row.mode} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="m-0 text-base font-bold">{row.label}</h2>
                <p className="mt-1 text-sm text-muted">Crédits débités à chaque génération.</p>
              </div>
              <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  save(row.mode)
                }}
              >
                <label className="grid gap-1 text-sm font-medium">
                  Crédits
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={drafts[row.mode] ?? ''}
                    onChange={(event) => setDrafts((current) => ({ ...current, [row.mode]: event.target.value }))}
                    className="h-11 w-28 rounded-xl border border-line px-3"
                  />
                </label>
                <Button type="submit" loading={saving === row.mode}>Enregistrer</Button>
              </form>
            </Card>
          ))}
        </div>
      </PageState>
    </AdminFrame>
  )
}
