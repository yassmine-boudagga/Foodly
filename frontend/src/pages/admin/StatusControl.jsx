import { useState } from 'react'
import { api, messageFrom, readAccessToken } from '../../api'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { STATUS_LABELS } from '../../labels'

/** Shows the current status and lets an admin suspend or reactivate the target. */
export function StatusControl({ status, path, confirmText, onChanged, locked = false }) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const suspended = status === 'suspended'

  async function toggle() {
    if (!suspended && !window.confirm(confirmText)) return
    setSaving(true)
    try {
      await api(path, {
        method: 'PUT',
        token: readAccessToken(),
        body: { status: suspended ? 'active' : 'suspended' },
      })
      toast.success(suspended ? 'Réactivation enregistrée.' : 'Suspension enregistrée.')
      onChanged()
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <p className="m-0 text-sm font-semibold">Statut : {STATUS_LABELS[status]}</p>
      {!locked && (
        <Button variant={suspended ? 'secondary' : 'danger'} size="sm" loading={saving} onClick={toggle}>
          {suspended ? 'Réactiver' : 'Suspendre'}
        </Button>
      )}
    </div>
  )
}
