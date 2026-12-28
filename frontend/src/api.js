export const ACCESS_TOKEN_KEY = 'foodly_access_token'
export const REFRESH_TOKEN_KEY = 'foodly_refresh_token'
export const RESTAURANT_KEY = 'foodly_restaurant_id'

const COPY = {
  restaurant_limit_reached: 'Vous avez atteint le nombre maximum de restaurants.',
  email_already_registered: 'Un compte existe déjà avec cet e-mail.',
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  invalid_current_password: 'Le mot de passe actuel est incorrect.',
  account_suspended: 'Ce compte est suspendu.',
  restaurant_suspended: 'Ce restaurant est suspendu. Aucune modification n’est possible.',
  asset_too_large: 'La photo dépasse la taille autorisée (10 Mo).',
  unsupported_image_type: 'Seuls les JPEG, PNG et WebP sont acceptés.',
  invalid_image: 'Ce fichier n’est pas une image valide.',
  forbidden: 'Vous n’avez pas le droit de faire cette action.',
  asset_not_found: 'Cette photo est introuvable.',
  restaurant_not_found: 'Ce restaurant est introuvable.',
  insufficient_credits: 'Crédits insuffisants pour cette génération.',
  image_provider_error: 'La génération a échoué. Vos crédits ont été recrédités.',
  image_provider_unconfigured: 'La génération d’image n’est pas configurée.',
  invalid_reference: 'Cette référence ne peut pas être utilisée.',
  invalid_source_asset: 'Choisissez une photo originale du plat.',
  generation_not_found: 'Ce visuel est introuvable.',
  invalid_join_code: 'Ce code est invalide ou a expiré.',
  join_request_not_found: 'Cette demande d’adhésion est introuvable.',
  team_member_not_found: 'Ce membre est introuvable.',
  team_conflict: 'Cette action sur l’équipe ne peut plus être effectuée.',
  notification_not_found: 'Cette notification est introuvable.',
  asset_in_use: 'Cette photo est utilisée par un visuel.',
  unknown_mode: 'Mode inconnu.',
  generation_in_progress: 'Ce visuel est encore en cours de génération.',
}
const PROVIDER_COPY = {
  image_refused: 'Le fournisseur a refusé la photo. Choisissez une autre image.',
  provider_unavailable: 'Le fournisseur d’images est indisponible. Réessayez plus tard.',
  provider_timeout: 'Le fournisseur d’images met trop de temps à répondre. Réessayez.',
  provider_error: 'Le fournisseur n’a pas pu générer le visuel.',
}

export class ApiError extends Error {
  constructor(message, status, code, reason) {
    super(message)
    this.status = status
    this.code = code
    this.reason = reason
  }
}

export function readAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY)
}

export function saveSession(tokens) {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token)
  localStorage.removeItem('foodly_account')
}

export function clearSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(RESTAURANT_KEY)
  localStorage.removeItem('foodly_account')
}

let refreshInFlight = null

export function refreshAccessToken() {
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  if (!refreshToken) return Promise.resolve(null)
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    }).then(async (response) => {
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new ApiError(
          data.error?.message ?? 'La requête a échoué.',
          response.status,
          data.error?.code,
          data.error?.reason,
        )
      }
      saveSession(data)
      return data.access_token
    }).catch((error) => {
      if (error instanceof ApiError) throw error
      throw new ApiError('Connexion impossible. Réessayez dans un instant.', 0, 'network')
    }).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

export function messageFrom(error) {
  if (!(error instanceof ApiError)) {
    return 'Connexion impossible. Réessayez dans un instant.'
  }
  if (PROVIDER_COPY[error.reason]) return PROVIDER_COPY[error.reason]
  if (COPY[error.code]) return COPY[error.code]
  if (error.status === 422) return 'Vérifiez les informations saisies.'
  return error.message || 'La requête a échoué.'
}

export async function api(path, { method = 'GET', token, body, form } = {}) {
  let payload
  const headers = { Accept: 'application/json' }
  if (form) {
    payload = form
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  async function send(accessToken) {
    const requestHeaders = { ...headers }
    if (accessToken) requestHeaders.Authorization = `Bearer ${accessToken}`
    try {
      return await fetch(`/api${path}`, { method, headers: requestHeaders, body: payload })
    } catch {
      throw new ApiError('Connexion impossible. Réessayez dans un instant.', 0, 'network')
    }
  }

  let response = await send(token)
  if (response.status === 401 && token && path !== '/v1/auth/refresh') {
    const refreshedToken = await refreshAccessToken()
    if (refreshedToken) response = await send(refreshedToken)
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new ApiError(
      data.error?.message ?? 'La requête a échoué.',
      response.status,
      data.error?.code,
      data.error?.reason,
    )
  }
  return data
}
