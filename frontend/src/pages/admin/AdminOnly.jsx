import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageState } from '../../components/ui/PageState'
import { useSession } from '../../useSession'

export function AdminOnly({ children }) {
  const { user, status, error, reload } = useSession()
  if (status !== 'ready') {
    return <PageState status={status} error={error} onRetry={() => reload()} />
  }
  if (!user?.is_platform_admin) {
    return (
      <Card>
        <EmptyState
          title="Accès réservé"
          description="Cette page est réservée à l’équipe Foodly."
        />
      </Card>
    )
  }
  return children
}

export function AdminFrame({ title, description, children }) {
  return (
    <div>
      <h1 className="m-0 text-2xl font-extrabold tracking-tight">{title}</h1>
      {description ? <p className="mt-1 mb-6 text-sm text-muted">{description}</p> : <div className="mb-6" />}
      {children}
    </div>
  )
}
