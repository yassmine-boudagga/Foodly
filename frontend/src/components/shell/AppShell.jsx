import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import {
  CalendarDays,
  ChevronDown,
  Coins,
  House,
  Images,
  LayoutDashboard,
  LogOut,
  Plus,
  ScrollText,
  Settings,
  Shield,
  Sparkles,
  Store,
  UserRound,
  Users,
} from 'lucide-react'
import { FoodlyMark } from '../Brand'
import RestaurantLogo from '../RestaurantLogo'
import { api, readAccessToken } from '../../api'
import NotificationCenter from './NotificationCenter'
import { creditsLabel, initials, roleLabel } from '../../labels'
import { useSession } from '../../useSession'

const NAV = [
  { to: '/app', label: 'Accueil', icon: House, end: true },
  { to: '/app/creer', label: 'Créer un visuel', icon: Sparkles },
  { to: '/app/publications', label: 'Mes publications', icon: Images },
  { to: '/app/restaurants', label: 'Mes restaurants', icon: Store },
  { to: '/app/equipe', label: 'Équipe', icon: Users },
  { to: '/app/calendrier', label: 'Calendrier', icon: CalendarDays },
  { to: '/app/parametres', label: 'Paramètres', icon: Settings },
]

const ADMIN_NAV = [
  { to: '/admin', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/admin/utilisateurs', label: 'Utilisateurs', icon: Users },
  { to: '/admin/restaurants', label: 'Restaurants', icon: Store },
  { to: '/admin/activite', label: 'Activité', icon: ScrollText },
  { to: '/admin/tarifs', label: 'Tarifs', icon: Coins },
]

const MOBILE = [
  { to: '/app', label: 'Accueil', icon: House, end: true },
  { to: '/app/creer', label: 'Créer', icon: Plus },
  { to: '/app/publications', label: 'Publications', icon: Images },
  { to: '/app/profil', label: 'Profil', icon: UserRound },
]

function navClass(isActive, mobile = false) {
  if (mobile) {
    return `flex flex-1 flex-col items-center gap-1 px-1 py-2 text-[11px] font-semibold ${isActive ? 'text-accent' : 'text-muted'}`
  }
  return `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
    isActive ? 'bg-accent text-white shadow-lg shadow-accent/30' : 'text-white/70 hover:bg-white/10 hover:text-white'
  }`
}

export default function AppShell({ onLogout }) {
  const { user, restaurants, restaurant, status, chooseRestaurant } = useSession()
  const location = useLocation()
  const [open, setOpen] = useState(null)
  const barRef = useRef(null)

  useEffect(() => {
    function onPointer(event) {
      if (!barRef.current?.contains(event.target)) setOpen(null)
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(null)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const displayName = user?.full_name || user?.email || ''
  const mark = initials(user?.full_name, user?.email)

  return (
    <div className="app-shell min-h-svh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col overflow-hidden bg-navy px-4 py-6 lg:flex">
        <Link to="/app" className="mb-8 flex items-center gap-3 px-2">
          <FoodlyMark />
          <span>
            <span className="block text-lg font-extrabold tracking-tight text-white">Foodly</span>
            <span className="block text-[11px] whitespace-nowrap text-white/55">Good food. Great content.</span>
          </span>
        </Link>
        <nav className="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto" aria-label="Navigation">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive)}>
              <item.icon className="size-5" strokeWidth={1.75} />
              {item.label}
            </NavLink>
          ))}
          {user?.is_platform_admin && (
            <div className="mt-6 grid gap-1">
              <p className="flex items-center gap-2 px-3 pb-1 text-[11px] font-semibold tracking-wide text-white/45 uppercase">
                <Shield className="size-3.5" /> Administration
              </p>
              {ADMIN_NAV.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive)}>
                  <item.icon className="size-5" strokeWidth={1.75} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}
        </nav>
      </aside>

      <div className="lg:pl-[248px]">
        <header ref={barRef} className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-canvas/90 px-4 py-3 backdrop-blur lg:justify-end lg:px-8">
          <Link to="/app" className="flex items-center gap-2 lg:hidden">
            <FoodlyMark className="size-8" />
            <span className="font-extrabold tracking-tight">Foodly</span>
          </Link>
          <div className="flex items-center gap-2">
            <RestaurantSwitcher
              status={status}
              restaurant={restaurant}
              restaurants={restaurants}
              open={open === 'restaurants'}
              onToggle={() => setOpen(open === 'restaurants' ? null : 'restaurants')}
              onChoose={(id) => {
                chooseRestaurant(id)
                setOpen(null)
              }}
            />
            {restaurant && (
              <CreditsIndicator
                restaurantId={restaurant.id}
                pathname={location.pathname}
              />
            )}
            <NotificationCenter
              open={open === 'notifications'}
              onToggle={() => setOpen(open === 'notifications' ? null : 'notifications')}
              onClose={() => setOpen(null)}
              onLogout={onLogout}
            />
            <UserMenu
              open={open === 'user'}
              name={displayName}
              email={user?.email}
              role={roleLabel(restaurant?.my_role)}
              mark={mark}
              isAdmin={Boolean(user?.is_platform_admin)}
              onToggle={() => setOpen(open === 'user' ? null : 'user')}
              onLogout={onLogout}
            />
          </div>
        </header>
        <main className="px-4 pb-28 lg:px-8 lg:pb-10">
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white lg:hidden" aria-label="Navigation mobile">
        {MOBILE.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive, true)}>
            <item.icon className="size-5" strokeWidth={1.75} />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

