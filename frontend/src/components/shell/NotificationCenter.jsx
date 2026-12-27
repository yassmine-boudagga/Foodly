import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api, messageFrom, readAccessToken, refreshAccessToken } from '../../api'
import { Button } from '../ui/Button'
import { useSession } from '../../useSession'

const PAGE_SIZE = 20
const MEMBERSHIP_EVENTS = new Set([
  'team.join_request_accepted',
  'team.member_removed',
  'team.ownership_transferred',
])

function notificationText(notification) {
  const { data = {} } = notification
  const restaurantName = data.restaurant_name || 'votre restaurant'
  switch (notification.type) {
    case 'team.join_requested':
      return `${data.requester_name || 'Un utilisateur'} souhaite rejoindre ${restaurantName}.`
    case 'team.join_request_accepted':
      return `Votre demande pour rejoindre ${restaurantName} a été acceptée.`
    case 'team.join_request_rejected':
      return `Votre demande pour rejoindre ${restaurantName} a été refusée.`
    case 'team.member_removed':
      return `Vous avez été retiré de ${restaurantName}.`
    case 'team.member_left':
      return `${data.member_name || 'Un membre'} a quitté ${restaurantName}.`
    case 'team.ownership_transferred':
      return `Vous êtes désormais propriétaire de ${restaurantName}.`
    case 'generation.succeeded':
      return `Votre visuel pour ${restaurantName} est prêt.`
    default:
      return 'Vous avez une nouvelle notification.'
  }
}

async function consumeEventStream(response, onNotification, signal) {
  if (!response.body) throw new Error('Empty event stream.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.indexOf('\n\n')
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        let event = 'message'
        const data = []
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).trim())
        }
        if (event === 'refresh') await onNotification(null)
        else if (event === 'notification' && data.length) {
          await onNotification(JSON.parse(data.join('\n')))
        }
        boundary = buffer.indexOf('\n\n')
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

