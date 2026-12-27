import { useEffect, useState } from 'react'
import { Plus, Store } from 'lucide-react'
import { api, messageFrom, readAccessToken } from '../api'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Input'
import { PageState } from '../components/ui/PageState'
import RestaurantLogo from '../components/RestaurantLogo'
import { useToast } from '../components/ui/useToast'
import { roleLabel } from '../labels'
import { useSession } from '../useSession'

const EMPTY_FORM = { name: '', address: '', phone: '' }

export default function RestaurantsPage() {
  const { restaurants, restaurant, status, error, reload, chooseRestaurant } = useSession()
  const toast = useToast()
  const [editor, setEditor] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!editor && !pendingDelete) return undefined
    function onKey(event) {
      if (event.key === 'Escape') {
        setEditor(null)
        setPendingDelete(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor, pendingDelete])

  function openCreate() {
    setForm(EMPTY_FORM)
    setFormError('')
    setEditor({ mode: 'create' })
  }

  function openEdit(item) {
    setForm({
      name: item.name,
      address: item.address ?? '',
      phone: item.phone ?? '',
    })
    setFormError('')
    setEditor({ mode: 'edit', id: item.id })
  }

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function save(event) {
    event.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setFormError('Le nom est obligatoire.')
      return
    }
    setSaving(true)
    setFormError('')
    const payload = {
      name,
      address: form.address.trim() || null,
      phone: form.phone.trim() || null,
    }
    try {
      const token = readAccessToken()
      const path = editor.mode === 'create' ? '/v1/restaurants/' : `/v1/restaurants/${editor.id}`
      const method = editor.mode === 'create' ? 'POST' : 'PATCH'
      const saved = await api(path, { method, token, body: payload })
      const list = await reload({ silent: true })
      if (editor.mode === 'create' || !restaurant) chooseRestaurant(saved.id)
      else if (!list.some((item) => item.id === restaurant.id)) chooseRestaurant(saved.id)
      setEditor(null)
      toast.success(editor.mode === 'create' ? 'Restaurant créé.' : 'Restaurant mis à jour.')
    } catch (requestError) {
      setFormError(messageFrom(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await api(`/v1/restaurants/${pendingDelete.id}`, {
        method: 'DELETE',
        token: readAccessToken(),
      })
      const list = await reload({ silent: true })
      if (restaurant?.id === pendingDelete.id) {
        chooseRestaurant(list[0]?.id ?? null)
      }
      setPendingDelete(null)
      toast.success('Restaurant supprimé.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setDeleting(false)
    }
  }

  const pageStatus = status === 'ready' && restaurants.length === 0 ? 'empty' : status
  const editingRestaurant = editor?.mode === 'edit'
    ? restaurants.find((item) => item.id === editor.id)
    : null

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-2xl font-extrabold tracking-tight">Mes restaurants</h1>
          <p className="mt-1 text-sm text-muted">Les établissements auxquels vous avez accès.</p>
        </div>
        <Button onClick={openCreate}><Plus className="size-4" /> Nouveau restaurant</Button>
      </div>

      <PageState
        status={pageStatus}
        error={error}
        onRetry={() => reload()}
        empty={(
          <Card>
            <EmptyState
              icon={<Store className="size-6" />}
              title="Aucun restaurant"
              description="Créez le premier établissement pour préparer vos visuels."
              action={<Button onClick={openCreate}>Créer un restaurant</Button>}
            />
          </Card>
        )}
      >
        <ul className="grid gap-4">
          {restaurants.map((item) => (
            <li key={item.id}>
              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <RestaurantLogo restaurant={item} className="size-12 rounded-xl" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="m-0 text-lg font-bold">{item.name}</h2>
                        {item.id === restaurant?.id && (
                          <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">Actif</span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted">{item.address || 'Adresse non renseignée'}</p>
                      <p className="text-sm text-muted">{item.phone || 'Téléphone non renseigné'}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold">
                    {roleLabel(item.my_role)}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {item.id !== restaurant?.id && (
                    <Button variant="secondary" size="sm" onClick={() => chooseRestaurant(item.id)}>
                      Utiliser
                    </Button>
                  )}
                  {item.my_role === 'owner' && (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => openEdit(item)}>Modifier</Button>
                      <Button variant="danger" size="sm" onClick={() => setPendingDelete(item)}>Supprimer</Button>
                    </>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </PageState>

      {editor && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4" role="dialog" aria-modal="true" aria-labelledby="restaurant-form-title">
          <Card className="w-full max-w-md p-6">
            <h2 id="restaurant-form-title" className="m-0 text-lg font-bold">
              {editor.mode === 'create' ? 'Nouveau restaurant' : 'Modifier le restaurant'}
            </h2>
            <form className="mt-5 grid gap-4" onSubmit={save}>
              {editingRestaurant && (
                <div className="flex items-center gap-3">
                  <RestaurantLogo
                    restaurant={editingRestaurant}
                    className="size-16 rounded-xl border border-line bg-white p-2"
                  />
                  <span className="text-sm text-muted">Logo du restaurant</span>
                </div>
              )}
              <Input label="Nom" name="name" value={form.name} onChange={updateField} maxLength={120} required autoFocus />
              <Input label="Adresse" name="address" value={form.address} onChange={updateField} maxLength={255} />
              <Input label="Téléphone" name="phone" value={form.phone} onChange={updateField} maxLength={30} />
              {formError && <p className="text-sm text-red-600" role="alert">{formError}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setEditor(null)}>Annuler</Button>
                <Button type="submit" loading={saving}>{editor.mode === 'create' ? 'Créer' : 'Enregistrer'}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/40 p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md p-6">
            <h2 className="m-0 text-lg font-bold">Supprimer {pendingDelete.name} ?</h2>
            <p className="mt-2 text-sm text-muted">Le restaurant disparaît de votre liste. Cette action est réservée au propriétaire.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPendingDelete(null)}>Annuler</Button>
              <Button variant="danger" loading={deleting} onClick={remove}>Supprimer</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
