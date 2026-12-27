import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageState } from '../components/ui/PageState'
import { initials, roleLabel } from '../labels'
import { useSession } from '../useSession'

export default function ProfilePage({ onLogout }) {
  const { user, restaurant, status, error, reload } = useSession()

  return (
    <div>
      <h1 className="m-0 text-2xl font-extrabold tracking-tight">Mon compte</h1>
      <p className="mt-1 mb-6 text-sm text-muted">Les informations de votre session Foodly.</p>
      <Card>
        <PageState
          status={status === 'ready' && !user ? 'empty' : status}
          error={error}
          onRetry={() => reload()}
          empty={(
            <EmptyState
              title="Compte introuvable"
              description="Reconnectez-vous pour retrouver votre espace."
              action={<Button onClick={onLogout}>Se connecter</Button>}
            />
          )}
        >
          {user && (
            <div className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
              <span className="grid size-14 place-items-center rounded-full bg-accent text-lg font-bold text-white">
                {initials(user.full_name, user.email)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="m-0 text-lg font-bold">{user.full_name || 'Compte Foodly'}</h2>
                <p className="truncate text-sm text-muted">{user.email}</p>
                <p className="mt-1 text-sm text-muted">
                  {restaurant ? `${roleLabel(restaurant.my_role)} · ${restaurant.name}` : 'Aucun restaurant'}
                </p>
              </div>
              <Button variant="secondary" onClick={onLogout}>Se déconnecter</Button>
            </div>
          )}
        </PageState>
      </Card>
    </div>
  )
}
