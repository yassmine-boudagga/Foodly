import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, ImagePlus, Send, Sparkles, Store, Upload } from 'lucide-react'
import { api, messageFrom, readAccessToken } from '../api'
import { OverlayEditor } from '../components/create/OverlayEditor'
import { initialOverlay, overlayPayload, overlaySummary } from '../components/create/overlay'
import { ReferenceGrid } from '../components/create/ReferenceGrid'
import { RequestComposer } from '../components/create/RequestComposer'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageState } from '../components/ui/PageState'
import { Spinner } from '../components/ui/Spinner'
import { Stepper } from '../components/ui/Stepper'
import { TextArea } from '../components/ui/Input'
import { Toggle } from '../components/ui/Toggle'
import { useToast } from '../components/ui/useToast'
import { creditsLabel, formatBytes, formatImageType } from '../labels'
import { loadProtectedImage, presetImageUrl } from '../media'
import { useSession } from '../useSession'
import customIcon from '../assets/modes/custom.webp'
import enhancerIcon from '../assets/modes/enhancer.webp'
import premiumIcon from '../assets/modes/premium.webp'

const STEPS = ['Mode de création', 'Personnalisation', 'Texte & logo', 'Aperçu & publication']
const MAX_BYTES = 10 * 1024 * 1024
const ACCEPTED = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
const SCENE_TABS = [
  ['background', 'Arrière-plan'],
  ['vessel', 'Assiette ou bol'],
  ['table', 'Table'],
  ['place', 'Lieu'],
]

const MODES = [
  {
    id: 'enhancer',
    title: 'Enhancer',
    description: 'Améliore la lumière, les couleurs et la netteté, sans changer le plat.',
    icon: enhancerIcon,
  },
  {
    id: 'custom',
    title: 'Design personnalisé',
    description: 'Changez la scène autour du plat : fond, vaisselle, table et lieu.',
    icon: customIcon,
  },
  {
    id: 'premium',
    title: 'Design Premium',
    description: 'Un rendu luxe, magazine, avec le nom du restaurant et votre message.',
    icon: premiumIcon,
  },
]

const FORMATS = [
  {
    id: 'original',
    title: 'Format d’origine',
    description: 'Garde le cadrage de votre photo.',
    shape: 'h-7 w-9',
    aspect: 'aspect-[4/5]',
    enhancerOnly: true,
  },
  {
    id: 'story',
    title: 'Story',
    description: '9:16 · Instagram et Facebook Stories',
    shape: 'h-9 w-5',
    aspect: 'aspect-[9/16]',
  },
  {
    id: 'square',
    title: 'Carré',
    description: '1:1 · Publication du fil',
    shape: 'size-8',
    aspect: 'aspect-square',
  },
  {
    id: 'landscape',
    title: 'Horizontal',
    description: '16:9 · Couverture, site web, écran',
    shape: 'h-5 w-9',
    aspect: 'aspect-video',
  },
]

function effectiveFormat(mode, chosen) {
  if (mode === 'enhancer') return chosen || 'original'
  return !chosen || chosen === 'original' ? 'square' : chosen
}

function SoonBadge() {
  return (
    <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
      Bientôt disponible
    </span>
  )
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
    </svg>
  )
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="currentColor" d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h2.6l.4-3H13v-2c0-.6.4-1 1-1z" />
    </svg>
  )
}

export default function CreateVisualPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { restaurant, restaurants, status, error, reload } = useSession()
  const pageStatus = status === 'ready' && restaurants.length === 0 ? 'empty' : status

  return (
    <PageState
      status={pageStatus}
      error={error}
      onRetry={() => reload()}
      empty={(
        <Card>
          <EmptyState
            icon={<Store className="size-6" />}
            title="Aucun restaurant"
            description="Créez un restaurant avant d’importer une photo."
            action={<Button onClick={() => navigate('/app/restaurants')}>Mes restaurants</Button>}
          />
        </Card>
      )}
    >
      {restaurant && <CreateComposer key={restaurant.id} restaurant={restaurant} toast={toast} />}
    </PageState>
  )
}

