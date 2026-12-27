import { useEffect, useState } from 'react'
import { api, readAccessToken } from '../api'
import { initials } from '../labels'
import { loadProtectedImage } from '../media'

export default function RestaurantLogo({ restaurant, className = '' }) {
  const key = `${restaurant?.id ?? ''}:${restaurant?.logo_asset_id ?? ''}`
  return <RestaurantLogoImage key={key} restaurant={restaurant} className={className} />
}

function RestaurantLogoImage({ restaurant, className }) {
  const [imageUrl, setImageUrl] = useState('')

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''
    if (!restaurant?.logo_asset_id) return undefined

    api(
      `/v1/restaurants/${restaurant.id}/assets/${restaurant.logo_asset_id}`,
      { token: readAccessToken() },
    ).then((asset) => loadProtectedImage(asset.url)).catch(() => null).then((url) => {
      if (!url) return
      if (cancelled) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      } else {
        objectUrl = url.startsWith('blob:') ? url : ''
        setImageUrl(url)
      }
    })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [restaurant?.id, restaurant?.logo_asset_id])

  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden bg-accent/10 text-xs font-bold text-accent ${className}`}>
      {imageUrl ? (
        <img src={imageUrl} alt={`Logo de ${restaurant.name}`} className="size-full object-contain" />
      ) : (
        initials(restaurant?.name)
      )}
    </span>
  )
}
