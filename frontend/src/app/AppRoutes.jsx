import { useCallback, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import AdminActivityPage from '../pages/admin/AdminActivityPage'
import AdminDashboard from '../pages/admin/AdminDashboard'
import AdminPricingPage from '../pages/admin/AdminPricingPage'
import AdminRestaurantDetailPage from '../pages/admin/AdminRestaurantDetailPage'
import AdminRestaurantsPage from '../pages/admin/AdminRestaurantsPage'
import AdminUserDetailPage from '../pages/admin/AdminUserDetailPage'
import AdminUsersPage from '../pages/admin/AdminUsersPage'
import PublicationsPage from '../pages/PublicationsPage'
import { api, clearSession, messageFrom, readAccessToken, REFRESH_TOKEN_KEY, saveSession } from '../api'
import AppShell from '../components/shell/AppShell'
import Auth from '../pages/Auth'
import CreateVisualPage from '../pages/CreateVisualPage'
import HomePage from '../pages/HomePage'
import PlaceholderPage from '../pages/PlaceholderPage'
import ProfilePage from '../pages/ProfilePage'
import RestaurantsPage from '../pages/RestaurantsPage'
import SettingsPage from '../pages/SettingsPage'
import TeamPage from '../pages/TeamPage'
import Welcome from '../pages/Welcome'
import { SessionProvider } from '../session'

const emptyForm = { email: '', password: '', full_name: '' }

export default function AppRoutes() {
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState(emptyForm)
  const [signedIn, setSignedIn] = useState(() => Boolean(readAccessToken()))
  const [signedOutTo, setSignedOutTo] = useState('/signin')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (signedOutTo === '/' && !location.pathname.startsWith('/app')) {
    setSignedOutTo('/signin')
  }

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    if (refreshToken) {
      await api('/v1/auth/logout', { method: 'POST', body: { refresh_token: refreshToken } }).catch(() => {})
    }
    clearSession()
    setSignedOutTo('/')
    setSignedIn(false)
  }, [])

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  function changeAuthMode(mode) {
    setError('')
    navigate(mode === 'signup' ? '/signup' : '/signin')
  }

  async function submit(event, mode) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const payload = mode === 'signup'
        ? form
        : { email: form.email, password: form.password }
      const result = await api(`/v1/auth/${mode === 'signup' ? 'register' : 'login'}`, {
        method: 'POST',
        body: payload,
      })
      saveSession(result.tokens)
      setSignedIn(true)
      setForm(emptyForm)
      navigate('/app', { replace: true })
    } catch (requestError) {
      setError(messageFrom(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Routes>
      <Route path="/" element={<Welcome onLogin={() => navigate('/signin')} onSignup={() => navigate('/signup')} />} />
      <Route
        path="/signin"
        element={
          signedIn
            ? <Navigate to="/app" replace />
            : (
              <Auth
                mode="login"
                form={form}
                error={error}
                loading={loading}
                onModeChange={changeAuthMode}
                onChange={updateField}
                onSubmit={(event) => submit(event, 'login')}
              />
            )
        }
      />
      <Route
        path="/signup"
        element={
          signedIn
            ? <Navigate to="/app" replace />
            : (
              <Auth
                mode="signup"
                form={form}
                error={error}
                loading={loading}
                onModeChange={changeAuthMode}
                onChange={updateField}
                onSubmit={(event) => submit(event, 'signup')}
              />
            )
        }
      />
      <Route path="/account" element={<Navigate to={signedIn ? '/app/profil' : '/signin'} replace />} />
      <Route
        path="/app"
        element={
          signedIn
            ? (
              <SessionProvider onLogout={logout}>
                <AppShell onLogout={logout} />
              </SessionProvider>
            )
            : <Navigate to={signedOutTo} replace />
        }
      >
        <Route index element={<HomePage />} />
        <Route path="creer" element={<CreateVisualPage />} />
        <Route path="publications" element={<PublicationsPage />} />
        <Route path="restaurants" element={<RestaurantsPage />} />
        <Route path="equipe" element={<TeamPage />} />
        <Route
          path="calendrier"
          element={(
            <PlaceholderPage
              title="Calendrier"
              description="La programmation des publications n’est pas encore disponible."
              icon={<CalendarDays className="size-6" />}
            />
          )}
        />
        <Route path="parametres" element={<SettingsPage />} />
        <Route path="profil" element={<ProfilePage onLogout={logout} />} />
      </Route>
      <Route
        path="/admin"
        element={
          signedIn
            ? (
              <SessionProvider onLogout={logout}>
                <AppShell onLogout={logout} />
              </SessionProvider>
            )
            : <Navigate to={signedOutTo} replace />
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="utilisateurs" element={<AdminUsersPage />} />
        <Route path="utilisateurs/:userId" element={<AdminUserDetailPage />} />
        <Route path="restaurants" element={<AdminRestaurantsPage />} />
        <Route path="restaurants/:restaurantId" element={<AdminRestaurantDetailPage />} />
        <Route path="activite" element={<AdminActivityPage />} />
        <Route path="tarifs" element={<AdminPricingPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