function CreateComposer({ restaurant, toast }) {
  const [mode, setMode] = useState('enhancer')
  const [chosenFormat, setChosenFormat] = useState(null)
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [asset, setAsset] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [userPrompt, setUserPrompt] = useState('')
  const [overlay, setOverlay] = useState(() => initialOverlay(restaurant))
  const [sceneTab, setSceneTab] = useState('background')
  const [scene, setScene] = useState({})
  const [premiumPlace, setPremiumPlace] = useState(null)
  const [premiumDescription, setPremiumDescription] = useState('')
  const [catalog, setCatalog] = useState([])
  const [prices, setPrices] = useState({})
  const [creditBalance, setCreditBalance] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [result, setResult] = useState(null)
  const [resultUrl, setResultUrl] = useState('')
  const [uploadingRef, setUploadingRef] = useState('')
  const inputRef = useRef(null)
  const previewRef = useRef('')
  const resultRef = useRef('')
  const pickedRef = useRef(false)
  const cost = prices[mode]
  const imageFormat = effectiveFormat(mode, chosenFormat)
  const formatOptions = FORMATS.filter((item) => mode === 'enhancer' || !item.enhancerOnly)
  const formatInfo = FORMATS.find((item) => item.id === imageFormat)
  const previewAspect = result
    ? (FORMATS.find((item) => item.id === result.image_format)?.aspect || 'aspect-[4/5]')
    : formatInfo.aspect

  useEffect(() => {
    let cancelled = false
    const token = readAccessToken()
    api(`/v1/restaurants/${restaurant.id}/assets/`, { token })
      .then(async (assets) => {
        const latest = assets.find((item) => item.kind === 'original' && item.id !== restaurant.logo_asset_id)
        if (!latest) return null
        return { latest, url: await loadProtectedImage(latest.url) }
      })
      .then((restored) => {
        if (cancelled || pickedRef.current) {
          if (restored?.url?.startsWith('blob:')) URL.revokeObjectURL(restored.url)
          if (!cancelled) setLoaded(true)
          return
        }
        if (restored) {
          previewRef.current = restored.url
          setPreviewUrl(restored.url)
          setAsset(restored.latest)
          setFile({
            name: 'Photo importée',
            type: restored.latest.content_type,
            size: restored.latest.size_bytes,
          })
        }
        setLoaded(true)
      })
      .catch(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
      if (previewRef.current.startsWith('blob:')) URL.revokeObjectURL(previewRef.current)
      if (resultRef.current.startsWith('blob:')) URL.revokeObjectURL(resultRef.current)
    }
  }, [restaurant.id, restaurant.logo_asset_id])

  useEffect(() => {
    let cancelled = false
    const token = readAccessToken()
    Promise.all([
      api('/v1/scene-presets/'),
      api('/v1/pricing/', { token }),
      api(`/v1/restaurants/${restaurant.id}/credits/`, { token }),
    ]).then(([presetList, priceList, credits]) => {
      if (cancelled) return
      setCatalog(presetList.presets.map((preset) => ({
        ...preset,
        previewUrl: presetImageUrl(preset.image_url),
      })))
      setPrices(Object.fromEntries(priceList.map((row) => [row.mode, row.credits])))
      setCreditBalance(credits.balance)
    }).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [restaurant.id])

  const currentStep = result ? 3 : asset ? 1 : 0

  async function onPick(next) {
    if (!ACCEPTED.includes(next.type)) {
      const message = 'Choisissez un JPEG, un PNG ou un WebP.'
      setUploadError(message)
      toast.error(message)
      return
    }
    if (next.size > MAX_BYTES) {
      const message = 'La photo dépasse 10 Mo.'
      setUploadError(message)
      toast.error(message)
      return
    }
    pickedRef.current = true
    if (previewRef.current.startsWith('blob:')) URL.revokeObjectURL(previewRef.current)
    const url = URL.createObjectURL(next)
    previewRef.current = url
    setFile(next)
    setPreviewUrl(url)
    setUploadError('')
    setResult(null)
    if (resultRef.current.startsWith('blob:')) URL.revokeObjectURL(resultRef.current)
    resultRef.current = ''
    setResultUrl('')
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', next)
      const saved = await api(`/v1/restaurants/${restaurant.id}/assets/`, {
        method: 'POST',
        token: readAccessToken(),
        form,
      })
      setAsset(saved)
      toast.success('Photo enregistrée.')
    } catch (requestError) {
      setAsset(null)
      const message = messageFrom(requestError)
      setUploadError(message)
      toast.error(message)
    } finally {
      setUploading(false)
    }
  }

  async function uploadReference(category, next) {
    if (!ACCEPTED.includes(next.type) || next.size > MAX_BYTES) {
      toast.error('Choisissez un JPEG, un PNG ou un WebP de 10 Mo maximum.')
      return
    }
    setUploadingRef(category)
    try {
      const form = new FormData()
      form.append('file', next)
      form.append('kind', 'reference')
      const saved = await api(`/v1/restaurants/${restaurant.id}/assets/`, {
        method: 'POST',
        token: readAccessToken(),
        form,
      })
      const option = {
        id: saved.id,
        label: 'Ma référence',
        previewUrl: URL.createObjectURL(next),
        category,
      }
      if (category === 'premium_place') setPremiumPlace(option)
      else setScene((current) => ({ ...current, [category]: option }))
      toast.success('Référence enregistrée.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setUploadingRef('')
    }
  }

  async function generate() {
    if (!asset) return
    setGenerating(true)
    const references = {}
    if (mode === 'custom') {
      for (const [key] of SCENE_TABS) {
        if (scene[key]) references[key] = scene[key].id
      }
    }
    if (mode === 'premium' && premiumPlace) references.premium_place = premiumPlace.id
    try {
      const created = await api(`/v1/restaurants/${restaurant.id}/generations/`, {
        method: 'POST',
        token: readAccessToken(),
        body: {
          asset_id: asset.id,
          mode,
          image_format: imageFormat,
          user_prompt: userPrompt.trim() || null,
          ...overlayPayload(overlay, Boolean(restaurant.logo_asset_id)),
          premium_description: mode === 'premium' ? premiumDescription.trim() || null : null,
          references: Object.keys(references).length ? references : null,
        },
      })
      const url = await loadProtectedImage(created.result_url)
      if (resultRef.current.startsWith('blob:')) URL.revokeObjectURL(resultRef.current)
      resultRef.current = url
      setResult(created)
      setResultUrl(url)
      const credits = await api(`/v1/restaurants/${restaurant.id}/credits/`, { token: readAccessToken() })
      setCreditBalance(credits.balance)
      toast.success('Visuel généré.')
    } catch (requestError) {
      toast.error(messageFrom(requestError))
    } finally {
      setGenerating(false)
      window.dispatchEvent(new Event('foodly:credits-updated'))
    }
  }

  function downloadResult() {
    if (!resultUrl) return
    const link = document.createElement('a')
    link.href = resultUrl
    link.download = 'visuel-foodly.png'
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const meta = file
    ? [formatImageType(file.type), formatBytes(file.size), asset ? `${asset.width}×${asset.height}` : null]
      .filter(Boolean)
      .join(' · ')
    : ''
  const sceneOptions = catalog.filter((preset) => preset.category === sceneTab)
  const premiumOptions = catalog.filter((preset) => preset.category === 'premium_place')
  const sceneSummary = SCENE_TABS
    .map(([key, label]) => (scene[key] ? `${label} : ${scene[key].label}` : null))
    .filter(Boolean)
  const previewSummary = [
    ...(mode === 'custom' ? sceneSummary : []),
    ...(mode === 'premium' && premiumPlace ? [`Lieu : ${premiumPlace.label}`] : []),
    ...overlaySummary(overlay, Boolean(restaurant.logo_asset_id)),
  ]

  return (
    <div>
      <h1 className="m-0 text-2xl font-extrabold tracking-tight">Créer un nouveau visuel</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Transformez votre photo en un visuel professionnel. Le plat reste identique.
      </p>
      <div className="mt-5">
        <Stepper steps={STEPS} current={currentStep} />
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="m-0 text-base font-bold">1. Choisissez votre mode de création</h2>
            <div className="mt-4 grid gap-3" role="radiogroup" aria-label="Mode de création">
              {MODES.map((item) => {
                const selected = mode === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setMode(item.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                      selected ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-line hover:border-accent/40'
                    }`}
                  >
                    <img src={item.icon} alt="" width="64" height="64" className="size-16 shrink-0 rounded-2xl" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{item.title}</span>
                      <span className="mt-0.5 block text-sm text-muted">{item.description}</span>
                      <span className="mt-1 block text-xs font-semibold text-accent">
                        {prices[item.id] == null ? '' : creditsLabel(prices[item.id])}
                      </span>
                    </span>
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-accent' : 'border-line'}`}>
                      {selected && <span className="size-2.5 rounded-full bg-accent" />}
                    </span>
                  </button>
                )
              })}
            </div>

            <h2 className="m-0 mt-8 border-t border-line pt-6 text-base font-bold">Format du visuel</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Format du visuel">
              {formatOptions.map((item) => {
                const selected = imageFormat === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setChosenFormat(item.id)}
                    className={`grid justify-items-center gap-2 rounded-2xl border p-3 text-center transition ${
                      selected ? 'border-accent bg-accent/5 ring-2 ring-accent/20' : 'border-line hover:border-accent/40'
                    }`}
                  >
                    <span className="grid h-10 place-items-center">
                      <span className={`rounded-md border-2 ${item.shape} ${selected ? 'border-accent bg-accent/15' : 'border-muted/50'}`} />
                    </span>
                    <span className="text-sm font-semibold">{item.title}</span>
                    <span className="text-xs text-muted">{item.description}</span>
                  </button>
                )
              })}
            </div>

            <h2 className="m-0 mt-8 border-t border-line pt-6 text-base font-bold">2. Téléchargez votre photo</h2>
            <div
              className={`mt-4 rounded-2xl border border-dashed p-4 ${dragging ? 'border-accent bg-accent/5' : 'border-line'}`}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                const next = event.dataTransfer.files?.[0]
                if (next) onPick(next)
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const next = event.target.files?.[0]
                  event.target.value = ''
                  if (next) onPick(next)
                }}
              />
              {!loaded ? (
                <div className="grid place-items-center py-8 text-accent" role="status">
                  <Spinner />
                  <span className="sr-only">Chargement de la photo</span>
                </div>
              ) : file ? (
                <div className="flex items-center gap-3">
                  <img src={previewUrl} alt="" className="size-16 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{file.name}</p>
                    <p className="text-xs text-muted">{meta}</p>
                    <p className={`mt-1 text-xs font-medium ${uploadError ? 'text-red-600' : 'text-emerald-700'}`}>
                      {uploading ? 'Envoi en cours…' : uploadError || (asset ? 'Enregistrée' : '')}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={uploading}>
                    {uploading ? <Spinner className="size-4" /> : 'Changer'}
                  </Button>
                </div>
              ) : (
                <button type="button" className="grid w-full justify-items-center gap-2 py-6 text-center" onClick={() => inputRef.current?.click()}>
                  <span className="grid size-11 place-items-center rounded-2xl bg-accent/10 text-accent">
                    <Upload className="size-5" />
                  </span>
                  <span className="text-sm font-semibold">Glissez une photo ou parcourez vos fichiers</span>
                  <span className="text-xs text-muted">JPEG, PNG ou WebP · 10 Mo maximum</span>
                </button>
              )}
            </div>
          </Card>

          <div className="lg:hidden">
            <Preview
              restaurant={restaurant}
              previewUrl={resultUrl || previewUrl}
              uploading={uploading}
              generating={generating}
              result={result}
              balance={creditBalance}
              cost={cost}
              aspect={previewAspect}
              formatLabel={result ? null : formatInfo.title}
              canGenerate={Boolean(asset) && !uploading}
              summary={previewSummary}
              onGenerate={generate}
              onDownload={downloadResult}
            />
          </div>

          <Card className="space-y-6 p-5 sm:p-6">
            <RequestComposer mode={mode} value={userPrompt} onChange={setUserPrompt} />

            {mode === 'custom' && (
              <section className="border-t border-line pt-6">
                <h2 className="m-0 text-base font-bold">Scène</h2>
                <p className="mt-1 text-sm text-muted">
                  Le plat reste le même. Vous pouvez changer le fond, la vaisselle, la table et le lieu.
                </p>
                <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Catégories de scène">
                  {SCENE_TABS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={sceneTab === key}
                      onClick={() => setSceneTab(key)}
                      className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                        sceneTab === key ? 'bg-accent text-white' : 'bg-canvas text-muted'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  <ReferenceGrid
                    label={SCENE_TABS.find(([key]) => key === sceneTab)?.[1]}
                    options={[
                      ...sceneOptions,
                      ...(scene[sceneTab]?.previewUrl?.startsWith('blob:') ? [scene[sceneTab]] : []),
                    ]}
                    value={scene[sceneTab] || null}
                    onChange={(option) => setScene((current) => ({ ...current, [sceneTab]: option }))}
                    onUpload={(fileToUpload) => uploadReference(sceneTab, fileToUpload)}
                    uploading={uploadingRef === sceneTab}
                  />
                </div>
              </section>
            )}

            {mode === 'premium' && (
              <section className="border-t border-line pt-6">
                <h2 className="m-0 text-base font-bold">Lieu de luxe</h2>
                <p className="mt-1 text-sm text-muted">
                  Choisissez un lieu, décrivez-le, ou laissez les deux vides pour un style luxe par défaut.
                  Coût : {cost == null ? '…' : creditsLabel(cost)}.
                </p>
                <div className="mt-4">
                  <ReferenceGrid
                    label="Galerie"
                    options={[
                      ...premiumOptions,
                      ...(premiumPlace?.previewUrl?.startsWith('blob:') ? [premiumPlace] : []),
                    ]}
                    value={premiumPlace}
                    onChange={setPremiumPlace}
                    onUpload={(fileToUpload) => uploadReference('premium_place', fileToUpload)}
                    uploading={uploadingRef === 'premium_place'}
                  />
                </div>
                <div className="mt-4">
                  <TextArea
                    label="Décrivez le lieu (optionnel)"
                    value={premiumDescription}
                    maxLength={300}
                    placeholder="Ex. un rooftop la nuit, lumières chaudes, vue sur la ville"
                    hint={`${premiumDescription.length}/300`}
                    onChange={(event) => setPremiumDescription(event.target.value)}
                  />
                </div>
              </section>
            )}

            <OverlayEditor overlay={overlay} onChange={setOverlay} restaurant={restaurant} mode={mode} />

            <section className="border-t border-line pt-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="m-0 text-base font-bold">Réseaux, date et publication</h2>
                <SoonBadge />
              </div>
              <div className="pointer-events-none grid gap-4 opacity-60">
                <Toggle disabled checked={false} label={<span className="inline-flex items-center gap-2"><InstagramIcon /> Instagram</span>} description={`Page : ${restaurant.name}`} />
                <Toggle disabled checked={false} label={<span className="inline-flex items-center gap-2"><FacebookIcon /> Facebook</span>} description={`Page : ${restaurant.name}`} />
                <div className="grid gap-2 text-sm">
                  <label className="flex items-center gap-2"><input type="radio" disabled name="schedule" defaultChecked /> Publier maintenant</label>
                  <label className="flex items-center gap-2"><input type="radio" disabled name="schedule" /> Programmer la publication</label>
                </div>
              </div>
            </section>
          </Card>
        </div>

        <aside className="mt-6 hidden lg:mt-0 lg:block">
          <div className="lg:sticky lg:top-24">
            <Preview
              restaurant={restaurant}
              previewUrl={resultUrl || previewUrl}
              uploading={uploading}
              generating={generating}
              result={result}
              balance={creditBalance}
              cost={cost}
              aspect={previewAspect}
              formatLabel={result ? null : formatInfo.title}
              canGenerate={Boolean(asset) && !uploading}
              summary={previewSummary}
              onGenerate={generate}
              onDownload={downloadResult}
            />
          </div>
        </aside>
      </div>
    </div>
  )
}

