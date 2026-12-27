import { readAccessToken } from './api'

export async function loadProtectedImage(url) {
  if (!url) return ''
  if (/^https?:\/\//.test(url)) return url
  const token = readAccessToken()
  const response = await fetch(`/api${url}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) throw new Error('image')
  return URL.createObjectURL(await response.blob())
}

export function presetImageUrl(path) {
  if (!path) return ''
  if (/^https?:\/\//.test(path)) return path
  return `/api${path}`
}
