import * as FileSystem from 'expo-file-system/legacy'
import * as SecureStore from 'expo-secure-store'

const ACCESS_TOKEN_KEY = 'foodly_access_token'
const REFRESH_TOKEN_KEY = 'foodly_refresh_token'
const RESTAURANT_KEY = 'foodly_restaurant_id'
const DEFAULT_TIMEOUT_MS = 15_000
const ASSET_CACHE_DIR = `${FileSystem.cacheDirectory}foodly-assets/`
let refreshInFlight = null
const assetDownloads = new Map()
const ERROR_MESSAGES = {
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
  image_provider_error: 'Le fournisseur n’a pas pu générer le visuel.',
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
const PROVIDER_MESSAGES = {
  image_refused: 'Le fournisseur a refusé la photo. Choisissez une autre image.',
  provider_unavailable: 'Le fournisseur d’images est indisponible. Réessayez plus tard.',
  provider_timeout: 'Le fournisseur d’images met trop de temps à répondre. Réessayez.',
  provider_error: 'Le fournisseur n’a pas pu générer le visuel.',
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export function getBaseUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '')
  if (!configured) {
    throw new ApiError('Configurez EXPO_PUBLIC_API_URL avec l’adresse de votre backend.', 0, 'missing_api_url')
  }
  return configured
}

export function absoluteUrl(path) {
  if (/^https?:\/\//i.test(path)) return path
  return `${getBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`
}

export function saveSession(tokens) {
  return Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.access_token),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refresh_token),
  ])
}

export async function clearSession() {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(RESTAURANT_KEY),
    FileSystem.deleteAsync(ASSET_CACHE_DIR, { idempotent: true }).catch(() => {}),
  ])
}

export function getAccessToken() {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
}

export function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
}

export async function refreshAccessToken() {
  if (!(await refreshTokens())) return null
  return getAccessToken()
}

async function parseResponse(response) {
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const code = data.error?.code
    const message = PROVIDER_MESSAGES[data.error?.reason]
      || ERROR_MESSAGES[code]
      || (response.status === 422 ? 'Vérifiez les informations saisies.' : null)
      || (response.status >= 500
        ? `Le serveur a rencontré une erreur (HTTP ${response.status}). Réessayez plus tard.`
        : `La requête a échoué (HTTP ${response.status}).`)
    if (__DEV__) {
      console.error('[api] response error', {
        status: response.status,
        code,
        technicalMessage: data.error?.message,
      })
    }
    throw new ApiError(
      message,
      response.status,
      data.error?.reason || code,
    )
  }
  return data
}

function isNetworkFailure(error) {
  return /network request failed|failed to fetch|networkerror|load failed/i.test(
    String(error?.message || ''),
  )
}

async function fetchWithTimeout(url, options, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (__DEV__) console.error('[api] fetch failed', error)
    if (controller.signal.aborted) {
      throw new ApiError(
        `Le serveur à ${url} ne répond pas après ${Math.round(timeoutMs / 1000)} secondes. Vérifiez l’adresse API et que le backend est accessible depuis votre appareil.`,
        0,
        'timeout',
      )
    }
    if (isNetworkFailure(error)) {
      throw new ApiError(
        `Impossible de joindre l’API à ${url}. Vérifiez que le backend est démarré et accessible depuis votre appareil.`,
        0,
        'network',
      )
    }
    throw new ApiError(
      'La requête n’a pas pu être envoyée. Vérifiez le fichier et réessayez.',
      0,
      'request_error',
    )
  } finally {
    clearTimeout(timer)
  }
}

async function refreshTokens() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = await getRefreshToken()
      if (!refreshToken) return false
      const url = absoluteUrl('/v1/auth/refresh')
      const response = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!response.ok) {
        if (response.status === 401 || response.status === 422) {
          await clearSession()
          return false
        }
        await parseResponse(response)
      }
      await saveSession(await parseResponse(response))
      return true
    })().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

export async function api(
  path,
  {
    method = 'GET',
    body,
    form,
    token,
    auth = true,
    retry = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {},
) {
  const headers = { Accept: 'application/json' }
  const accessToken = token || (auth ? await getAccessToken() : null)
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  let payload
  if (form) {
    payload = form
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  const url = absoluteUrl(path)
  const response = await fetchWithTimeout(url, { method, headers, body: payload }, timeoutMs)

  if (response.status === 401 && auth && retry) {
    if (await refreshTokens()) return api(path, { method, body, form, auth, retry: false, timeoutMs })
    await clearSession()
  }
  return parseResponse(response)
}

async function fetchAssetFile(restaurantId, assetId) {
  const target = `${ASSET_CACHE_DIR}${assetId}`
  if ((await FileSystem.getInfoAsync(target)).exists) return target
  await FileSystem.makeDirectoryAsync(ASSET_CACHE_DIR, { intermediates: true })

  const url = absoluteUrl(`/v1/restaurants/${restaurantId}/assets/${assetId}/content`)
  const partial = `${target}.part`
  const download = (token) => FileSystem.downloadAsync(url, partial, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })

  let result = await download(await getAccessToken())
  if (result.status === 401) {
    const token = await refreshAccessToken()
    if (token) result = await download(token)
  }
  if (result.status !== 200) {
    await FileSystem.deleteAsync(partial, { idempotent: true })
    throw new ApiError(`L’image n’a pas pu être chargée (HTTP ${result.status}).`, result.status, 'asset_download')
  }
  await FileSystem.moveAsync({ from: partial, to: target })
  return target
}

// Returns a local file URI for a private image. Bytes always come through the API, never
// from a storage URL (which may point to localhost), and an expired token is renewed.
export function downloadAsset(restaurantId, assetId) {
  if (!assetDownloads.has(assetId)) {
    assetDownloads.set(assetId, fetchAssetFile(restaurantId, assetId).finally(() => {
      assetDownloads.delete(assetId)
    }))
  }
  return assetDownloads.get(assetId)
}

/** Removes the local copy of an image that was deleted on the server. */
export function forgetAsset(assetId) {
  return FileSystem.deleteAsync(`${ASSET_CACHE_DIR}${assetId}`, { idempotent: true }).catch(() => {})
}
