import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageState } from '../components/ui/PageState'

export default function PlaceholderPage({ title, description, icon }) {
  return (
    <div>
      <h1 className="m-0 text-2xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">Cette partie de Foodly n’est pas encore disponible.</p>
      <Card>
        <PageState
          status="empty"
          empty={<EmptyState icon={icon} title={title} description={description} />}
        />
      </Card>
    </div>
  )
}
