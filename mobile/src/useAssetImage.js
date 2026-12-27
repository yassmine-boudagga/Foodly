import { useEffect, useState } from 'react'
import { downloadAsset } from './api'

// Local URI of a private image, or null while loading or after a failure.
// Changing retryKey (for example after a list reload) tries a failed image again.
export default function useAssetImage(restaurantId, assetId, retryKey) {
  const [loaded, setLoaded] = useState(null)

  useEffect(() => {
    let active = true
    if (restaurantId && assetId) {
      downloadAsset(restaurantId, assetId).then((uri) => {
        if (active) setLoaded({ assetId, uri })
      }).catch((error) => {
        if (__DEV__) console.warn('[image] load failed', error?.message)
      })
    }
    return () => { active = false }
  }, [restaurantId, assetId, retryKey])

  return loaded && loaded.assetId === assetId ? loaded.uri : null
}
