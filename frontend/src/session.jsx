import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, messageFrom, readAccessToken, RESTAURANT_KEY } from './api'
import { SessionContext } from './useSession'

function pickRestaurant(list, preferred) {
  if (preferred && list.some((item) => item.id === preferred)) return preferred
  return list[0]?.id ?? null
}

function rememberRestaurant(list, preferred) {
  const next = pickRestaurant(list, preferred ?? localStorage.getItem(RESTAURANT_KEY))
  if (next) localStorage.setItem(RESTAURANT_KEY, next)
  else localStorage.removeItem(RESTAURANT_KEY)
  return next
}

export function SessionProvider({ onLogout, children }) {
  const [user, setUser] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [restaurantId, setRestaurantId] = useState(() => localStorage.getItem(RESTAURANT_KEY))
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  const apply = useCallback((me, list) => {
    setUser(me)
    setRestaurants(list)
    setRestaurantId((current) => rememberRestaurant(list, current))
    setError('')
    setStatus('ready')
  }, [])

  const reload = useCallback(async ({ silent = false } = {}) => {
    const token = readAccessToken()
    if (!token) {
      onLogout()
      return []
    }
    const pending = Promise.all([
      api('/v1/auth/me', { token }),
      api('/v1/restaurants/', { token }),
    ])
    if (!silent) setStatus('loading')
    try {
      const [me, list] = await pending
      apply(me, list)
      return list
    } catch (requestError) {
      if (requestError.status === 401) {
        onLogout()
        return []
      }
      setError(messageFrom(requestError))
      setStatus('error')
      return []
    }
  }, [apply, onLogout])

  useEffect(() => {
    let cancelled = false
    const token = readAccessToken()
    if (!token) return undefined
    Promise.all([
      api('/v1/auth/me', { token }),
      api('/v1/restaurants/', { token }),
    ]).then(([me, list]) => {
      if (!cancelled) apply(me, list)
    }).catch((requestError) => {
      if (cancelled) return
      if (requestError.status === 401) onLogout()
      else {
        setError(messageFrom(requestError))
        setStatus('error')
      }
    })
    return () => {
      cancelled = true
    }
  }, [apply, onLogout])

  const chooseRestaurant = useCallback((id) => {
    setRestaurantId(id)
    if (id) localStorage.setItem(RESTAURANT_KEY, id)
    else localStorage.removeItem(RESTAURANT_KEY)
  }, [])

  const updateUser = useCallback((updated) => {
    setUser((current) => current ? { ...current, ...updated } : current)
  }, [])

  const updateRestaurant = useCallback((updated) => {
    setRestaurants((current) => current.map((item) => (
      item.id === updated.id ? { ...item, ...updated } : item
    )))
  }, [])

  const restaurant = restaurants.find((item) => item.id === restaurantId) ?? null
  const value = useMemo(() => ({
    user,
    restaurants,
    restaurant,
    status,
    error,
    reload,
    chooseRestaurant,
    updateUser,
    updateRestaurant,
  }), [
    user, restaurants, restaurant, status, error, reload, chooseRestaurant,
    updateUser, updateRestaurant,
  ])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
