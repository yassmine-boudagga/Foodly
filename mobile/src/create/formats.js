// Output formats, same ids and rules as the web page. previewWidth keeps tall shapes on screen.
export const FORMATS = [
  { id: 'original', title: 'Format d’origine', description: 'Garde le cadrage de votre photo.', ratio: 4 / 5, previewWidth: '80%', enhancerOnly: true },
  { id: 'story', title: 'Story', description: '9:16 · Instagram et Facebook Stories', ratio: 9 / 16, previewWidth: '60%' },
  { id: 'square', title: 'Carré', description: '1:1 · Publication du fil', ratio: 1, previewWidth: '100%' },
  { id: 'landscape', title: 'Horizontal', description: '16:9 · Couverture, site web, écran', ratio: 16 / 9, previewWidth: '100%' },
]

export function formatById(id) {
  return FORMATS.find((item) => item.id === id)
}

export function effectiveFormat(mode, chosen) {
  if (mode === 'enhancer') return chosen || 'original'
  return !chosen || chosen === 'original' ? 'square' : chosen
}
