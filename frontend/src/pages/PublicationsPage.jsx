import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Download,
  Globe2,
  Images,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react'
import { api, messageFrom, readAccessToken } from '../api'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageState } from '../components/ui/PageState'
import { useToast } from '../components/ui/useToast'
import { MODE_LABELS, formatDate } from '../labels'
import { loadProtectedImage } from '../media'
import { useSession } from '../useSession'

const STATUS = {
  succeeded: 'Réussi',
  failed: 'Échec',
  pending: 'En cours',
}

export default function PublicationsPage() {
  const navigate = useNavigate()
  const { user, restaurant, restaurants, status, error, reload } = useSession()
  const pageStatus = status === 'ready' && restaurants.length === 0 ? 'empty' : status

  return (
    <PageState
      status={pageStatus}
      error={error}
      onRetry={() => reload()}
      empty={(
        <Card>
          <EmptyState
            icon={<Store className="size-6" />}
            title="Aucun restaurant"
            description="Créez un restaurant pour retrouver vos visuels."
            action={<Button onClick={() => navigate('/app/restaurants')}>Mes restaurants</Button>}
          />
        </Card>
      )}
    >
      {restaurant && (
        <Gallery
          key={restaurant.id}
          restaurantId={restaurant.id}
          canDelete={(item) => item.status !== 'pending'
            && (restaurant.my_role === 'owner' || item.user_id === user?.id)}
        />
      )}
    </PageState>
  )
}

function Gallery({ restaurantId, canDelete }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const generationId = searchParams.get('generation')
  const toast = useToast()
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [loadVersion, setLoadVersion] = useState(0)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let cancelled = false
    const urls = []
    setStatus('loading')
    setError('')
    api(`/v1/restaurants/${restaurantId}/generations/`, { token: readAccessToken() })
      .then(async (rows) => {
        const withImages = await Promise.all(rows.map(async (row) => {
          if (!row.result_url) return row
          try {
            const previewUrl = await loadProtectedImage(row.result_url)
            if (previewUrl.startsWith('blob:')) {
              if (cancelled) URL.revokeObjectURL(previewUrl)
              else urls.push(previewUrl)
            }
            return { ...row, previewUrl }
          } catch {
            return row
          }
        }))
        if (!cancelled) {
          setItems(withImages)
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
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [restaurantId, loadVersion])

  useEffect(() => {
    if (status === 'ready' && generationId && items.some((item) => item.id === generationId)) {
      document.getElementById(`publication-${generationId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }
  }, [generationId, items, status])

  const counts = {
    all: items.length,
    private: items.filter((item) => !item.share_token).length,
    public: items.filter((item) => item.share_token).length,
  }
  const visibleItems = items.filter((item) => (
    filter === 'all' || (filter === 'public' ? item.share_token : !item.share_token)
  ))

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1 text-xs font-bold tracking-[0.16em] text-accent uppercase">
            Bibliothèque visuelle
          </p>
          <h1 className="m-0 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Mes publications
          </h1>
          <p className="mt-2 text-sm text-muted">
            {items.length
              ? `${items.length} visuel${items.length > 1 ? 's' : ''} · Vos images restent privées jusqu’au partage.`
              : 'Vos visuels générés, prêts à être téléchargés ou partagés.'}
          </p>
        </div>
        {items.length > 0 && (
          <Button onClick={() => navigate('/app/creer')}>
            <Sparkles className="size-4" />
            Créer un visuel
          </Button>
        )}
      </div>
      <PageState
        status={status === 'ready' && items.length === 0 ? 'empty' : status}
        error={error}
        onRetry={() => setLoadVersion((value) => value + 1)}
        empty={(
          <Card>
            <EmptyState
              icon={<Images className="size-6" />}
              title="Aucun visuel"
              description="Générez une première image depuis Créer un visuel."
              action={<Button onClick={() => navigate('/app/creer')}>Créer un visuel</Button>}
            />
          </Card>
        )}
      >
        <>
          {items.length > 0 && (
            <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filtrer les publications">
              {[
                ['all', 'Tout'],
                ['private', 'Privé'],
                ['public', 'Public'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                    filter === value
                      ? 'border-navy bg-navy text-white shadow-sm'
                      : 'border-line bg-white text-muted hover:border-accent/40 hover:text-ink'
                  }`}
                >
                  {label}
                  <span className={`ml-2 text-xs ${filter === value ? 'text-white/70' : 'text-muted'}`}>
                    {counts[value]}
                  </span>
                </button>
              ))}
            </div>
          )}
          {visibleItems.length ? (
            <div className="columns-2 gap-2 sm:columns-3 sm:gap-4 xl:columns-4">
              {visibleItems.map((item) => (
                <PublicationCard
                  key={item.id}
                  item={item}
                  highlighted={item.id === generationId}
                  restaurantId={restaurantId}
                  onUpdate={(updated) => setItems((current) => current.map((entry) => (
                    entry.id === updated.id ? { ...entry, ...updated } : entry
                  )))}
                  onDelete={canDelete(item)
                    ? () => setItems((current) => current.filter((entry) => entry.id !== item.id))
                    : null}
                  notify={toast}
                />
              ))}
            </div>
          ) : (
            <Card className="p-8 text-center">
              <p className="font-semibold">Aucune publication dans cette catégorie</p>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="mt-2 text-sm font-semibold text-accent hover:underline"
              >
                Afficher toutes les publications
              </button>
            </Card>
          )}
        </>
      </PageState>
    </div>
  )
}

