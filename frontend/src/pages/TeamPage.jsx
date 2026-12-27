import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Check,
  Clock3,
  Copy,
  Crown,
  KeyRound,
  LogOut,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { api, messageFrom, readAccessToken } from '../api'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Input'
import { PageState } from '../components/ui/PageState'
import { useToast } from '../components/ui/useToast'
import { formatDate, initials, roleLabel } from '../labels'
import { useSession } from '../useSession'

function formatCode(value) {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  return raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw
}

export default function TeamPage() {
  const navigate = useNavigate()
  const { user, restaurant, status: sessionStatus, reload } = useSession()
  const toast = useToast()
  const [teamState, setTeamState] = useState(null)
  const [loadVersion, setLoadVersion] = useState(0)
  const [expiry, setExpiry] = useState('5')
  const [issuedCode, setIssuedCode] = useState(null)
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const isOwner = restaurant?.my_role === 'owner'

  useEffect(() => {
    let cancelled = false
    const restaurantId = restaurant?.id
    if (!restaurantId) return undefined
    api(`/v1/restaurants/${restaurantId}/team`, { token: readAccessToken() })
      .then((result) => {
        if (!cancelled) {
          setTeamState({ restaurantId, loadVersion, status: 'ready', team: result, error: '' })
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setTeamState({
            restaurantId,
            loadVersion,
            status: 'error',
            team: null,
            error: messageFrom(requestError),
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [restaurant, sessionStatus, loadVersion])

  useEffect(() => {
    function onNotification(event) {
      if (
        event.detail?.type === 'team.join_requested'
        && event.detail.restaurant_id === restaurant?.id
      ) {
        setLoadVersion((value) => value + 1)
      }
    }
    window.addEventListener('foodly:notification', onNotification)
    return () => window.removeEventListener('foodly:notification', onNotification)
  }, [restaurant?.id])

  const currentTeamState = teamState && teamState.restaurantId === restaurant?.id
    && teamState.loadVersion === loadVersion
    ? teamState
    : null
  const team = currentTeamState?.team
  const activeIssuedCode = issuedCode?.restaurantId === restaurant?.id ? issuedCode : null
  const status = !restaurant && sessionStatus === 'ready'
    ? 'empty'
    : currentTeamState?.status || 'loading'
  const error = currentTeamState?.error || ''

  async function createCode(event) {
    event.preventDefault()
    setBusy('code')
    try {
      const result = await api(`/v1/restaurants/${restaurant.id}/team/join-codes`, {
        method: 'POST',
        token: readAccessToken(),
        body: { expires_in_minutes: Number(expiry) },
      })
      setIssuedCode({ ...result, restaurantId: restaurant.id })
      setTeamState((current) => current && ({
        ...current,
        team: { ...current.team, join_code_expires_at: result.expires_at },
      }))
      toast.success('Code créé. Il expire le délai choisi.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  async function revokeCode() {
    setBusy('code')
    try {
      await api(`/v1/restaurants/${restaurant.id}/team/join-codes`, {
        method: 'DELETE',
        token: readAccessToken(),
      })
      setIssuedCode(null)
      setTeamState((current) => current && ({
        ...current,
        team: { ...current.team, join_code_expires_at: null },
      }))
      toast.success('Le code ne peut plus être utilisé.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  async function copyCode() {
    if (!activeIssuedCode) return
    try {
      await navigator.clipboard.writeText(activeIssuedCode.code)
      toast.success('Code copié.')
    } catch {
      toast.error('Impossible de copier le code automatiquement.')
    }
  }

  async function requestToJoin(event) {
    event.preventDefault()
    setBusy('join')
    try {
      const result = await api('/v1/team/join-requests', {
        method: 'POST',
        token: readAccessToken(),
        body: { code: joinCode },
      })
      setJoinCode('')
      toast.success(`Demande envoyée à ${result.restaurant_name}. En attente de validation.`)
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  async function reviewRequest(request, decision) {
    setBusy(request.id)
    try {
      await api(
        `/v1/restaurants/${restaurant.id}/team/join-requests/${request.id}`,
        { method: 'PATCH', token: readAccessToken(), body: { decision } },
      )
      toast.success(decision === 'approve' ? 'Membre ajouté à l’équipe.' : 'Demande refusée.')
      setLoadVersion((value) => value + 1)
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  async function performTeamAction() {
    if (!confirmation) return
    const { type, member } = confirmation
    setBusy(type)
    try {
      if (type === 'remove') {
        await api(
          `/v1/restaurants/${restaurant.id}/team/members/${member.user_id}`,
          { method: 'DELETE', token: readAccessToken() },
        )
        toast.success(`${member.full_name || member.email} a été retiré de l’équipe.`)
      } else if (type === 'transfer') {
        await api(`/v1/restaurants/${restaurant.id}/team/transfer-ownership`, {
          method: 'POST',
          token: readAccessToken(),
          body: { new_owner_user_id: member.user_id },
        })
        toast.success(`La propriété a été transférée à ${member.full_name || member.email}.`)
      } else {
        await api(`/v1/restaurants/${restaurant.id}/team/membership`, {
          method: 'DELETE',
          token: readAccessToken(),
        })
        toast.success('Vous avez quitté cette équipe.')
        await reload({ silent: true })
        navigate('/app')
        return
      }
      setConfirmation(null)
      if (type === 'transfer') await reload({ silent: true })
      setLoadVersion((value) => value + 1)
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  const pendingRequests = team?.pending_requests || []
  const members = team?.members || []

  return (
    <div>
      <div className="mb-6">
        <p className="mb-1 text-xs font-bold tracking-[0.16em] text-accent uppercase">Collaborateurs</p>
        <h1 className="m-0 text-2xl font-extrabold tracking-tight sm:text-3xl">Équipe</h1>
        <p className="mt-2 text-sm text-muted">
          {restaurant
            ? `Gérez l’accès de l’équipe de ${restaurant.name}.`
            : 'Rejoignez un restaurant avec un code d’invitation.'}
        </p>
      </div>

      <PageState
        status={status}
        error={error}
        onRetry={() => setLoadVersion((value) => value + 1)}
        empty={(
          <Card>
            <EmptyState
              icon={<Users className="size-6" />}
              title="Aucun restaurant sélectionné"
              description="Créez un restaurant, ou rejoignez-en un avec le code ci-dessous."
              action={<Button onClick={() => navigate('/app/restaurants')}>Mes restaurants</Button>}
            />
          </Card>
        )}
      >
        {restaurant && team && (
          <div className="grid gap-5">
            {isOwner && (
              <Card className="p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
                    <KeyRound className="size-5" />
                  </span>
                  <div>
                    <h2 className="m-0 text-lg font-bold">Code d’accès au restaurant</h2>
                    <p className="mt-1 text-sm text-muted">
                      Partagez un code temporaire. Chaque demande reste en attente jusqu’à votre approbation.
                    </p>
                  </div>
                </div>

                <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={createCode}>
                  <label className="grid flex-1 gap-1.5 text-sm font-medium">
                    Expiration du code
                    <span className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="1440"
                        required
                        value={expiry}
                        onChange={(event) => setExpiry(event.target.value)}
                        className="h-11 w-28 rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
                        aria-label="Durée du code en minutes"
                      />
                      <span className="text-sm font-normal text-muted">minutes (maximum 24 h)</span>
                    </span>
                  </label>
                  <Button type="submit" loading={busy === 'code'}>
                    <UserPlus className="size-4" />
                    Générer un code
                  </Button>
                </form>

                {activeIssuedCode && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/15 bg-accent/5 p-4">
                    <div>
                      <p className="text-xs font-semibold text-muted">Code à partager</p>
                      <p className="mt-1 font-mono text-2xl font-extrabold tracking-[0.18em] text-ink">
                        {activeIssuedCode.code}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        Expire le {formatDate(activeIssuedCode.expires_at)}
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={copyCode}>
                      <Copy className="size-4" />
                      Copier le code
                    </Button>
                  </div>
                )}

                {!activeIssuedCode && team.join_code_expires_at && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3">
                    <p className="inline-flex items-center gap-2 text-sm text-muted">
                      <Clock3 className="size-4" />
                      Un code est actif jusqu’au {formatDate(team.join_code_expires_at)}.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy === 'code'}
                      onClick={revokeCode}
                    >
                      Désactiver le code
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {isOwner && (
              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="m-0 text-lg font-bold">Demandes à valider</h2>
                    <p className="mt-1 text-sm text-muted">
                      Les codes ne donnent pas accès au restaurant avant votre accord.
                    </p>
                  </div>
                  <span className="rounded-full bg-accent/10 px-2.5 py-1 text-xs font-bold text-accent">
                    {pendingRequests.length}
                  </span>
                </div>
                {pendingRequests.length ? (
                  <ul className="divide-y divide-line">
                    {pendingRequests.map((request) => (
                      <li key={request.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {request.full_name || request.email}
                          </p>
                          {request.full_name && <p className="truncate text-xs text-muted">{request.email}</p>}
                          <p className="mt-1 text-xs text-muted">Demandé le {formatDate(request.requested_at)}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => reviewRequest(request, 'approve')}
                            loading={busy === request.id}
                          >
                            <Check className="size-4" />
                            Accepter
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={Boolean(busy)}
                            onClick={() => reviewRequest(request, 'reject')}
                          >
                            <X className="size-4" />
                            Refuser
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-5 py-8 text-center text-sm text-muted">
                    Aucune demande en attente.
                  </p>
                )}
              </Card>
            )}

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
                <div>
                  <h2 className="m-0 text-lg font-bold">Membres</h2>
                  <p className="mt-1 text-sm text-muted">
                    Les membres peuvent gérer le restaurant et son contenu.
                  </p>
                </div>
                <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-bold text-muted">
                  {members.length}
                </span>
              </div>
              <ul className="divide-y divide-line">
                {members.map((member) => {
                  const isSelf = member.user_id === user?.id
                  return (
                    <li key={member.user_id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`grid size-10 shrink-0 place-items-center rounded-full text-xs font-bold ${
                          member.role === 'owner' ? 'bg-accent text-white' : 'bg-canvas text-ink'
                        }`}>
                          {initials(member.full_name, member.email)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {member.full_name || member.email}
                            {isSelf && <span className="ml-1.5 text-xs font-medium text-muted">(vous)</span>}
                          </p>
                          {member.full_name && <p className="truncate text-xs text-muted">{member.email}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-[52px] sm:pl-0">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          member.role === 'owner' ? 'bg-accent/10 text-accent' : 'bg-canvas text-muted'
                        }`}>
                          {member.role === 'owner' && <Crown className="size-3.5" />}
                          {roleLabel(member.role)}
                        </span>
                        {isOwner && member.role === 'member' && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={Boolean(busy)}
                              onClick={() => setConfirmation({ type: 'transfer', member })}
                            >
                              <ShieldCheck className="size-4" />
                              Transférer
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={Boolean(busy)}
                              onClick={() => setConfirmation({ type: 'remove', member })}
                              aria-label={`Retirer ${member.full_name || member.email}`}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </>
                        )}
                        {!isOwner && isSelf && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={Boolean(busy)}
                            onClick={() => setConfirmation({ type: 'leave', member })}
                          >
                            <LogOut className="size-4" />
                            Quitter
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          </div>
        )}
      </PageState>

      <Card className="mt-5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-canvas text-ink">
            <UserPlus className="size-5" />
          </span>
          <div>
            <h2 className="m-0 text-lg font-bold">Rejoindre un restaurant</h2>
            <p className="mt-1 text-sm text-muted">
              Saisissez un code reçu. Vous pourrez accéder au restaurant après validation du propriétaire.
            </p>
          </div>
        </div>
        <form className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={requestToJoin}>
          <div className="w-full sm:max-w-xs">
            <Input
              label="Code de 6 caractères"
              placeholder="XXX-XXX"
              value={joinCode}
              onChange={(event) => setJoinCode(formatCode(event.target.value))}
              maxLength={7}
              autoComplete="off"
              spellCheck="false"
              className="font-mono tracking-widest uppercase"
              required
            />
          </div>
          <Button type="submit" loading={busy === 'join'} disabled={joinCode.length !== 7}>
            Envoyer une demande
          </Button>
        </form>
      </Card>

      {confirmation && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-navy/45 p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md p-6">
            <h2 className="m-0 text-lg font-bold">
              {confirmation.type === 'remove'
                ? 'Retirer ce membre ?'
                : confirmation.type === 'transfer'
                  ? 'Transférer la propriété ?'
                  : 'Quitter ce restaurant ?'}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {confirmation.type === 'remove'
                ? `${confirmation.member.full_name || confirmation.member.email} perdra immédiatement l’accès à ce restaurant.`
                : confirmation.type === 'transfer'
                  ? `Vous deviendrez membre et ${confirmation.member.full_name || confirmation.member.email} deviendra propriétaire.`
                  : 'Vous perdrez immédiatement l’accès à ce restaurant. Vous pourrez le rejoindre à nouveau avec un code.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" disabled={Boolean(busy)} onClick={() => setConfirmation(null)}>
                Annuler
              </Button>
              <Button
                variant={confirmation.type === 'remove' || confirmation.type === 'leave' ? 'danger' : 'primary'}
                loading={Boolean(busy)}
                onClick={performTeamAction}
              >
                Confirmer
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
