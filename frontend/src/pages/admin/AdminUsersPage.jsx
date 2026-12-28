import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, messageFrom, readAccessToken } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageState } from '../../components/ui/PageState'
import { fieldClass } from '../../components/ui/Input'
import { STATUS_LABELS, formatDate } from '../../labels'
import { AdminFrame, AdminOnly } from './AdminOnly'

export default function AdminUsersPage() {
  return (
    <AdminOnly>
      <UserList />
    </AdminOnly>
  )
}

function UserList() {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({ limit: '20', offset: String(offset) })
    if (submitted) params.set('q', submitted)
    api(`/v1/admin/users?${params}`, { token: readAccessToken() })
      .then((body) => {
        if (!cancelled) {
          setPage(body)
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
    }
  }, [submitted, offset])

  return (
    <AdminFrame title="Utilisateurs" description="Recherchez un compte, puis ouvrez son historique.">
      <form
        className="mb-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          setOffset(0)
          setSubmitted(query.trim())
          setStatus('loading')
        }}
      >
        <input
          className={`${fieldClass} h-11 sm:max-w-sm`}
          value={query}
          placeholder="E-mail ou nom"
          aria-label="Rechercher un utilisateur"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit">Rechercher</Button>
      </form>
      <PageState status={status} error={error} onRetry={() => setSubmitted((current) => current)}>
        {page && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-canvas text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">E-mail</th>
                    <th className="px-4 py-3 font-semibold">Nom</th>
                    <th className="px-4 py-3 font-semibold">Rôle</th>
                    <th className="px-4 py-3 font-semibold">Statut</th>
                    <th className="px-4 py-3 font-semibold">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {page.items.map((user) => (
                    <tr key={user.id}>
                      <td className="px-4 py-3">
                        <Link className="font-semibold text-accent" to={`/admin/utilisateurs/${user.id}`}>
                          {user.email}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{user.full_name || '—'}</td>
                      <td className="px-4 py-3">{user.is_platform_admin ? 'Admin' : 'Compte'}</td>
                      <td className="px-4 py-3">{STATUS_LABELS[user.status]}</td>
                      <td className="px-4 py-3 text-muted">{formatDate(user.created_at)}</td>
                    </tr>
                  ))}
                  {page.items.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-muted" colSpan={5}>Aucun utilisateur.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pager page={page} onOffset={setOffset} />
          </Card>
        )}
      </PageState>
    </AdminFrame>
  )
}

export function Pager({ page, onOffset }) {
  const next = page.offset + page.items.length < page.total
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
      <span className="text-muted">{page.total} résultat{page.total > 1 ? 's' : ''}</span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page.offset === 0} onClick={() => onOffset(Math.max(0, page.offset - page.limit))}>
          Précédent
        </Button>
        <Button variant="secondary" size="sm" disabled={!next} onClick={() => onOffset(page.offset + page.limit)}>
          Suivant
        </Button>
      </div>
    </div>
  )
}
