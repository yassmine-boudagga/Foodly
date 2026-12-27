// Text-on-visual state for the design modes, and its mapping to the API request.

export const CTA_PRESETS = ['Réservez une table', 'Commandez maintenant', 'Découvrez le menu', 'Venez nous voir']

/** Text on the visual starts off: the owner switches on only what they want written. */
export function initialOverlay(restaurant) {
  return {
    enabled: false,
    name: { on: true, value: restaurant?.name || '' },
    address: { on: false, value: restaurant?.address || '' },
    phone: { on: false, value: restaurant?.phone || '' },
    logo: { on: Boolean(restaurant?.logo_asset_id) },
    promo: { on: false, value: '' },
    cta: { on: false, value: CTA_PRESETS[0] },
  }
}

function chosen(item) {
  return item.on && item.value.trim() ? item.value.trim() : null
}

/** The request fields for POST /generations. Nothing is required. */
export function overlayPayload(overlay, hasLogo) {
  const on = overlay.enabled
  return {
    promo_message: on ? chosen(overlay.promo) : null,
    cta: on ? chosen(overlay.cta) : null,
    overlay: {
      restaurant_name: on ? chosen(overlay.name) : null,
      address: on ? chosen(overlay.address) : null,
      phone: on ? chosen(overlay.phone) : null,
      include_logo: on && overlay.logo.on && hasLogo,
    },
  }
}

/** Short lines for the preview card: what will be written on the image. */
export function overlaySummary(overlay, hasLogo) {
  if (!overlay.enabled) return ['Image seule : aucun texte, logo ni bouton']
  const payload = overlayPayload(overlay, hasLogo)
  const parts = [
    payload.overlay.restaurant_name && 'nom',
    payload.promo_message && 'message',
    payload.cta && 'bouton',
    payload.overlay.address && 'adresse',
    payload.overlay.phone && 'téléphone',
    payload.overlay.include_logo && 'logo',
  ].filter(Boolean)
  return [parts.length ? `Sur l’image : ${parts.join(', ')}` : 'Image seule : aucun élément coché']
}
