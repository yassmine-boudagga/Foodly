import { useState } from 'react'
import { Image, Text, View } from 'react-native'
import useAssetImage from './useAssetImage'

export function restaurantInitials(name) {
  return (name || 'R')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

export default function RestaurantLogo({ restaurant, size = 40, style }) {
  const assetId = restaurant?.logo_asset_id
  const key = `${restaurant?.id ?? ''}:${assetId ?? ''}`
  return <ProtectedRestaurantLogo key={key} restaurant={restaurant} size={size} style={style} />
}

function ProtectedRestaurantLogo({ restaurant, size, style }) {
  const uri = useAssetImage(restaurant?.id, restaurant?.logo_asset_id)
  const [failed, setFailed] = useState(false)

  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 4, backgroundColor: C.accentSoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      {uri && !failed ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" onError={() => setFailed(true)} />
      ) : (
        <Text style={{ color: C.accent, fontSize: Math.max(11, size * 0.32), fontWeight: '900' }}>
          {restaurantInitials(restaurant?.name)}
        </Text>
      )}
    </View>
  )
}

const C = {
  accent: '#5b46f0',
  accentSoft: '#eeecff',
}