function CreditsIndicator({ restaurantId, pathname }) {
  const [balance, setBalance] = useState(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function refreshBalance() {
      try {
        const result = await api(
          `/v1/restaurants/${restaurantId}/credits/`,
          { token: readAccessToken() },
        )
        if (!cancelled) {
          setBalance(result.balance)
          setUnavailable(false)
        }
      } catch {
        if (!cancelled) {
          setBalance(null)
          setUnavailable(true)
        }
      }
    }

    function onCreditsUpdated() {
      refreshBalance()
    }

    function onWindowFocus() {
      refreshBalance()
    }

    refreshBalance()
    window.addEventListener('foodly:credits-updated', onCreditsUpdated)
    window.addEventListener('focus', onWindowFocus)
    return () => {
      cancelled = true
      window.removeEventListener('foodly:credits-updated', onCreditsUpdated)
      window.removeEventListener('focus', onWindowFocus)
    }
  }, [restaurantId, pathname])

  const label = unavailable
    ? 'Solde indisponible'
    : balance == null
      ? 'Chargement du solde'
      : `Solde : ${creditsLabel(balance)}`
  return (
    <Link
      to="/app/creer"
      title={`${label} · Voir les options de création`}
      aria-label={`${label}. Ouvrir la création de visuel`}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-2.5 text-sm font-semibold text-ink shadow-sm transition hover:border-accent/40 hover:bg-accent/5 sm:gap-2 sm:px-3"
    >
      <Coins className={`size-4 shrink-0 ${unavailable ? 'text-muted' : 'text-accent'}`} />
      <span aria-live="polite">{unavailable ? '—' : balance ?? '…'}</span>
      <span className="hidden text-xs font-medium text-muted sm:inline">
        {unavailable ? 'indisponible' : 'crédits'}
      </span>
    </Link>
  )
}

function RestaurantSwitcher({ status, restaurant, restaurants, open, onToggle, onChoose }) {
  if (status === 'loading' && !restaurant) {
    return <span className="h-10 w-28 animate-pulse rounded-full bg-white" />
  }
  if (!restaurant) {
    return (
      <Link to="/app/restaurants" className="rounded-full border border-line bg-white px-3 py-2 text-sm font-semibold shadow-sm">
        Aucun restaurant
      </Link>
    )
  }
  return (
    <div className="relative">
      <button
        type="button"
        className="flex max-w-[46vw] items-center gap-2 rounded-full border border-line bg-white py-1 pr-2 pl-1 shadow-sm sm:max-w-xs sm:pr-3"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={onToggle}
      >
        <RestaurantLogo restaurant={restaurant} className="size-8 rounded-full" />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block truncate text-sm font-semibold">{restaurant.name}</span>
          <span className="block truncate text-xs text-muted">{restaurant.address || 'Adresse non renseignée'}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-2xl border border-line bg-white shadow-xl" role="listbox">
          {restaurants.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={item.id === restaurant.id}
              className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-canvas"
              onClick={() => onChoose(item.id)}
            >
              <RestaurantLogo restaurant={item} className="size-8 rounded-full" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{item.name}</span>
                <span className="block truncate text-xs text-muted">{item.address || 'Adresse non renseignée'}</span>
              </span>
            </button>
          ))}
          <Link to="/app/restaurants" className="block border-t border-line px-4 py-3 text-sm font-semibold text-accent" onClick={() => onChoose(restaurant.id)}>
            Gérer les restaurants
          </Link>
        </div>
      )}
    </div>
  )
}

function UserMenu({ open, name, email, role, mark, isAdmin, onToggle, onLogout }) {
  if (!name) {
    return (
      <button type="button" className="rounded-full border border-line bg-white px-3 py-2 text-sm font-semibold" onClick={onLogout}>
        Quitter
      </button>
    )
  }
  return (
    <div className="relative">
      <button
        type="button"
        className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pr-2 pl-1 shadow-sm sm:pr-3"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={onToggle}
      >
        <span className="grid size-8 place-items-center rounded-full bg-accent text-xs font-bold text-white">{mark}</span>
        <span className="hidden text-left sm:block">
          <span className="block max-w-32 truncate text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted">{role || 'Compte'}</span>
        </span>
        <ChevronDown className="hidden size-4 text-muted sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-line bg-white p-2 shadow-xl" role="menu">
          <p className="px-2 py-2 text-sm">
            <span className="block font-semibold">{name}</span>
            <span className="block truncate text-xs text-muted">{email}</span>
          </p>
          <Link to="/app/profil" className="block rounded-xl px-2 py-2 text-sm font-medium hover:bg-canvas" role="menuitem">
            Mon compte
          </Link>
          {isAdmin && (
            <Link to="/admin" className="block rounded-xl px-2 py-2 text-sm font-medium hover:bg-canvas" role="menuitem">
              Administration
            </Link>
          )}
          <button type="button" className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50" role="menuitem" onClick={onLogout}>
            <LogOut className="size-4" />
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  )
}
