import { Link, useNavigate } from 'react-router-dom'
import { Images, Sparkles, Store } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageState } from '../components/ui/PageState'
import { roleLabel } from '../labels'
import { useSession } from '../useSession'

export default function HomePage() {
  const navigate = useNavigate()
  const { user, restaurant, restaurants, status, error, reload } = useSession()
  const firstName = user?.full_name?.trim().split(/\s+/)[0]
  const pageStatus = status === 'ready' && restaurants.length === 0 ? 'empty' : status

  return (
    <div>
      <h1 className="m-0 text-2xl font-extrabold tracking-tight">
        Bonjour{firstName ? `, ${firstName}` : ''}
      </h1>
      <p className="mt-1 text-sm text-muted">Votre espace pour préparer les prochains visuels.</p>
      <div className="mt-6">
        <PageState
          status={pageStatus}
          error={error}
          onRetry={() => reload()}
          empty={(
            <Card>
              <EmptyState
                icon={<Store className="size-6" />}
                title="Aucun restaurant"
                description="Ajoutez votre établissement pour commencer à préparer un visuel."
                action={<Button onClick={() => navigate('/app/restaurants')}>Créer un restaurant</Button>}
              />
            </Card>
          )}
        >
          {restaurant && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-6">
                <p className="text-xs font-semibold tracking-wide text-accent uppercase">Restaurant actif</p>
                <h2 className="m-0 mt-2 text-xl font-bold">{restaurant.name}</h2>
                <p className="mt-1 text-sm text-muted">{restaurant.address || 'Adresse non renseignée'}</p>
                <p className="mt-1 text-sm text-muted">{roleLabel(restaurant.my_role)}</p>
                <Button className="mt-5" onClick={() => navigate('/app/creer')}>
                  <Sparkles className="size-4" /> Créer un visuel
                </Button>
              </Card>
              <Card className="grid gap-3 p-6">
                <Link to="/app/restaurants" className="rounded-xl border border-line px-4 py-3 hover:border-accent">
                  <span className="block text-sm font-semibold">Mes restaurants</span>
                  <span className="mt-1 block text-xs font-normal text-muted">
                    {restaurants.length} établissement{restaurants.length > 1 ? 's' : ''}
                  </span>
                </Link>
                <Link to="/app/publications" className="flex items-center justify-between rounded-xl border border-line px-4 py-3 text-sm font-semibold hover:border-accent">
                  <span className="inline-flex items-center gap-2"><Images className="size-4" /> Mes publications</span>
                </Link>
              </Card>
            </div>
          )}
        </PageState>
      </div>
    </div>
  )
}
