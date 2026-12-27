import { useState } from 'react'
import { api, messageFrom, readAccessToken, REFRESH_TOKEN_KEY } from '../api'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import RestaurantLogo from '../components/RestaurantLogo'
import { useToast } from '../components/ui/useToast'
import { useSession } from '../useSession'

const EMPTY_RESTAURANT = { name: '', address: '', phone: '' }

export default function SettingsPage() {
  const session = useSession()
  const key = [
    session.user?.id,
    session.user?.full_name,
    session.restaurant?.id,
    session.restaurant?.name,
    session.restaurant?.address,
    session.restaurant?.phone,
    session.restaurant?.logo_asset_id,
  ].join(':')
  return <SettingsContent key={key} {...session} />
}

function SettingsContent({ user, restaurant, updateUser, updateRestaurant }) {
  const toast = useToast()
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [passwords, setPasswords] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  })
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [restaurantForm, setRestaurantForm] = useState({
    name: restaurant?.name || EMPTY_RESTAURANT.name,
    address: restaurant?.address || EMPTY_RESTAURANT.address,
    phone: restaurant?.phone || EMPTY_RESTAURANT.phone,
  })
  const [restaurantBusy, setRestaurantBusy] = useState(false)
  const [restaurantError, setRestaurantError] = useState('')
  const [logoBusy, setLogoBusy] = useState(false)
  const owner = restaurant?.my_role === 'owner'

  async function saveProfile(event) {
    event.preventDefault()
    setProfileBusy(true)
    setProfileError('')
    try {
      const updated = await api('/v1/auth/me', {
        method: 'PATCH',
        token: readAccessToken(),
        body: { full_name: fullName.trim() || null },
      })
      updateUser(updated)
      toast.success('Votre profil a été mis à jour.')
    } catch (requestError) {
      setProfileError(messageFrom(requestError))
    } finally {
      setProfileBusy(false)
    }
  }

  function updatePasswordField(event) {
    setPasswords((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function changePassword(event) {
    event.preventDefault()
    setPasswordError('')
    if (passwords.new_password !== passwords.confirm_password) {
      setPasswordError('La confirmation ne correspond pas au nouveau mot de passe.')
      return
    }
    setPasswordBusy(true)
    try {
      await api('/v1/auth/change-password', {
        method: 'POST',
        token: readAccessToken(),
        body: {
          ...passwords,
          refresh_token: localStorage.getItem(REFRESH_TOKEN_KEY),
        },
      })
      setPasswords({ current_password: '', new_password: '', confirm_password: '' })
      toast.success('Mot de passe modifié. Les autres sessions ont été révoquées.')
    } catch (requestError) {
      setPasswordError(messageFrom(requestError))
    } finally {
      setPasswordBusy(false)
    }
  }

  function updateRestaurantField(event) {
    setRestaurantForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function saveRestaurant(event) {
    event.preventDefault()
    if (!restaurant) return
    const name = restaurantForm.name.trim()
    if (!name) {
      setRestaurantError('Le nom du restaurant est obligatoire.')
      return
    }
    setRestaurantBusy(true)
    setRestaurantError('')
    try {
      const updated = await api(`/v1/restaurants/${restaurant.id}`, {
        method: 'PATCH',
        token: readAccessToken(),
        body: {
          name,
          address: restaurantForm.address.trim() || null,
          phone: restaurantForm.phone.trim() || null,
        },
      })
      updateRestaurant(updated)
      toast.success('Les informations du restaurant ont été mises à jour.')
    } catch (requestError) {
      setRestaurantError(messageFrom(requestError))
    } finally {
      setRestaurantBusy(false)
    }
  }

  async function changeLogo(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !restaurant) return
    setLogoBusy(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const asset = await api(`/v1/restaurants/${restaurant.id}/assets/`, {
        method: 'POST',
        token: readAccessToken(),
        form,
      })
      const updated = await api(`/v1/restaurants/${restaurant.id}/logo`, {
        method: 'POST',
        token: readAccessToken(),
        body: { asset_id: asset.id },
      })
      updateRestaurant(updated)
      toast.success('Le logo du restaurant a été mis à jour.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setLogoBusy(false)
    }
  }

  async function removeLogo() {
    if (!restaurant) return
    setLogoBusy(true)
    try {
      const updated = await api(`/v1/restaurants/${restaurant.id}/logo`, {
        method: 'POST',
        token: readAccessToken(),
        body: { asset_id: null },
      })
      updateRestaurant(updated)
      toast.success('Le logo du restaurant a été retiré.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setLogoBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="m-0 text-2xl font-extrabold tracking-tight">Paramètres</h1>
        <p className="mt-1 text-sm text-muted">Gérez votre compte et le restaurant sélectionné.</p>
      </div>

      <div className="grid gap-5">
        <Card className="p-5 sm:p-6">
          <h2 className="m-0 text-lg font-bold">Profil</h2>
          <p className="mt-1 text-sm text-muted">Modifiez le nom associé à votre compte.</p>
          <form className="mt-5 grid gap-4 sm:max-w-xl" onSubmit={saveProfile}>
            <Input
              label="Nom complet"
              name="full_name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              maxLength={120}
              disabled={!user || profileBusy}
            />
            <Input label="Adresse e-mail" value={user?.email || ''} readOnly disabled />
            {profileError && <p className="text-sm text-red-600" role="alert">{profileError}</p>}
            <div>
              <Button type="submit" loading={profileBusy} disabled={!user}>
                Enregistrer le profil
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="m-0 text-lg font-bold">Sécurité</h2>
          <p className="mt-1 text-sm text-muted">
            Le nouveau mot de passe doit contenir au moins 8 caractères.
          </p>
          <form className="mt-5 grid gap-4 sm:max-w-xl" onSubmit={changePassword}>
            <Input
              label="Mot de passe actuel"
              name="current_password"
              type="password"
              value={passwords.current_password}
              onChange={updatePasswordField}
              autoComplete="current-password"
              maxLength={128}
              required
            />
            <Input
              label="Nouveau mot de passe"
              name="new_password"
              type="password"
              value={passwords.new_password}
              onChange={updatePasswordField}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
            <Input
              label="Confirmer le nouveau mot de passe"
              name="confirm_password"
              type="password"
              value={passwords.confirm_password}
              onChange={updatePasswordField}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
            {passwordError && <p className="text-sm text-red-600" role="alert">{passwordError}</p>}
            <div>
              <Button type="submit" loading={passwordBusy}>Modifier le mot de passe</Button>
            </div>
          </form>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="m-0 text-lg font-bold">Restaurant sélectionné</h2>
          {!restaurant ? (
            <p className="mt-2 text-sm text-muted">Aucun restaurant n’est sélectionné.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted">
                {owner ? 'Informations visibles par votre équipe.' : 'Consultation uniquement pour les membres.'}
              </p>
              <form className="mt-5 grid gap-4 sm:max-w-xl" onSubmit={saveRestaurant}>
                <Input
                  label="Nom"
                  name="name"
                  value={restaurantForm.name}
                  onChange={updateRestaurantField}
                  maxLength={120}
                  required
                  disabled={!owner || restaurantBusy}
                />
                <Input
                  label="Adresse"
                  name="address"
                  value={restaurantForm.address}
                  onChange={updateRestaurantField}
                  maxLength={255}
                  disabled={!owner || restaurantBusy}
                />
                <Input
                  label="Téléphone"
                  name="phone"
                  type="tel"
                  value={restaurantForm.phone}
                  onChange={updateRestaurantField}
                  maxLength={30}
                  disabled={!owner || restaurantBusy}
                />
                <div className="grid gap-2">
                  <span className="text-sm font-medium text-ink">Logo</span>
                  <div className="flex items-center gap-3">
                    <RestaurantLogo
                      restaurant={restaurant}
                      className="size-20 rounded-xl border border-line bg-white p-2"
                    />
                    {!restaurant.logo_asset_id && (
                      <p className="text-sm text-muted">Aucun logo enregistré.</p>
                    )}
                  </div>
                  {owner && (
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-white transition hover:bg-accent-deep has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50">
                        {logoBusy ? 'Envoi…' : 'Choisir un logo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={changeLogo}
                          disabled={logoBusy}
                        />
                      </label>
                      {restaurant.logo_asset_id && (
                        <Button variant="secondary" onClick={removeLogo} loading={logoBusy}>
                          Retirer le logo
                        </Button>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-muted">JPEG, PNG ou WebP, 10 Mo maximum.</p>
                </div>
                {restaurantError && <p className="text-sm text-red-600" role="alert">{restaurantError}</p>}
                {owner && (
                  <div>
                    <Button type="submit" loading={restaurantBusy}>Enregistrer le restaurant</Button>
                  </div>
                )}
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