function Preview({
  restaurant,
  previewUrl,
  uploading,
  generating,
  result,
  balance,
  cost,
  aspect,
  formatLabel,
  canGenerate,
  summary,
  onGenerate,
  onDownload,
}) {
  const short = balance != null && cost != null && balance < cost
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="m-0 text-base font-bold">{result ? 'Visuel généré' : 'Aperçu du visuel'}</h2>
        <p className="text-right text-xs font-semibold text-accent">
          Solde {balance == null ? '…' : creditsLabel(balance)}
        </p>
      </div>
      <div className="relative mt-4 overflow-hidden rounded-2xl bg-navy">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={result ? 'Visuel généré' : 'Photo importée'}
            className={`${aspect} w-full ${result ? 'object-contain' : 'object-cover'}`}
          />
        ) : (
          <div className={`grid ${aspect} place-items-center text-white/70`}>
            <div className="grid justify-items-center gap-2 px-6 text-center">
              <ImagePlus className="size-8" />
              <p className="text-sm">Importez une photo pour la prévisualiser.</p>
            </div>
          </div>
        )}
        {generating && (
          <div className="absolute inset-0 grid place-items-center bg-navy/70 text-white" role="status">
            <div className="grid justify-items-center gap-2">
              <Spinner />
              <p className="text-sm font-semibold">Génération en cours…</p>
            </div>
          </div>
        )}
      </div>
      {formatLabel && <p className="mt-2 text-xs text-muted">Format : {formatLabel}</p>}
      <p className="mt-3 text-sm font-semibold">{restaurant.name}</p>
      <p className="text-xs text-muted">{restaurant.address || 'Adresse non renseignée'}</p>
      {summary.length > 0 && (
        <ul className="mt-2 grid gap-1 text-xs text-muted">
          {summary.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">
        {uploading
          ? 'Envoi de la photo…'
          : result
            ? `Généré avec ${result.model === 'fake-demo' ? 'l’aperçu démo' : result.model}.`
            : 'Le plat de la photo ne sera pas modifié.'}
      </p>
      <p className="mt-2 text-sm font-semibold">
        Coût : {cost == null ? '…' : creditsLabel(cost)}
      </p>
      {short && <p className="mt-1 text-xs text-red-600">Solde insuffisant pour ce mode.</p>}
      <div className="mt-4 grid gap-2">
        <Button className="w-full" onClick={onGenerate} loading={generating} disabled={!canGenerate || short || generating}>
          <Sparkles className="size-4" /> {result ? 'Régénérer' : 'Générer'}
        </Button>
        {result && (
          <Button variant="secondary" className="w-full" onClick={onDownload}>
            <Download className="size-4" /> Télécharger
          </Button>
        )}
        <div className="flex justify-end"><SoonBadge /></div>
        <Button className="w-full" disabled>
          <Send className="size-4" /> Publier sur Instagram et Facebook
        </Button>
      </div>
    </Card>
  )
}
