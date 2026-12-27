import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { Spinner } from './Spinner'

export function PageState({ status, error, onRetry, empty, children }) {
  if (status === 'loading') {
    return (
      <div className="grid place-items-center py-24 text-accent" role="status">
        <Spinner className="size-7" />
        <span className="sr-only">Chargement</span>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <EmptyState
        title="Impossible de charger cette page"
        description={error || 'Une erreur est survenue.'}
        action={onRetry ? <Button onClick={onRetry}>Réessayer</Button> : null}
      />
    )
  }

  if (status === 'empty') return empty ?? null
  return children
}