export default function NotificationCenter({ open, onToggle, onClose, onLogout }) {
  const navigate = useNavigate()
  const { restaurants, chooseRestaurant, reload, status } = useSession()
  const [items, setItems] = useState([])
  const itemsRef = useRef([])
  const [total, setTotal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const updateItems = useCallback((nextItems) => {
    const updated = typeof nextItems === 'function' ? nextItems(itemsRef.current) : nextItems
    itemsRef.current = updated
    setItems(updated)
  }, [])

  const loadNotifications = useCallback(async (append = false) => {
    setLoading(true)
    setError('')
    try {
      const offset = append ? itemsRef.current.length : 0
      const [page, unread] = await Promise.all([
        api(`/v1/notifications/?limit=${PAGE_SIZE}&offset=${offset}`, {
          token: readAccessToken(),
        }),
        api('/v1/notifications/unread-count', { token: readAccessToken() }),
      ])
      updateItems((current) => append
        ? [...current, ...page.items.filter((item) => !current.some((entry) => entry.id === item.id))]
        : page.items)
      setTotal(page.total)
      setUnreadCount(unread.count)
    } catch (requestError) {
      setError(messageFrom(requestError))
      throw requestError
    } finally {
      setLoading(false)
    }
  }, [updateItems])

  useEffect(() => {
    if (status !== 'ready') return undefined
    let stopped = false
    let controller
    let retry = 1000

    async function connect() {
      while (!stopped) {
        controller = new AbortController()
        try {
          let token = readAccessToken()
          let response = await fetch('/api/v1/notifications/stream', {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          })
          if (response.status === 401) {
            token = await refreshAccessToken()
            if (!token) {
              await onLogout()
              return
            }
            response = await fetch('/api/v1/notifications/stream', {
              headers: { Authorization: `Bearer ${token}` },
              signal: controller.signal,
            })
          }
          if (!response.ok) {
            if (response.status === 401) {
              await onLogout()
              return
            }
            throw new Error('Notification stream unavailable.')
          }
          retry = 1000
          await loadNotifications()
          await consumeEventStream(response, async (notification) => {
            if (!notification) {
              await loadNotifications()
              return
            }
            const inserted = !itemsRef.current.some((item) => item.id === notification.id)
            if (inserted) {
              updateItems((current) => [notification, ...current].slice(0, PAGE_SIZE))
              setUnreadCount((count) => count + 1)
            }
            window.dispatchEvent(new CustomEvent('foodly:notification', { detail: notification }))
            if (MEMBERSHIP_EVENTS.has(notification.type)) {
              await reload({ silent: true })
            }
          }, controller.signal)
          if (!stopped) throw new Error('Notification stream ended.')
        } catch (streamError) {
          if (stopped || streamError.name === 'AbortError') return
          if (streamError.status === 401) {
            await onLogout()
            return
          }
          await wait(retry)
          retry = Math.min(retry * 2, 30000)
        }
      }
    }

    connect()
    return () => {
      stopped = true
      controller?.abort()
    }
  }, [loadNotifications, onLogout, reload, status, updateItems])

  async function markAsRead(notification) {
    if (notification.read_at) return notification
    setBusy(notification.id)
    try {
      const updated = await api(`/v1/notifications/${notification.id}/read`, {
        method: 'PATCH',
        token: readAccessToken(),
      })
      updateItems((current) => current.map((item) => (
        item.id === updated.id ? updated : item
      )))
      setUnreadCount((count) => Math.max(0, count - 1))
      return updated
    } catch (requestError) {
      setError(messageFrom(requestError))
      return null
    } finally {
      setBusy('')
    }
  }

  async function markAllAsRead() {
    setBusy('all')
    try {
      await api('/v1/notifications/read-all', {
        method: 'PATCH',
        token: readAccessToken(),
      })
      const readAt = new Date().toISOString()
      updateItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || readAt })))
      setUnreadCount(0)
    } catch (requestError) {
      setError(messageFrom(requestError))
    } finally {
      setBusy('')
    }
  }

  async function openNotification(notification) {
    const updated = await markAsRead(notification)
    if (!updated) return
    const restaurantId = notification.restaurant_id
    let availableRestaurants = restaurants
    if (
      restaurantId
      && !availableRestaurants.some((restaurant) => restaurant.id === restaurantId)
      && notification.type === 'team.join_request_accepted'
    ) {
      availableRestaurants = await reload({ silent: true })
    }
    if (restaurantId && availableRestaurants.some((restaurant) => restaurant.id === restaurantId)) {
      chooseRestaurant(restaurantId)
    }
    onClose()
    navigate(notification.data.path || '/app')
  }

  function toggle() {
    if (!open) loadNotifications().catch(() => {})
    onToggle()
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="relative grid size-10 place-items-center rounded-full border border-line bg-white text-ink shadow-sm"
        aria-label={unreadCount ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Notifications'}
        aria-expanded={open}
        onClick={toggle}
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section
          className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-white shadow-xl"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="m-0 text-sm font-bold">Notifications</h2>
              <p className="mt-0.5 text-xs text-muted">
                {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs"
                  onClick={markAllAsRead}
                  loading={busy === 'all'}
                >
                  Tout lire
                </Button>
              )}
              <button
                type="button"
                aria-label="Fermer les notifications"
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas"
                onClick={onClose}
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
          {error && <p className="px-4 pt-3 text-xs text-red-600" role="alert">{error}</p>}
          {items.length === 0 && !loading ? (
            <p className="px-4 py-8 text-center text-sm text-muted">Aucune notification.</p>
          ) : (
            <ul className="max-h-[min(65vh,30rem)] divide-y divide-line overflow-y-auto">
              {items.map((notification) => (
                <li key={notification.id}>
                  <button
                    type="button"
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-canvas ${
                      notification.read_at ? '' : 'bg-accent/[0.04]'
                    }`}
                    onClick={() => openNotification(notification)}
                    disabled={Boolean(busy)}
                  >
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      notification.read_at ? 'bg-transparent' : 'bg-accent'
                    }`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-5">{notificationText(notification)}</span>
                      <span className="mt-1 block text-xs text-muted">
                        {new Intl.DateTimeFormat('fr-FR', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(notification.created_at))}
                      </span>
                    </span>
                    {!notification.read_at && <Check className="mt-1 size-4 shrink-0 text-accent" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {items.length < total && (
            <button
              type="button"
              className="w-full border-t border-line px-4 py-3 text-sm font-semibold text-accent hover:bg-canvas"
              disabled={loading}
              onClick={() => loadNotifications(true).catch(() => {})}
            >
              {loading ? 'Chargement…' : 'Charger la suite'}
            </button>
          )}
        </section>
      )}
    </div>
  )
}