function PublicationCard({ item, highlighted, restaurantId, onUpdate, onDelete, notify }) {
  const [busy, setBusy] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const closeButtonRef = useRef(null)
  const cardButtonRef = useRef(null)
  const deleteDialogRef = useRef(null)
  const isPublic = Boolean(item.share_token)

  useEffect(() => {
    if (!imageOpen) return undefined
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setImageOpen(false)
        cardButtonRef.current?.focus()
      }
    }
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    closeButtonRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [imageOpen])

  function closeViewer() {
    setImageOpen(false)
    cardButtonRef.current?.focus()
  }

  async function copyShareLink(generation) {
    const url = `${window.location.origin}/api/v1/publications/${generation.share_token}`
    await navigator.clipboard.writeText(url)
    notify.success('Lien public copié.')
  }

  async function share() {
    setBusy(true)
    try {
      const updated = await api(
        `/v1/restaurants/${restaurantId}/generations/${item.id}/share`,
        { method: 'PATCH', token: readAccessToken(), body: { is_public: true } },
      )
      onUpdate(updated)
      try {
        await copyShareLink(updated)
      } catch {
        notify.error('Lien créé, mais impossible de le copier automatiquement.')
      }
    } catch (requestError) {
      notify.error(messageFrom(requestError))
    } finally {
      setBusy(false)
    }
  }

  async function makePrivate() {
    setBusy(true)
    try {
      const updated = await api(
        `/v1/restaurants/${restaurantId}/generations/${item.id}/share`,
        { method: 'PATCH', token: readAccessToken(), body: { is_public: false } },
      )
      onUpdate(updated)
      notify.success('Le lien public a été désactivé.')
    } catch (requestError) {
      notify.error(messageFrom(requestError))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api(`/v1/restaurants/${restaurantId}/generations/${item.id}`, {
        method: 'DELETE',
        token: readAccessToken(),
      })
      deleteDialogRef.current?.close()
      notify.success('Visuel supprimé.')
      onDelete()
    } catch (requestError) {
      deleteDialogRef.current?.close()
      notify.error(messageFrom(requestError))
      setBusy(false)
    }
  }

  async function download() {
    if (!item.previewUrl) return
    setBusy(true)
    try {
      const response = await fetch(
        `/api/v1/restaurants/${restaurantId}/assets/${item.result_asset_id}/content`,
        { headers: { Authorization: `Bearer ${readAccessToken()}` } },
      )
      if (!response.ok) throw new Error('download')
      const image = await response.blob()
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[image.type] || 'png'
      const downloadUrl = URL.createObjectURL(image)
      const anchor = document.createElement('a')
      anchor.href = downloadUrl
      anchor.download = `publication-${item.id}.${extension}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
    } catch {
      notify.error('Téléchargement impossible. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      id={`publication-${item.id}`}
      className={`group/card relative mb-2 break-inside-avoid overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-20px_rgba(28,34,51,0.55)] sm:mb-4 ${
        highlighted ? 'ring-2 ring-accent' : ''
      }`}
    >
      <button
        ref={cardButtonRef}
        type="button"
        onClick={() => setImageOpen(true)}
        aria-label={`Afficher ${MODE_LABELS[item.mode] || item.mode} en grand`}
        title="Afficher l’image en grand"
        className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-accent"
      />
      <div className="pointer-events-none relative z-10">
        <div className="group relative overflow-hidden bg-canvas">
          <span className={`absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur ${
            isPublic ? 'bg-emerald-50/95 text-emerald-800' : 'bg-white/90 text-ink'
          }`}>
            {isPublic ? <Globe2 className="size-3.5" /> : <LockKeyhole className="size-3.5" />}
            {isPublic ? 'Public par lien' : 'Privé'}
          </span>
          {item.previewUrl ? (
            <img
              src={item.previewUrl}
              alt=""
              aria-hidden="true"
              className="block h-auto w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="grid aspect-square place-items-center px-3 text-center text-sm text-muted">
              {item.status === 'failed'
                ? item.error || 'La génération a échoué.'
                : 'Aperçu indisponible'}
            </div>
          )}
          {item.previewUrl && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-3 pt-10 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <button
                type="button"
                onClick={download}
                disabled={busy}
                aria-label="Télécharger l’image"
                title="Télécharger"
                className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-xl bg-white/95 px-3 text-sm font-semibold text-ink shadow-lg transition hover:bg-white disabled:opacity-60"
              >
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
                <span className="hidden sm:inline">Télécharger</span>
              </button>
              <button
                type="button"
                onClick={isPublic
                  ? () => copyShareLink(item).catch(() => notify.error('Impossible de copier le lien.'))
                  : share}
                disabled={busy}
                aria-label={isPublic ? 'Copier le lien public' : 'Créer un lien public'}
                title={isPublic ? 'Copier le lien public' : 'Créer un lien public'}
                className={`pointer-events-auto inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold shadow-lg transition disabled:opacity-60 ${isPublic ? 'bg-accent text-white hover:bg-accent-deep' : 'bg-white/95 text-ink hover:bg-white'}`}
              >
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Link2 className="size-4" />}
                <span className="hidden sm:inline">{isPublic ? 'Copier le lien' : 'Partager'}</span>
              </button>
            </div>
          )}
        </div>
        <div className="pointer-events-none p-3 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{MODE_LABELS[item.mode] || item.mode}</p>
              <p className="mt-1 text-xs text-muted">{formatDate(item.created_at)} · {STATUS[item.status] || item.status}</p>
            </div>
            {isPublic ? (
              <button
                type="button"
                onClick={makePrivate}
                disabled={busy}
                className="pointer-events-auto inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted transition hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
              >
                <LockKeyhole className="size-3.5" />
                Rendre privé
              </button>
            ) : (
              <span className="shrink-0 rounded-full bg-canvas px-2 py-1 text-[10px] font-semibold text-muted">
                {STATUS[item.status] || item.status}
              </span>
            )}
          </div>
          {onDelete && (
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => deleteDialogRef.current?.showModal()}
                disabled={busy}
                aria-label="Supprimer le visuel"
                title="Supprimer"
                className="pointer-events-auto grid size-9 place-items-center rounded-lg text-muted transition hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>
      {onDelete && (
        <dialog
          ref={deleteDialogRef}
          aria-labelledby={`publication-delete-${item.id}`}
          className="m-auto w-[min(92vw,24rem)] rounded-2xl bg-white p-6 text-ink shadow-xl backdrop:bg-black/50"
        >
          <h2 id={`publication-delete-${item.id}`} className="m-0 text-base font-bold">
            Supprimer ce visuel ?
          </h2>
          <p className="mt-2 text-sm text-muted">
            L’image{isPublic ? ' et son lien public seront supprimés' : ' sera supprimée'} définitivement.
            Les crédits utilisés ne sont pas remboursés.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => deleteDialogRef.current?.close()} disabled={busy}>
              Annuler
            </Button>
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Supprimer
            </button>
          </div>
        </dialog>
      )}
      {imageOpen && createPortal(
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/90 p-3 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`publication-viewer-${item.id}`}
          onClick={closeViewer}
        >
          <div
            className="flex h-full w-full max-w-6xl flex-col items-center justify-between"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex w-full items-center justify-between gap-4 py-2 text-white sm:py-0">
              <div className="min-w-0">
                <h2 id={`publication-viewer-${item.id}`} className="truncate text-base font-bold text-white sm:text-lg">
                  {MODE_LABELS[item.mode] || item.mode}
                </h2>
                <p className="mt-0.5 text-xs text-white/65">{formatDate(item.created_at)}</p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeViewer}
                aria-label="Fermer l’aperçu"
                title="Fermer"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
              >
                <X className="size-6" />
              </button>
            </header>
            <img
              src={item.previewUrl}
              alt={`${MODE_LABELS[item.mode] || item.mode} · ${formatDate(item.created_at)}`}
              className="min-h-0 max-h-[calc(100svh-12rem)] max-w-full flex-1 object-contain"
            />
            <footer className="flex w-full items-center justify-between gap-3 py-2 sm:py-0">
              <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
                isPublic ? 'bg-emerald-400/15 text-emerald-100' : 'bg-white/10 text-white/80'
              }`}>
                {isPublic ? <Globe2 className="size-3.5" /> : <LockKeyhole className="size-3.5" />}
                {isPublic ? 'Accessible par lien public' : 'Visible uniquement par vous'}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={download}
                  disabled={busy}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-3 text-sm font-semibold text-ink transition hover:bg-white/90 disabled:opacity-60"
                >
                  {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
                  <span className="hidden sm:inline">Télécharger</span>
                </button>
                <button
                  type="button"
                  onClick={isPublic
                    ? () => copyShareLink(item).catch(() => notify.error('Impossible de copier le lien.'))
                    : share}
                  disabled={busy}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-3 text-sm font-semibold text-white transition hover:bg-accent-deep disabled:opacity-60"
                >
                  {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Link2 className="size-4" />}
                  <span className="hidden sm:inline">{isPublic ? 'Copier le lien' : 'Créer un lien'}</span>
                </button>
              </div>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </Card>
  )
}
