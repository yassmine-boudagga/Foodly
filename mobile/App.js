import { useCallback, useEffect, useRef, useState } from 'react'
import * as SecureStore from 'expo-secure-store'
import { File } from 'expo-file-system'
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { fetch as expoFetch } from 'expo/fetch'
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { saveSession, clearSession, getAccessToken, getRefreshToken, refreshAccessToken, api, absoluteUrl, downloadAsset, forgetAsset } from './src/api'
import useAssetImage from './src/useAssetImage'
import FormatPicker from './src/create/FormatPicker'
import OverlayEditor from './src/create/OverlayEditor'
import RequestComposer from './src/create/RequestComposer'
import { effectiveFormat, formatById } from './src/create/formats'
import { initialOverlay, overlayPayload, overlaySummary } from './src/create/overlay'
import RestaurantLogo from './src/RestaurantLogo'

const C = {
  navy: '#1b2036',
  accent: '#5b46f0',
  accentSoft: '#eeecff',
  canvas: '#f3f5fb',
  ink: '#1c2233',
  muted: '#6b7289',
  line: '#e7e9f2',
  white: '#ffffff',
  green: '#16834b',
  red: '#bd3545',
}

async function shareLink(item, reportError) {
  if (!item.share_token) return
  const url = absoluteUrl(`/v1/publications/${item.share_token}`)
  try {
    await Share.share({ message: `Mon visuel Foodly : ${url}`, url })
  } catch (shareError) {
    reportError(messageOf(shareError))
  }
}

function formatTeamCode(value) {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  return raw.length > 3 ? `${raw.slice(0, 3)}-${raw.slice(3)}` : raw
}

const TABS = [
  ['home', 'Accueil', '⌂'],
  ['create', 'Créer', '＋'],
  ['publications', 'Visuels', '▧'],
  ['team', 'Équipe', '♧'],
  ['more', 'Plus', '•••'],
]
const SCENE_TABS = [
  ['background', 'Arrière-plan'],
  ['vessel', 'Assiette ou bol'],
  ['table', 'Table'],
  ['place', 'Lieu'],
]
const CREATE_STEPS = ['Mode', 'Personnalisation', 'Texte & logo', 'Aperçu']
const MODES = [
  ['enhancer', 'Enhancer', 'Améliore la lumière, les couleurs et la netteté, sans changer le plat.', require('./assets/modes/enhancer.webp')],
  ['custom', 'Design personnalisé', 'Changez la scène autour du plat : fond, vaisselle, table et lieu.', require('./assets/modes/custom.webp')],
  ['premium', 'Design Premium', 'Un rendu luxe, magazine, avec le nom du restaurant et votre message.', require('./assets/modes/premium.webp')],
]
const MAX_IMAGE_BYTES = 10 * 1024 * 1024

async function prepareImageForUpload(uri) {
  const converted = await ImageManipulator.manipulateAsync(uri, [], {
    compress: 0.88,
    format: ImageManipulator.SaveFormat.JPEG,
  })
  const info = await FileSystem.getInfoAsync(converted.uri)
  if (info.size > MAX_IMAGE_BYTES) {
    throw new Error('La photo dépasse 10 Mo après préparation. Choisissez une image plus petite.')
  }
  return { uri: converted.uri, name: `foodly-${Date.now()}.jpg`, type: 'image/jpeg' }
}

async function uploadImageAsset(restaurantId, uri, kind = 'original') {
  const prepared = await prepareImageForUpload(uri)
  const form = new FormData()
  form.append('file', new File(prepared.uri), prepared.name)
  form.append('kind', kind)
  return api(`/v1/restaurants/${restaurantId}/assets/`, {
    method: 'POST',
    form,
    timeoutMs: 60_000,
  })
}

function creditsLabel(count) {
  return count == null ? '…' : `${count} crédit${count === 1 ? '' : 's'}`
}

function photoMeta(asset) {
  const type = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WEBP' }[asset.content_type] || 'Image'
  const size = asset.size_bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(asset.size_bytes / 1024))} Ko`
    : `${(asset.size_bytes / (1024 * 1024)).toFixed(1)} Mo`
  return `${type} · ${size} · ${asset.width}×${asset.height}`
}

async function exportVisual(restaurantId, generation) {
  const asset = await api(`/v1/restaurants/${restaurantId}/assets/${generation.result_asset_id}`)
  const ext = { 'image/jpeg': 'jpg', 'image/webp': 'webp' }[asset.content_type] || 'png'
  const source = await downloadAsset(restaurantId, generation.result_asset_id)
  const exportUri = `${FileSystem.cacheDirectory}foodly-${generation.id}.${ext}`
  await FileSystem.copyAsync({ from: source, to: exportUri })
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(exportUri, { mimeType: asset.content_type, dialogTitle: 'Exporter le visuel' })
  } else {
    Alert.alert('Image téléchargée', 'Le fichier est prêt dans le stockage temporaire de l’application.')
  }
}

function messageOf(error) {
  if (error?.code === 'validation_error') return 'Vérifiez les informations saisies.'
  if (error?.code === 'network' || error?.code === 'timeout') return error.message
  if (error?.code === 'image_refused') return 'Le fournisseur a refusé la photo. Choisissez une autre image.'
  if (error?.code === 'provider_unavailable') return 'Le fournisseur d’images est indisponible. Réessayez plus tard.'
  if (error?.code === 'provider_timeout') return 'Le fournisseur d’images met trop de temps à répondre. Réessayez.'
  return error?.message || 'Une erreur est survenue. Réessayez.'
}

function Button({ title, onPress, variant = 'primary', disabled = false, small = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Text style={[styles.buttonText, variant !== 'primary' && styles.buttonTextDark]}>{title}</Text>
    </Pressable>
  )
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline,
  autoCapitalize = 'none',
  autoCorrect = false,
  editable = true,
  maxLength,
  returnKeyType = 'done',
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        editable={editable}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.muted}
        returnKeyType={returnKeyType}
        secureTextEntry={secureTextEntry}
        style={[styles.input, !editable && styles.inputReadOnly, multiline && styles.multiline]}
        value={value}
      />
    </View>
  )
}

function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>
}

function Heading({ title, subtitle, right }) {
  return (
    <View style={styles.headingRow}>
      <View style={styles.flex}>
        <Text style={styles.heading}>{title}</Text>
        {subtitle ? <Text style={styles.subheading}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  )
}

function ErrorText({ children }) {
  return children ? <Text accessibilityRole="alert" style={styles.error}>{children}</Text> : null
}

function Loading({ label = 'Chargement…' }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={C.accent} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  )
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setError('')
    setBusy(true)
    try {
      const path = mode === 'login' ? '/v1/auth/login' : '/v1/auth/register'
      const body = mode === 'login'
        ? { email: email.trim(), password }
        : { email: email.trim(), password, full_name: fullName.trim() || null }
      const result = await api(path, { method: 'POST', body, auth: false })
      await saveSession(result.tokens)
      await onAuthenticated()
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={styles.authScreen} edges={['top', 'bottom']}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.authScreen}>
      <ScrollView contentContainerStyle={styles.authContent} keyboardShouldPersistTaps="handled">
        <Image source={require('./assets/icon.png')} style={styles.authBrandImage} />
        <Text style={styles.brandTitle}>Foodly</Text>
        <Text style={styles.authIntro}>Des visuels professionnels pour votre restaurant.</Text>
        <Card style={styles.authCard}>
          <Text style={styles.sectionTitle}>{mode === 'login' ? 'Bon retour !' : 'Créer un compte'}</Text>
          {mode === 'signup' && (
            <Field label="Nom complet" value={fullName} onChangeText={setFullName} placeholder="Votre nom" autoCapitalize="words" />
          )}
          <Field label="E-mail" value={email} onChangeText={setEmail} placeholder="vous@exemple.com" keyboardType="email-address" />
          <Field label="Mot de passe" value={password} onChangeText={setPassword} placeholder="8 caractères minimum" secureTextEntry />
          <ErrorText>{error}</ErrorText>
          <Button title={busy ? 'Connexion…' : mode === 'login' ? 'Se connecter' : 'Créer mon compte'} onPress={submit} disabled={busy || !email || !password} />
          <Pressable onPress={() => { setError(''); setMode(mode === 'login' ? 'signup' : 'login') }}>
            <Text style={styles.authSwitch}>
              {mode === 'login' ? 'Pas encore de compte ? ' : 'Déjà inscrit ? '}
              <Text style={styles.linkText}>{mode === 'login' ? 'Créer un compte' : 'Se connecter'}</Text>
            </Text>
          </Pressable>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function HomeScreen({ user, restaurants, restaurant, onSelectRestaurant, onNavigate, refreshKey }) {
  const [credits, setCredits] = useState(null)
  const [generations, setGenerations] = useState([])
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!restaurant) {
      setCredits(null)
      setGenerations([])
      return
    }
    setError('')
    try {
      const [balance, rows] = await Promise.all([
        api(`/v1/restaurants/${restaurant.id}/credits/`),
        api(`/v1/restaurants/${restaurant.id}/generations/`),
      ])
      setCredits(balance.balance)
      setGenerations(rows.slice(0, 3))
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }, [restaurant])

  useEffect(() => { load() }, [load, refreshKey])

  async function refresh() {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.accent} />}
    >
      <Text style={styles.eyebrow}>ESPACE RESTAURANT</Text>
      <Heading title={`Bonjour${user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''}`} subtitle="Prêt à créer votre prochain visuel ?" />
      {restaurants.length > 0 ? (
        <Card>
          <Text style={styles.fieldLabel}>Restaurant actif</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {restaurants.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => onSelectRestaurant(item.id)}
                style={[styles.chip, item.id === restaurant?.id && styles.chipSelected]}
              >
                <RestaurantLogo restaurant={item} size={24} style={styles.restaurantChipLogo} />
                <Text style={[styles.chipText, item.id === restaurant?.id && styles.chipTextSelected]}>{item.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.muted}>{restaurant?.my_role === 'owner' ? 'Propriétaire' : 'Membre'} · Solde : {credits ?? '—'} crédits</Text>
        </Card>
      ) : (
        <Card>
          <Text style={styles.sectionTitle}>Commencez par créer un restaurant</Text>
          <Text style={styles.muted}>Votre espace de travail et vos visuels seront associés à un établissement.</Text>
          <Button title="Créer un restaurant" onPress={() => onNavigate('restaurants')} />
        </Card>
      )}
      <ErrorText>{error}</ErrorText>
      {restaurant ? (
        <>
          <View style={styles.quickActions}>
            <Pressable style={styles.quickCard} onPress={() => onNavigate('create')}>
              <Text style={styles.quickIcon}>✦</Text>
              <Text style={styles.quickTitle}>Créer un visuel</Text>
              <Text style={styles.quickText}>Transformez une photo de plat.</Text>
            </Pressable>
            <Pressable style={styles.quickCard} onPress={() => onNavigate('publications')}>
              <Text style={styles.quickIcon}>▧</Text>
              <Text style={styles.quickTitle}>Mes publications</Text>
              <Text style={styles.quickText}>Retrouvez et partagez vos images.</Text>
            </Pressable>
          </View>
          <Heading title="Récemment créés" right={<Pressable onPress={() => onNavigate('publications')}><Text style={styles.linkText}>Tout voir</Text></Pressable>} />
          {generations.length ? generations.map((item) => (
            <Card key={item.id} style={styles.listRow}>
              <View style={styles.flex}>
                <Text style={styles.sectionTitle}>{modeLabel(item.mode)}</Text>
                <Text style={styles.muted}>{new Date(item.created_at).toLocaleDateString()} · {item.status}</Text>
                {item.status === 'failed' && item.error ? <Text style={styles.error}>{item.error}</Text> : null}
              </View>
              <Text style={item.share_token ? styles.publicTag : styles.privateTag}>{item.share_token ? 'Public' : 'Privé'}</Text>
            </Card>
          )) : (
            <Card><Text style={styles.muted}>Vos premiers visuels apparaîtront ici.</Text></Card>
          )}
        </>
      ) : null}
    </ScrollView>
  )
}

function modeLabel(mode) {
  return MODES.find(([id]) => id === mode)?.[1] || mode
}

function CreateScreen({ restaurant, onCreated }) {
  const restaurantId = restaurant?.id
  const logoAssetId = restaurant?.logo_asset_id
  const hasLogo = Boolean(logoAssetId)
  const [mode, setMode] = useState('enhancer')
  const [chosenFormat, setChosenFormat] = useState(null)
  const [pickedUri, setPickedUri] = useState(null)
  const [asset, setAsset] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [userPrompt, setUserPrompt] = useState('')
  const [overlay, setOverlay] = useState(() => initialOverlay(restaurant))
  const [premiumDescription, setPremiumDescription] = useState('')
  const [catalog, setCatalog] = useState([])
  const [prices, setPrices] = useState({})
  const [balance, setBalance] = useState(null)
  const [catalogError, setCatalogError] = useState('')
  const [sceneTab, setSceneTab] = useState(SCENE_TABS[0][0])
  const [scene, setScene] = useState({})
  const [premiumPlace, setPremiumPlace] = useState(null)
  const [uploadingRef, setUploadingRef] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const pickedRef = useRef(false)

  // A photo picked here is already on the phone; a restored one comes from the server.
  const restoredUri = useAssetImage(restaurantId, pickedUri ? null : asset?.id)
  const resultUri = useAssetImage(restaurantId, result?.result_asset_id)
  const photoUri = pickedUri || restoredUri
  const imageFormat = effectiveFormat(mode, chosenFormat)
  const shownFormat = formatById(result?.image_format || imageFormat)
  const cost = prices[mode]
  const short = balance != null && cost != null && balance < cost
  const locked = busy || uploading
  const currentStep = result ? 3 : asset ? 1 : 0

  useEffect(() => {
    let active = true
    async function loadOptions() {
      if (!restaurantId) return
      try {
        const [presetList, priceList, credits] = await Promise.all([
          api('/v1/scene-presets/', { auth: false }),
          api('/v1/pricing/'),
          api(`/v1/restaurants/${restaurantId}/credits/`),
        ])
        if (!active) return
        setCatalog(presetList.presets || [])
        setPrices(Object.fromEntries(priceList.map((item) => [item.mode, item.credits])))
        setBalance(credits.balance)
        setCatalogError('')
      } catch (requestError) {
        if (active) setCatalogError(messageOf(requestError))
      }
    }
    loadOptions()
    return () => { active = false }
  }, [restaurantId])

  // Like the web page, start from the last photo imported for this restaurant.
  useEffect(() => {
    let active = true
    if (restaurantId) {
      api(`/v1/restaurants/${restaurantId}/assets/`).then((assets) => {
        const latest = assets.find((item) => item.kind === 'original' && item.id !== logoAssetId)
        if (active && latest && !pickedRef.current) setAsset(latest)
      }).catch(() => {})
    }
    return () => { active = false }
  }, [restaurantId, logoAssetId])

  async function uploadPhoto(uri) {
    setUploading(true)
    setUploadError('')
    try {
      setAsset(await uploadImageAsset(restaurantId, uri))
    } catch (requestError) {
      setUploadError(messageOf(requestError))
    } finally {
      setUploading(false)
    }
  }

  async function pickImage(camera = false) {
    setError('')
    try {
      const permission = camera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        setError('Autorisez l’accès aux photos dans les réglages de votre appareil.')
        return
      }
      const picker = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 })
      if (picker.canceled || !picker.assets?.[0]) return
      const { uri } = picker.assets[0]
      pickedRef.current = true
      setPickedUri(uri)
      setAsset(null)
      setResult(null)
      await uploadPhoto(uri)
    } catch (pickerError) {
      setError(messageOf(pickerError))
    }
  }

  async function generate() {
    if (!restaurantId || !asset) return
    setBusy(true)
    setError('')
    const references = {}
    if (mode === 'custom') {
      for (const [key] of SCENE_TABS) {
        if (scene[key]) references[key] = scene[key].id
      }
    }
    if (mode === 'premium' && premiumPlace) references.premium_place = premiumPlace.id
    try {
      const created = await api(`/v1/restaurants/${restaurantId}/generations/`, {
        method: 'POST',
        body: {
          asset_id: asset.id,
          mode,
          image_format: imageFormat,
          user_prompt: userPrompt.trim() || null,
          ...overlayPayload(overlay, hasLogo),
          premium_description: mode === 'premium' ? premiumDescription.trim() || null : null,
          references: Object.keys(references).length ? references : null,
        },
        timeoutMs: 300_000,
      })
      setResult(created)
      onCreated()
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy(false)
    }
    api(`/v1/restaurants/${restaurantId}/credits/`)
      .then((credits) => setBalance(credits.balance))
      .catch(() => {})
  }

  async function exportResult() {
    setExporting(true)
    setError('')
    try {
      await exportVisual(restaurantId, result)
    } catch (exportError) {
      setError(messageOf(exportError))
    } finally {
      setExporting(false)
    }
  }

  async function pickReference(category) {
    setError('')
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        setError('Autorisez l’accès aux photos dans les réglages de votre appareil.')
        return
      }
      const picker = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 })
      if (picker.canceled || !picker.assets?.[0]) return
      const picked = picker.assets[0]
      setUploadingRef(true)
      const saved = await uploadImageAsset(restaurantId, picked.uri, 'reference')
      const option = { id: saved.id, label: 'Ma référence', image_url: picked.uri, local: true }
      if (category === 'premium_place') setPremiumPlace(option)
      else setScene((current) => ({ ...current, [category]: option }))
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setUploadingRef(false)
    }
  }

  function optionImage(option) {
    return option.local ? option.image_url : absoluteUrl(option.image_url)
  }

  function optionsFor(category, selected) {
    const presets = catalog.filter((item) => item.category === category)
    return selected?.local ? [...presets, selected] : presets
  }

  if (!restaurant) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <Heading title="Créer un nouveau visuel" />
        <Card><Text style={styles.muted}>Créez ou sélectionnez un restaurant avant de générer un visuel.</Text></Card>
      </ScrollView>
    )
  }

  const summary = [
    ...(mode === 'custom'
      ? SCENE_TABS.filter(([key]) => scene[key]).map(([key, label]) => `${label} : ${scene[key].label}`)
      : []),
    ...(mode === 'premium' && premiumPlace ? [`Lieu : ${premiumPlace.label}`] : []),
    ...overlaySummary(overlay, hasLogo),
  ]

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>STUDIO FOODLY</Text>
      <Heading title="Créer un nouveau visuel" subtitle="Transformez votre photo en un visuel professionnel. Le plat reste identique." />
      <View style={styles.stepper}>
        {CREATE_STEPS.map((label, index) => (
          <View key={label} style={styles.step}>
            <View style={[styles.stepBar, index <= currentStep && styles.stepBarDone]} />
            <Text style={[styles.stepLabel, index === currentStep && styles.tabActive]} numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>

      <Card>
        <Text style={styles.sectionTitle}>1. Choisissez votre mode de création</Text>
        {MODES.map(([value, title, description, icon]) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: mode === value }}
            onPress={() => setMode(value)}
            style={[styles.modeOption, mode === value && styles.modeSelected]}
          >
            <Image source={icon} style={styles.modeIcon} />
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>{title}</Text>
              <Text style={styles.muted}>{description}</Text>
              {prices[value] != null ? <Text style={styles.price}>{creditsLabel(prices[value])}</Text> : null}
            </View>
            <View style={[styles.radio, mode === value && styles.radioSelected]} />
          </Pressable>
        ))}
        <ErrorText>{catalogError}</ErrorText>
        <View style={styles.optionSection}>
          <Text style={styles.sectionTitle}>Format du visuel</Text>
          <FormatPicker mode={mode} value={imageFormat} onChange={setChosenFormat} />
        </View>
        <View style={styles.optionSection}>
          <Text style={styles.sectionTitle}>2. Choisissez votre photo</Text>
          {photoUri || asset ? (
            <View style={styles.photoRow}>
              {photoUri ? <Image source={{ uri: photoUri }} style={styles.photoThumb} /> : <View style={styles.photoThumb} />}
              <View style={styles.flex}>
                <Text style={styles.memberName}>{pickedUri ? 'Votre photo' : 'Dernière photo importée'}</Text>
                {asset ? <Text style={styles.muted}>{photoMeta(asset)}</Text> : null}
                {uploading ? <Text style={styles.muted}>Envoi en cours…</Text> : null}
                {!uploading && asset ? <Text style={styles.saved}>Enregistrée</Text> : null}
                <ErrorText>{uploadError}</ErrorText>
              </View>
            </View>
          ) : (
            <View style={styles.photoPlaceholder}>
              <Text style={styles.photoIcon}>▧</Text>
              <Text style={styles.muted}>JPEG, PNG ou WebP · 10 Mo maximum</Text>
            </View>
          )}
          <View style={styles.buttonRow}>
            <Button title="Galerie" variant="secondary" onPress={() => pickImage(false)} disabled={locked} />
            <Button title="Appareil photo" variant="secondary" onPress={() => pickImage(true)} disabled={locked} />
            {uploadError && pickedUri ? <Button title="Réessayer l’envoi" variant="secondary" onPress={() => uploadPhoto(pickedUri)} disabled={locked} /> : null}
          </View>
        </View>
      </Card>

      <Card>
        <RequestComposer mode={mode} value={userPrompt} onChange={setUserPrompt} />
        {mode === 'custom' ? (
          <View style={styles.optionSection}>
            <Text style={styles.sectionTitle}>Scène</Text>
            <Text style={styles.muted}>Le plat reste le même. Vous pouvez changer le fond, la vaisselle, la table et le lieu.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {SCENE_TABS.map(([key, label]) => (
                <Pressable key={key} onPress={() => setSceneTab(key)} style={[styles.chip, sceneTab === key && styles.chipSelected]}>
                  <Text style={[styles.chipText, sceneTab === key && styles.chipTextSelected]}>{label}{scene[key] ? ' ✓' : ''}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <ReferenceOptions
              options={optionsFor(sceneTab, scene[sceneTab])}
              selected={scene[sceneTab]}
              onSelect={(value) => setScene((current) => ({ ...current, [sceneTab]: value }))}
              onUpload={() => pickReference(sceneTab)}
              uploading={uploadingRef}
              imageFor={optionImage}
            />
          </View>
        ) : null}
        {mode === 'premium' ? (
          <View style={styles.optionSection}>
            <Text style={styles.sectionTitle}>Lieu de luxe</Text>
            <Text style={styles.muted}>Choisissez un lieu, décrivez-le, ou laissez les deux vides pour un style luxe par défaut.</Text>
            <ReferenceOptions
              options={optionsFor('premium_place', premiumPlace)}
              selected={premiumPlace}
              onSelect={setPremiumPlace}
              onUpload={() => pickReference('premium_place')}
              uploading={uploadingRef}
              imageFor={optionImage}
            />
            <Field
              label={`Décrivez le lieu (optionnel) · ${premiumDescription.length}/300`}
              value={premiumDescription}
              onChangeText={setPremiumDescription}
              placeholder="Ex. un rooftop la nuit, lumières chaudes, vue sur la ville"
              maxLength={300}
              multiline
            />
          </View>
        ) : null}
        <OverlayEditor overlay={overlay} onChange={setOverlay} restaurant={restaurant} mode={mode} />
      </Card>

      <Card>
        <View style={styles.headingRow}>
          <Text style={[styles.sectionTitle, styles.flex]}>{result ? 'Visuel généré' : 'Aperçu du visuel'}</Text>
          <Text style={styles.price}>Solde {creditsLabel(balance)}</Text>
        </View>
        <View style={[styles.previewFrame, { width: shownFormat.previewWidth, aspectRatio: shownFormat.ratio }]}>
          {result ? (
            resultUri
              ? <Image source={{ uri: resultUri }} style={styles.previewImage} resizeMode="contain" />
              : <ActivityIndicator color={C.white} />
          ) : photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />
          ) : (
            <Text style={styles.previewHint}>Importez une photo pour la prévisualiser.</Text>
          )}
          {busy ? (
            <View style={styles.previewBusy}>
              <ActivityIndicator color={C.white} />
              <Text style={styles.previewHint}>Génération en cours…</Text>
            </View>
          ) : null}
        </View>
        {!result ? <Text style={styles.muted}>Format : {shownFormat.title}</Text> : null}
        {summary.map((line) => <Text key={line} style={styles.muted}>{line}</Text>)}
        <Text style={styles.muted}>
          {result
            ? `Généré avec ${result.model === 'fake-demo' ? 'l’aperçu démo' : result.model}. Ajouté à Mes publications.`
            : 'Le plat de la photo ne sera pas modifié.'}
        </Text>
        <Text style={styles.sectionTitle}>Coût : {creditsLabel(cost)}</Text>
        {short ? <Text style={styles.error}>Solde insuffisant pour ce mode.</Text> : null}
        <ErrorText>{error}</ErrorText>
        <Button
          title={busy ? 'Génération en cours…' : result ? 'Régénérer' : 'Générer'}
          onPress={generate}
          disabled={!asset || locked || short}
        />
        {result ? <Button title={exporting ? '…' : 'Télécharger'} variant="secondary" onPress={exportResult} disabled={exporting || busy} /> : null}
        <Button title="Publier sur Instagram et Facebook · Bientôt" variant="secondary" disabled />
      </Card>
    </ScrollView>
  )
}

function ReferenceOptions({ options, selected, onSelect, onUpload, uploading, imageFor }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.referenceRow}>
      <Pressable onPress={() => onSelect(null)} style={[styles.referenceOption, !selected && styles.referenceSelected]}>
        <View style={styles.noReference}><Text style={styles.muted}>Aucun</Text></View>
        <Text style={styles.referenceLabel}>Aucun</Text>
      </Pressable>
      {options.map((option) => (
        <Pressable
          key={option.id}
          onPress={() => onSelect(option)}
          style={[styles.referenceOption, selected?.id === option.id && styles.referenceSelected]}
        >
          <Image source={{ uri: imageFor(option) }} style={styles.referenceImage} resizeMode="cover" />
          <Text style={styles.referenceLabel} numberOfLines={1}>{option.label}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onUpload} disabled={uploading} style={styles.referenceOption}>
        <View style={styles.uploadReference}><Text style={styles.uploadReferenceText}>＋</Text></View>
        <Text style={styles.referenceLabel}>{uploading ? 'Envoi…' : 'Importer'}</Text>
      </Pressable>
    </ScrollView>
  )
}

function ProtectedImage({ restaurantId, assetId, style, onPress }) {
  const uri = useAssetImage(restaurantId, assetId)
  if (!uri) {
    return <View style={[style, styles.imageFallback]}><Text style={styles.muted}>Aperçu indisponible</Text></View>
  }
  const image = <Image source={{ uri }} style={style} resizeMode="contain" />
  // Without onPress there is no wrapper: a flex: 1 image collapses to zero height in one.
  return onPress ? <Pressable onPress={onPress}>{image}</Pressable> : image
}

function PublicationsScreen({ user, restaurant, refreshKey }) {
  const [items, setItems] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(async () => {
    if (!restaurant) {
      setItems([])
      setStatus('ready')
      return
    }
    setStatus('loading')
    setError('')
    try {
      setItems(await api(`/v1/restaurants/${restaurant.id}/generations/`))
      setStatus('ready')
    } catch (requestError) {
      setError(messageOf(requestError))
      setStatus('error')
    }
  }, [restaurant])

  useEffect(() => { load() }, [load, refreshKey])

  const visible = items.filter((item) => (
    filter === 'all' || (filter === 'public' ? Boolean(item.share_token) : !item.share_token)
  ))

  async function setPublic(item, isPublic) {
    setBusyId(item.id)
    setError('')
    try {
      const updated = await api(`/v1/restaurants/${restaurant.id}/generations/${item.id}/share`, {
        method: 'PATCH',
        body: { is_public: isPublic },
      })
      setItems((current) => current.map((entry) => entry.id === item.id ? updated : entry))
      if (isPublic && updated.share_token) {
        const url = absoluteUrl(`/v1/publications/${updated.share_token}`)
        await Share.share({ message: `Mon visuel Foodly : ${url}`, url })
      }
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusyId(null)
    }
  }

  async function deleteItem(item) {
    setBusyId(item.id)
    setError('')
    try {
      await api(`/v1/restaurants/${restaurant.id}/generations/${item.id}`, { method: 'DELETE' })
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      if (item.result_asset_id) await forgetAsset(item.result_asset_id)
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusyId(null)
    }
  }

  function confirmDelete(item) {
    Alert.alert(
      'Supprimer ce visuel ?',
      `L’image${item.share_token ? ' et son lien public seront supprimés' : ' sera supprimée'} définitivement. Les crédits utilisés ne sont pas remboursés.`,
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Supprimer', style: 'destructive', onPress: () => deleteItem(item) },
      ],
    )
  }

  function canDelete(item) {
    return item.status !== 'pending' && (restaurant.my_role === 'owner' || item.user_id === user?.id)
  }

  async function exportImage(item) {
    setBusyId(item.id)
    setError('')
    try {
      await exportVisual(restaurant.id, item)
    } catch (exportError) {
      setError(messageOf(exportError))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>BIBLIOTHÈQUE VISUELLE</Text>
      <Heading title="Mes publications" subtitle={`${items.length} visuel${items.length === 1 ? '' : 's'} · Privés par défaut`} />
      <View style={styles.filterRow}>
        {[['all', 'Tout'], ['private', 'Privé'], ['public', 'Public']].map(([value, label]) => (
          <Pressable key={value} onPress={() => setFilter(value)} style={[styles.chip, filter === value && styles.chipSelected]}>
            <Text style={[styles.chipText, filter === value && styles.chipTextSelected]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      {status === 'loading' ? <Loading /> : null}
      {status === 'error' ? <Button title="Réessayer" onPress={load} variant="secondary" /> : null}
      {status === 'ready' && !restaurant ? <Card><Text style={styles.muted}>Sélectionnez un restaurant pour voir ses visuels.</Text></Card> : null}
      {status === 'ready' && restaurant && visible.length === 0 ? (
        <Card><Text style={styles.sectionTitle}>Aucun visuel ici</Text><Text style={styles.muted}>Créez un visuel ou modifiez le filtre.</Text></Card>
      ) : null}
      <View style={styles.gallery}>
        {visible.map((item) => (
          <PublicationCard
            key={item.id}
            item={item}
            restaurantId={restaurant.id}
            busy={busyId === item.id}
            onOpen={() => setSelected(item)}
            onShare={() => setPublic(item, true)}
            onShareLink={() => shareLink(item, setError)}
            onPrivate={() => setPublic(item, false)}
            onExport={() => exportImage(item)}
            onDelete={canDelete(item) ? () => confirmDelete(item) : null}
          />
        ))}
      </View>
      <Modal visible={Boolean(selected)} animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.viewer}>
          <View style={styles.viewerHeader}>
            <Text style={styles.viewerTitle}>{selected ? modeLabel(selected.mode) : ''}</Text>
            <Pressable onPress={() => setSelected(null)}><Text style={styles.closeText}>Fermer  ×</Text></Pressable>
          </View>
          {selected ? (
            <ProtectedImage
              restaurantId={restaurant.id}
              assetId={selected.result_asset_id}
              style={styles.viewerImage}
            />
          ) : null}
          <Text style={styles.viewerMeta}>{selected?.share_token ? 'Accessible par lien public' : 'Visible uniquement par vous'}</Text>
        </View>
      </Modal>
    </ScrollView>
  )
}

function PublicationCard({ item, restaurantId, busy, onOpen, onShare, onShareLink, onPrivate, onExport, onDelete }) {
  const [ratio, setRatio] = useState(0.82)
  const imageUri = useAssetImage(restaurantId, item.result_asset_id, item)

  return (
    <Card style={styles.publicationCard}>
      <Pressable onPress={onOpen} accessibilityLabel="Ouvrir le visuel">
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            onLoad={(event) => {
              const { width, height } = event.nativeEvent.source
              if (width && height) setRatio(width / height)
            }}
            style={[styles.publicationImage, { aspectRatio: ratio }]}
            resizeMode="contain"
          />
        ) : (
          <View style={[styles.publicationImage, styles.imageFallback, { aspectRatio: ratio }]}>
            <Text style={styles.muted}>{item.status === 'failed' ? item.error || 'La génération a échoué.' : 'Aperçu indisponible'}</Text>
          </View>
        )}
      </Pressable>
      <View style={styles.publicationInfo}>
        <Text style={styles.sectionTitle} numberOfLines={1}>{modeLabel(item.mode)}</Text>
        <Text style={styles.muted}>{new Date(item.created_at).toLocaleDateString()}</Text>
        <Text style={item.share_token ? styles.publicTag : styles.privateTag}>{item.share_token ? 'Public par lien' : 'Privé'}</Text>
        <View style={styles.publicationActions}>
          <Button small title={busy ? '…' : 'Exporter'} variant="secondary" onPress={onExport} disabled={busy || !item.result_asset_id} />
          {item.share_token
            ? <>
                <Button small title="Lien" variant="secondary" onPress={onShareLink} />
                <Button small title={busy ? '…' : 'Privatiser'} variant="secondary" onPress={onPrivate} disabled={busy} />
              </>
            : <Button small title={busy ? '…' : 'Partager'} onPress={onShare} disabled={busy || !item.result_asset_id} />}
          {onDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Supprimer le visuel"
              disabled={busy}
              onPress={onDelete}
              style={[styles.button, styles.buttonSmall, styles.buttonDanger, busy && styles.buttonDisabled]}
            >
              <Text>🗑️</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Card>
  )
}

function RestaurantsScreen({ restaurants, restaurant, onSelect, onReload }) {
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const editedRestaurant = editing?.mode === 'edit'
    ? restaurants.find((item) => item.id === editing.id)
    : null

  function startCreate() {
    setEditing({ mode: 'create' })
    setName('')
    setAddress('')
    setPhone('')
    setError('')
  }

  function startEdit(item) {
    setEditing({ mode: 'edit', id: item.id })
    setName(item.name)
    setAddress(item.address || '')
    setPhone(item.phone || '')
    setError('')
  }

  async function save() {
    if (!name.trim()) {
      setError('Le nom du restaurant est obligatoire.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const isCreate = editing.mode === 'create'
      const saved = await api(isCreate ? '/v1/restaurants/' : `/v1/restaurants/${editing.id}`, {
        method: isCreate ? 'POST' : 'PATCH',
        body: { name: name.trim(), address: address.trim() || null, phone: phone.trim() || null },
      })
      await onReload(saved.id)
      setEditing(null)
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy(false)
    }
  }

  function remove(item) {
    Alert.alert('Supprimer ce restaurant ?', `Cette action masque ${item.name} de votre espace.`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/v1/restaurants/${item.id}`, { method: 'DELETE' })
            await onReload()
          } catch (requestError) {
            setError(messageOf(requestError))
          }
        },
      },
    ])
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Heading title="Mes restaurants" subtitle="Les établissements auxquels vous avez accès." right={<Button small title="+ Ajouter" onPress={startCreate} />} />
      <ErrorText>{error}</ErrorText>
      {restaurants.map((item) => (
        <Card key={item.id} style={styles.restaurantCard}>
          <View style={styles.row}>
            <RestaurantLogo restaurant={item} size={52} />
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>{item.name}</Text>
              <Text style={styles.muted}>{item.address || 'Adresse non renseignée'}</Text>
              <Text style={styles.muted}>{item.phone || 'Téléphone non renseigné'}</Text>
            </View>
            <Text style={styles.privateTag}>{item.my_role === 'owner' ? 'Propriétaire' : 'Membre'}</Text>
          </View>
          <View style={styles.buttonRow}>
            {item.id !== restaurant?.id ? <Button small title="Utiliser" onPress={() => onSelect(item.id)} variant="secondary" /> : <Text style={styles.activeTag}>Actif</Text>}
            {item.my_role === 'owner' ? (
              <>
                <Button small title="Modifier" onPress={() => startEdit(item)} variant="secondary" />
                <Button small title="Supprimer" onPress={() => remove(item)} variant="danger" />
              </>
            ) : null}
          </View>
        </Card>
      ))}
      {restaurants.length === 0 ? <Card><Text style={styles.muted}>Aucun restaurant pour le moment.</Text></Card> : null}
      <Modal visible={Boolean(editing)} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollContent} keyboardShouldPersistTaps="handled">
            <Card style={styles.formModal}>
              <Heading title={editing?.mode === 'create' ? 'Nouveau restaurant' : 'Modifier le restaurant'} />
              {editedRestaurant ? (
                <View style={styles.restaurantLogoPreview}>
                  <RestaurantLogo restaurant={editedRestaurant} size={68} style={styles.logoPreview} />
                  <Text style={styles.muted}>Logo du restaurant</Text>
                </View>
              ) : null}
              <Field label="Nom" value={name} onChangeText={setName} placeholder="Nom du restaurant" autoCapitalize="words" />
              <Field label="Adresse" value={address} onChangeText={setAddress} placeholder="Adresse" autoCapitalize="words" />
              <Field label="Téléphone" value={phone} onChangeText={setPhone} placeholder="Téléphone" keyboardType="phone-pad" />
              <ErrorText>{error}</ErrorText>
              <View style={styles.buttonRow}>
                <Button title="Annuler" variant="secondary" onPress={() => setEditing(null)} />
                <Button title={busy ? 'Enregistrement…' : 'Enregistrer'} onPress={save} disabled={busy} />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  )
}

function TeamScreen({ restaurant, user, onReload, onSelectRestaurant, refreshKey }) {
  const [team, setTeam] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [expiry, setExpiry] = useState('5')
  const [issuedCode, setIssuedCode] = useState(null)

  const load = useCallback(async () => {
    if (!restaurant) {
      setTeam(null)
      return
    }
    setError('')
    try {
      setTeam(await api(`/v1/restaurants/${restaurant.id}/team`))
    } catch (requestError) {
      setError(messageOf(requestError))
    }
  }, [restaurant])

  useEffect(() => { load() }, [load, refreshKey])
  const isOwner = restaurant?.my_role === 'owner'
  const me = team?.members?.find((member) => member.user_id === user?.id)

  async function action(run) {
    setBusy(true)
    setError('')
    try {
      await run()
      await load()
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy(false)
    }
  }

  async function createCode() {
    await action(async () => {
      const result = await api(`/v1/restaurants/${restaurant.id}/team/join-codes`, {
        method: 'POST',
        body: { expires_in_minutes: Math.min(1440, Math.max(1, Number(expiry) || 5)) },
      })
      setIssuedCode(result)
    })
  }

  async function revokeCode() {
    await action(async () => {
      await api(`/v1/restaurants/${restaurant.id}/team/join-codes`, { method: 'DELETE' })
      setIssuedCode(null)
    })
  }

  async function joinTeam() {
    if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}$/i.test(joinCode.trim())) {
      setError('Saisissez un code au format XXX-XXX.')
      return
    }
    await action(async () => {
      const result = await api('/v1/team/join-requests', { method: 'POST', body: { code: joinCode.trim().toUpperCase() } })
      setJoinCode('')
      Alert.alert('Demande envoyée', `Votre demande pour ${result.restaurant_name} attend la validation du propriétaire.`)
    })
  }

  async function review(request, decision) {
    await action(() => api(`/v1/restaurants/${restaurant.id}/team/join-requests/${request.id}`, {
      method: 'PATCH',
      body: { decision },
    }))
  }

  function confirmMemberAction(member, transfer) {
    Alert.alert(
      transfer ? 'Transférer la propriété ?' : 'Retirer ce membre ?',
      transfer ? `La propriété de ${restaurant.name} sera transférée à ${member.full_name || member.email}.` : `${member.full_name || member.email} perdra l’accès à ce restaurant.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: transfer ? 'Transférer' : 'Retirer',
          style: 'destructive',
          onPress: () => action(async () => {
            if (transfer) {
              await api(`/v1/restaurants/${restaurant.id}/team/transfer-ownership`, {
                method: 'POST',
                body: { new_owner_user_id: member.user_id },
              })
              await onReload()
            } else {
              await api(`/v1/restaurants/${restaurant.id}/team/members/${member.user_id}`, { method: 'DELETE' })
            }
          }),
        },
      ],
    )
  }

  function leaveTeam() {
    Alert.alert('Quitter cette équipe ?', 'Vous perdrez l’accès à ce restaurant.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Quitter',
        style: 'destructive',
        onPress: () => action(async () => {
          await api(`/v1/restaurants/${restaurant.id}/team/membership`, { method: 'DELETE' })
          await onReload()
          onSelectRestaurant(null)
        }),
      },
    ])
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>COLLABORATEURS</Text>
      <Heading title="Équipe" subtitle={restaurant ? `Gérez l’accès de ${restaurant.name}.` : 'Gérez vos équipes et rejoignez un restaurant.'} />
      <ErrorText>{error}</ErrorText>
      {!restaurant ? (
        <>
          <Card>
            <Text style={styles.sectionTitle}>Rejoindre une équipe</Text>
            <Text style={styles.muted}>Saisissez le code à six caractères transmis par le propriétaire.</Text>
            <Field label="Code XXX-XXX" value={joinCode} onChangeText={(value) => setJoinCode(formatTeamCode(value))} placeholder="ABC-123" autoCapitalize="characters" maxLength={7} />
            <Button title={busy ? 'Envoi…' : 'Envoyer une demande'} onPress={joinTeam} disabled={busy || !joinCode} />
          </Card>
          {onSelectRestaurant && <Button title="Choisir un restaurant" variant="secondary" onPress={() => onSelectRestaurant('open-list')} />}
        </>
      ) : (
        <>
          {isOwner ? (
            <Card>
              <Text style={styles.sectionTitle}>Code d’invitation</Text>
              <Text style={styles.muted}>Le code peut être utilisé jusqu’à son expiration. Une nouvelle génération révoque le code précédent.</Text>
              <Field label="Expiration en minutes (1–1440)" value={expiry} onChangeText={setExpiry} keyboardType="number-pad" />
              <Button title={busy ? 'Création…' : 'Générer un code'} onPress={createCode} disabled={busy} />
              {issuedCode ? (
                <View style={styles.issuedCode}>
                  <Text style={styles.codeText}>{issuedCode.code}</Text>
                  <Text style={styles.muted}>Expire : {new Date(issuedCode.expires_at).toLocaleString()}</Text>
                  <Button title="Partager le code" variant="secondary" onPress={() => Share.share({ message: `Code Foodly pour rejoindre ${restaurant.name} : ${issuedCode.code}` })} />
                </View>
              ) : null}
              {team?.join_code_expires_at ? (
                <Button title="Révoquer le code actif" variant="danger" onPress={revokeCode} disabled={busy} />
              ) : null}
            </Card>
          ) : null}
          <Card>
            <Text style={styles.sectionTitle}>Rejoindre une autre équipe</Text>
            <Field label="Code XXX-XXX" value={joinCode} onChangeText={(value) => setJoinCode(formatTeamCode(value))} placeholder="ABC-123" autoCapitalize="characters" maxLength={7} />
            <Button title={busy ? 'Envoi…' : 'Envoyer une demande'} variant="secondary" onPress={joinTeam} disabled={busy || !joinCode} />
          </Card>
          {isOwner && team?.pending_requests?.length ? (
            <Card>
              <Text style={styles.sectionTitle}>Demandes en attente ({team.pending_requests.length})</Text>
              {team.pending_requests.map((request) => (
                <View key={request.id} style={styles.memberRow}>
                  <View style={styles.flex}>
                    <Text style={styles.memberName}>{request.full_name || request.email}</Text>
                    <Text style={styles.muted}>{request.email}</Text>
                  </View>
                  <View style={styles.buttonStack}>
                    <Button small title="Accepter" onPress={() => review(request, 'approve')} disabled={busy} />
                    <Button small title="Refuser" variant="secondary" onPress={() => review(request, 'reject')} disabled={busy} />
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
          <Card>
            <Heading title={`Membres (${team?.members?.length || 0})`} />
            {team?.members?.map((member) => (
              <View key={member.user_id} style={styles.memberRow}>
                <View style={styles.flex}>
                  <Text style={styles.memberName}>{member.full_name || member.email}</Text>
                  <Text style={styles.muted}>{member.email} · {member.role === 'owner' ? 'Propriétaire' : 'Membre'}</Text>
                </View>
                {isOwner && member.role !== 'owner' ? (
                  <View style={styles.buttonStack}>
                    <Button small title="Transférer" variant="secondary" onPress={() => confirmMemberAction(member, true)} disabled={busy} />
                    <Button small title="Retirer" variant="danger" onPress={() => confirmMemberAction(member, false)} disabled={busy} />
                  </View>
                ) : null}
              </View>
            ))}
          </Card>
          {!isOwner && me ? <Button title="Quitter cette équipe" variant="danger" onPress={leaveTeam} disabled={busy} /> : null}
        </>
      )}
      {busy ? <Loading /> : null}
    </ScrollView>
  )
}

function SettingsScreen({ user, restaurant, onUserUpdated, onReload }) {
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [restaurantFields, setRestaurantFields] = useState({
    name: restaurant?.name || '',
    address: restaurant?.address || '',
    phone: restaurant?.phone || '',
  })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const owner = restaurant?.my_role === 'owner'
  const currentRestaurant = restaurant

  async function saveProfile() {
    setBusy('profile')
    setError('')
    try {
      const updated = await api('/v1/auth/me', {
        method: 'PATCH',
        body: { full_name: fullName.trim() || null },
      })
      onUserUpdated(updated)
      Alert.alert('Profil mis à jour', 'Votre nom a été modifié.')
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy('')
    }
  }

  async function changePassword() {
    setError('')
    if (!passwords.current || !passwords.next || !passwords.confirm) {
      setError('Renseignez les trois champs du mot de passe.')
      return
    }
    if (passwords.next !== passwords.confirm) {
      setError('La confirmation ne correspond pas au nouveau mot de passe.')
      return
    }
    if (passwords.next.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.')
      return
    }
    setBusy('password')
    try {
      const refreshToken = await getRefreshToken()
      if (!refreshToken) throw new Error('Votre session a expiré. Reconnectez-vous.')
      await api('/v1/auth/change-password', {
        method: 'POST',
        body: {
          current_password: passwords.current,
          new_password: passwords.next,
          confirm_password: passwords.confirm,
          refresh_token: refreshToken,
        },
      })
      setPasswords({ current: '', next: '', confirm: '' })
      Alert.alert('Mot de passe modifié', 'Les autres sessions ont été révoquées.')
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy('')
    }
  }

  async function saveRestaurant() {
    if (!currentRestaurant || !owner) return
    const name = restaurantFields.name.trim()
    if (!name) {
      setError('Le nom du restaurant est obligatoire.')
      return
    }
    setBusy('restaurant')
    setError('')
    try {
      await api(`/v1/restaurants/${currentRestaurant.id}`, {
        method: 'PATCH',
        body: {
          name,
          address: restaurantFields.address.trim() || null,
          phone: restaurantFields.phone.trim() || null,
        },
      })
      await onReload(currentRestaurant.id)
      Alert.alert('Restaurant mis à jour', 'Les informations ont été enregistrées.')
    } catch (requestError) {
      setError(messageOf(requestError))
    } finally {
      setBusy('')
    }
  }

  async function updateLogo(assetId) {
    if (!currentRestaurant || !owner) return
    setBusy('logo')
    setError('')
    let stage = 'l’enregistrement du logo'
    try {
      await api(`/v1/restaurants/${currentRestaurant.id}/logo`, {
        method: 'POST',
        body: { asset_id: assetId },
      })
      stage = 'l’actualisation du restaurant'
      await onReload(currentRestaurant.id)
      setError('')
      Alert.alert('Logo mis à jour', assetId ? 'Le logo du restaurant a été enregistré.' : 'Le logo a été retiré.')
    } catch (requestError) {
      const message = `Échec de ${stage} : ${messageOf(requestError)}`
      setError(message)
      Alert.alert('Logo non mis à jour', message)
    } finally {
      setBusy('')
    }
  }

  async function chooseLogo() {
    if (!currentRestaurant || !owner) return
    setError('')
    setBusy('logo')
    let stage = 'l’accès à la galerie'
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        throw new Error('Autorisez l’accès aux photos dans les réglages de votre appareil.')
      }

      stage = 'la sélection de la photo'
      const picker = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      })
      if (picker.canceled) return
      if (!picker.assets?.[0]?.uri) {
        throw new Error('Aucune photo n’a été renvoyée par la galerie.')
      }

      stage = 'la préparation de la photo'
      stage = 'l’envoi de la photo'
      const asset = await uploadImageAsset(currentRestaurant.id, picker.assets[0].uri)
      if (!asset?.id) {
        throw new Error('Le serveur n’a pas renvoyé l’identifiant du fichier envoyé.')
      }

      stage = 'l’enregistrement du nouveau logo'
      await api(`/v1/restaurants/${currentRestaurant.id}/logo`, {
        method: 'POST',
        body: { asset_id: asset.id },
      })

      stage = 'l’actualisation du restaurant'
      await onReload(currentRestaurant.id)
      setError('')
      Alert.alert('Logo mis à jour', 'Le logo du restaurant a été enregistré.')
    } catch (requestError) {
      const message = `Échec de ${stage} : ${messageOf(requestError)}`
      setError(message)
      Alert.alert('Logo non mis à jour', message)
    } finally {
      setBusy('')
    }
  }

  function updateRestaurantField(field, value) {
    setRestaurantFields((current) => ({ ...current, [field]: value }))
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>COMPTE ET ÉTABLISSEMENT</Text>
      <Heading title="Paramètres" subtitle="Gérez votre compte et le restaurant sélectionné." />
      <ErrorText>{error}</ErrorText>
      <Card>
        <Text style={styles.sectionTitle}>Profil</Text>
        <Text style={styles.muted}>Modifiez le nom associé à votre compte.</Text>
        <Field label="Nom complet" value={fullName} onChangeText={setFullName} autoCapitalize="words" maxLength={120} />
        <Field label="Adresse e-mail" value={user?.email || ''} editable={false} />
        <Button title={busy === 'profile' ? 'Enregistrement…' : 'Enregistrer le profil'} onPress={saveProfile} disabled={Boolean(busy)} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Sécurité</Text>
        <Text style={styles.muted}>Le nouveau mot de passe doit contenir au moins 8 caractères.</Text>
        <Field
          label="Mot de passe actuel"
          value={passwords.current}
          onChangeText={(value) => setPasswords((current) => ({ ...current, current: value }))}
          secureTextEntry
          maxLength={128}
        />
        <Field
          label="Nouveau mot de passe"
          value={passwords.next}
          onChangeText={(value) => setPasswords((current) => ({ ...current, next: value }))}
          secureTextEntry
          maxLength={128}
        />
        <Field
          label="Confirmer le nouveau mot de passe"
          value={passwords.confirm}
          onChangeText={(value) => setPasswords((current) => ({ ...current, confirm: value }))}
          secureTextEntry
          maxLength={128}
        />
        <Button title={busy === 'password' ? 'Modification…' : 'Modifier le mot de passe'} onPress={changePassword} disabled={Boolean(busy)} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Restaurant sélectionné</Text>
        {!restaurant ? (
          <Text style={styles.muted}>Aucun restaurant n’est sélectionné.</Text>
        ) : (
          <>
            <Text style={styles.muted}>
              {owner ? 'Informations visibles par votre équipe.' : 'Consultation uniquement pour les membres.'}
            </Text>
            <RestaurantLogo restaurant={restaurant} size={80} style={styles.logoPreview} />
            {!restaurant.logo_asset_id ? <Text style={styles.muted}>Aucun logo enregistré.</Text> : null}
            {owner ? (
              <>
                <View style={styles.buttonRow}>
                  <Button title={busy === 'logo' ? 'Envoi…' : 'Choisir un logo'} variant="secondary" onPress={chooseLogo} disabled={Boolean(busy)} />
                  {restaurant.logo_asset_id ? <Button title="Retirer le logo" variant="secondary" onPress={() => updateLogo(null)} disabled={Boolean(busy)} /> : null}
                </View>
                <Text style={styles.muted}>JPEG, PNG ou WebP · jusqu’à 10 Mo</Text>
              </>
            ) : null}
            <Field label="Nom" value={restaurantFields.name} onChangeText={(value) => updateRestaurantField('name', value)} autoCapitalize="words" maxLength={120} editable={owner} />
            <Field label="Adresse" value={restaurantFields.address} onChangeText={(value) => updateRestaurantField('address', value)} autoCapitalize="words" maxLength={255} editable={owner} />
            <Field label="Téléphone" value={restaurantFields.phone} onChangeText={(value) => updateRestaurantField('phone', value)} keyboardType="phone-pad" maxLength={30} editable={owner} />
            {owner ? <Button title={busy === 'restaurant' ? 'Enregistrement…' : 'Enregistrer le restaurant'} onPress={saveRestaurant} disabled={Boolean(busy)} /> : null}
          </>
        )}
      </Card>
    </ScrollView>
  )
}

function notificationText(notification) {
  const data = notification.data || {}
  const restaurantName = data.restaurant_name || 'votre restaurant'
  switch (notification.type) {
    case 'team.join_requested':
      return `${data.requester_name || 'Un utilisateur'} souhaite rejoindre ${restaurantName}.`
    case 'team.join_request_accepted':
      return `Votre demande pour rejoindre ${restaurantName} a été acceptée.`
    case 'team.join_request_rejected':
      return `Votre demande pour rejoindre ${restaurantName} a été refusée.`
    case 'team.member_removed':
      return `Vous avez été retiré de ${restaurantName}.`
    case 'team.member_left':
      return `${data.member_name || 'Un membre'} a quitté ${restaurantName}.`
    case 'team.ownership_transferred':
      return `Vous êtes désormais propriétaire de ${restaurantName}.`
    case 'generation.succeeded':
      return `Votre visuel pour ${restaurantName} est prêt.`
    default:
      return 'Vous avez une nouvelle notification.'
  }
}

async function consumeNotificationStream(response, onEvent, signal) {
  if (!response.body) throw new Error('Le flux de notifications est indisponible.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let boundary = buffer.search(/\r?\n\r?\n/)
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary)
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0]
        buffer = buffer.slice(boundary + separator.length)
        let event = 'message'
        const data = []
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).trim())
        }
        if (event === 'refresh') await onEvent(null)
        else if (event === 'notification' && data.length) await onEvent(JSON.parse(data.join('\n')))
        boundary = buffer.search(/\r?\n\r?\n/)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function NotificationsScreen({ notifications, total, unreadCount, loading, error, onLoad, onLoadMore, onOpen, onReadAll }) {
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Heading
        title="Notifications"
        subtitle={`${unreadCount} non lue${unreadCount === 1 ? '' : 's'}`}
        right={unreadCount > 0 ? <Button small title="Tout lire" variant="secondary" onPress={onReadAll} /> : null}
      />
      <ErrorText>{error}</ErrorText>
      {notifications.length === 0 && !loading ? (
        <Card><Text style={styles.muted}>Aucune notification.</Text><Button title="Actualiser" variant="secondary" onPress={onLoad} /></Card>
      ) : (
        notifications.map((item) => (
          <Pressable key={item.id} onPress={() => onOpen(item)}>
            <Card style={[styles.notificationCard, !item.read_at && styles.notificationUnread]}>
              <Text style={styles.sectionTitle}>{notificationText(item)}</Text>
              <Text style={styles.muted}>{new Date(item.created_at).toLocaleString('fr-FR')}</Text>
              {!item.read_at ? <Text style={styles.linkText}>Non lue · Ouvrir</Text> : null}
            </Card>
          </Pressable>
        ))
      )}
      {loading ? <Loading label="Chargement des notifications…" /> : null}
      {notifications.length < total ? <Button title="Charger la suite" variant="secondary" onPress={onLoadMore} disabled={loading} /> : null}
    </ScrollView>
  )
}

function MoreScreen({ onNavigate, onLogout }) {
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Heading title="Plus" subtitle="Compte et espace de travail" />
      {[
        ['restaurants', 'Mes restaurants', 'Gérer les établissements et l’accès actif'],
        ['profile', 'Mon compte', 'Informations du compte et déconnexion'],
        ['calendar', 'Calendrier', 'La programmation des publications n’est pas encore disponible.'],
        ['settings', 'Paramètres', 'Gérer votre profil, votre sécurité et votre restaurant.'],
      ].map(([key, title, description]) => (
        <Pressable key={key} onPress={() => onNavigate(key)} style={styles.menuItem}>
          <View style={styles.flex}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.muted}>{description}</Text></View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
      <Button title="Se déconnecter" variant="danger" onPress={onLogout} />
    </ScrollView>
  )
}

function ProfileScreen({ user, restaurant, onLogout }) {
  const initials = (user?.full_name || user?.email || 'F').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Heading title="Mon compte" subtitle="Les informations de votre session Foodly." />
      <Card style={styles.profileCard}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
        <Text style={styles.profileName}>{user?.full_name || 'Compte Foodly'}</Text>
        <Text style={styles.muted}>{user?.email}</Text>
        <Text style={[styles.muted, styles.topSpace]}>
          {restaurant ? `${restaurant.my_role === 'owner' ? 'Propriétaire' : 'Membre'} · ${restaurant.name}` : 'Aucun restaurant sélectionné'}
        </Text>
        <Button title="Se déconnecter" variant="secondary" onPress={onLogout} />
      </Card>
    </ScrollView>
  )
}

function AppShell({
  user,
  restaurants,
  restaurant,
  selectRestaurant,
  reload,
  logout,
  refreshKey,
  onCreated,
  onUserUpdated,
}) {
  const [screen, setScreen] = useState('home')
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  )
  const [notifications, setNotifications] = useState([])
  const notificationsRef = useRef([])
  const [notificationTotal, setNotificationTotal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationLoading, setNotificationLoading] = useState(false)
  const [notificationError, setNotificationError] = useState('')
  const insets = useSafeAreaInsets()

  function navigate(next) {
    setScreen(next)
  }

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true))
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppActive(nextState === 'active')
    })
    return () => subscription.remove()
  }, [])

  const updateNotifications = useCallback((update) => {
    const next = typeof update === 'function' ? update(notificationsRef.current) : update
    notificationsRef.current = next
    setNotifications(next)
  }, [])

  const loadNotifications = useCallback(async (append = false) => {
    setNotificationLoading(true)
    setNotificationError('')
    try {
      const offset = append ? notificationsRef.current.length : 0
      const [page, unread] = await Promise.all([
        api(`/v1/notifications/?limit=20&offset=${offset}`),
        api('/v1/notifications/unread-count'),
      ])
      updateNotifications((current) => append
        ? [...current, ...page.items.filter((item) => !current.some((entry) => entry.id === item.id))]
        : page.items)
      setNotificationTotal(page.total)
      setUnreadCount(unread.count)
    } catch (requestError) {
      setNotificationError(messageOf(requestError))
      throw requestError
    } finally {
      setNotificationLoading(false)
    }
  }, [updateNotifications])

  useEffect(() => {
    if (!appActive) return undefined
    let stopped = false
    let controller
    let retryDelay = 1000

    async function connect() {
      while (!stopped) {
        controller = new AbortController()
        try {
          let token = await getAccessToken()
          if (!token) {
            await logout()
            return
          }
          let response = await expoFetch(absoluteUrl('/v1/notifications/stream'), {
            headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
            signal: controller.signal,
          })
          if (response.status === 401) {
            token = await refreshAccessToken()
            if (!token) {
              await logout()
              return
            }
            response = await expoFetch(absoluteUrl('/v1/notifications/stream'), {
              headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
              signal: controller.signal,
            })
          }
          if (!response.ok) {
            if (response.status === 401) {
              await logout()
              return
            }
            throw new Error('Le flux de notifications est indisponible.')
          }
          retryDelay = 1000
          setNotificationError('')
          await loadNotifications()
          await reload()
          onCreated()
          await consumeNotificationStream(response, async (notification) => {
            if (!notification) {
              await reload()
              onCreated()
            } else if ([
              'team.join_request_accepted',
              'team.member_removed',
              'team.ownership_transferred',
            ].includes(notification.type)) {
              await reload(notification.restaurant_id)
              onCreated()
            } else {
              onCreated()
            }
            await loadNotifications()
          }, controller.signal)
          if (!stopped) throw new Error('Le flux de notifications est interrompu.')
        } catch (streamError) {
          if (stopped || streamError.name === 'AbortError') return
          setNotificationError('Connexion aux notifications interrompue. Nouvelle tentative…')
          await new Promise((resolve) => setTimeout(resolve, retryDelay))
          retryDelay = Math.min(retryDelay * 2, 30_000)
        }
      }
    }

    connect()
    return () => {
      stopped = true
      controller?.abort()
    }
  }, [appActive, loadNotifications, logout, onCreated, reload])

  async function markNotificationRead(notification) {
    if (notification.read_at) return notification
    try {
      const updated = await api(`/v1/notifications/${notification.id}/read`, { method: 'PATCH' })
      updateNotifications((current) => current.map((item) => item.id === updated.id ? updated : item))
      setUnreadCount((current) => Math.max(0, current - 1))
      return updated
    } catch (requestError) {
      setNotificationError(messageOf(requestError))
      return null
    }
  }

  async function markAllNotificationsRead() {
    try {
      await api('/v1/notifications/read-all', { method: 'PATCH' })
      const readAt = new Date().toISOString()
      updateNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at || readAt })))
      setUnreadCount(0)
    } catch (requestError) {
      setNotificationError(messageOf(requestError))
    }
  }

  async function openNotification(notification) {
    const updated = await markNotificationRead(notification)
    if (!updated) return
    if (notification.restaurant_id) await reload(notification.restaurant_id)
    const path = notification.data?.path || ''
    if (path.includes('/app/equipe')) navigate('team')
    else if (path.includes('/app/publications')) navigate('publications')
    else if (path.includes('/app/creer')) navigate('create')
    else navigate('home')
    onCreated()
  }

  function openNotifications() {
    navigate('notifications')
    loadNotifications().catch(() => {})
  }

  return (
    <SafeAreaView style={styles.app} edges={['top']}>
    <View style={styles.topBar}>
        <Image source={require('./assets/icon.png')} style={styles.brandMini} />
        <View style={styles.flex}>
          <Text style={styles.topBrand}>Foodly</Text>
          <View style={styles.topRestaurantRow}>
            {restaurant ? <RestaurantLogo restaurant={restaurant} size={20} style={styles.topRestaurantLogo} /> : null}
            <Text style={styles.topRestaurant} numberOfLines={1}>{restaurant?.name || 'Aucun restaurant'}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Notifications${unreadCount ? `, ${unreadCount} non lues` : ''}`}
          onPress={openNotifications}
          style={styles.notificationButton}
        >
          <Text style={styles.notificationIcon}>🔔</Text>
          {unreadCount > 0 ? (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          ) : null}
        </Pressable>
        <Pressable onPress={() => navigate('profile')} style={styles.topAvatar}>
          <Text style={styles.topAvatarText}>{(user?.full_name || user?.email || 'F')[0].toUpperCase()}</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {screen === 'home' ? <HomeScreen user={user} restaurants={restaurants} restaurant={restaurant} onSelectRestaurant={selectRestaurant} onNavigate={navigate} refreshKey={refreshKey} /> : null}
        {screen === 'create' ? <CreateScreen key={restaurant?.id} restaurant={restaurant} onCreated={onCreated} /> : null}
        {screen === 'publications' ? <PublicationsScreen user={user} restaurant={restaurant} refreshKey={refreshKey} /> : null}
        {screen === 'team' ? <TeamScreen restaurant={restaurant} user={user} onReload={reload} onSelectRestaurant={(id) => id === 'open-list' ? navigate('restaurants') : selectRestaurant(id)} refreshKey={refreshKey} /> : null}
        {screen === 'more' ? <MoreScreen onNavigate={navigate} onLogout={logout} /> : null}
        {screen === 'restaurants' ? <RestaurantsScreen restaurants={restaurants} restaurant={restaurant} onSelect={selectRestaurant} onReload={reload} /> : null}
        {screen === 'profile' ? <ProfileScreen user={user} restaurant={restaurant} onLogout={logout} /> : null}
        {screen === 'settings' ? <SettingsScreen user={user} restaurant={restaurant} onUserUpdated={onUserUpdated} onReload={reload} /> : null}
        {screen === 'notifications' ? (
          <NotificationsScreen
            notifications={notifications}
            total={notificationTotal}
            unreadCount={unreadCount}
            loading={notificationLoading}
            error={notificationError}
            onLoad={() => loadNotifications().catch(() => {})}
            onLoadMore={() => loadNotifications(true).catch(() => {})}
            onOpen={openNotification}
            onReadAll={markAllNotificationsRead}
          />
        ) : null}
        {screen === 'calendar' ? (
          <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
            <Heading title="Calendrier" />
            <Card><Text style={styles.muted}>La programmation des publications n’est pas encore disponible.</Text></Card>
          </ScrollView>
        ) : null}
      </KeyboardAvoidingView>
      {!keyboardVisible ? (
        <View style={[styles.tabBar, { paddingBottom: insets.bottom + 6 }]}>
          {TABS.map(([key, label, icon]) => (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: screen === key }} onPress={() => navigate(key)} style={styles.tab}>
              <Text style={[styles.tabIcon, screen === key && styles.tabActive]}>{icon}</Text>
              <Text style={[styles.tabLabel, screen === key && styles.tabActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </SafeAreaView>
  )
}

function AppContent() {
  const [status, setStatus] = useState('loading')
  const [user, setUser] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [restaurantId, setRestaurantId] = useState(null)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const reload = useCallback(async (preferredId) => {
    setError('')
    const [me, list] = await Promise.all([api('/v1/auth/me'), api('/v1/restaurants/')])
    setUser(me)
    setRestaurants(list)
    const savedId = await SecureStore.getItemAsync('foodly_restaurant_id')
    const choice = [preferredId, savedId].find((candidate) => candidate && list.some((item) => item.id === candidate))
      || list[0]?.id
      || null
    setRestaurantId(choice)
    if (choice) await SecureStore.setItemAsync('foodly_restaurant_id', choice)
    else await SecureStore.deleteItemAsync('foodly_restaurant_id')
    setStatus('ready')
    return list
  }, [])
  const reloadAndRefresh = useCallback(async (preferredId) => {
    const list = await reload(preferredId)
    setRefreshKey((value) => value + 1)
    return list
  }, [reload])
  const refreshScreen = useCallback(() => setRefreshKey((value) => value + 1), [])

  useEffect(() => {
    let active = true
    async function restore() {
      try {
        const token = await getAccessToken()
        if (!token) {
          if (active) setStatus('signed-out')
          return
        }
        await reload()
      } catch (restoreError) {
        if (!active) return
        setError(messageOf(restoreError))
        setStatus(restoreError.status === 401 ? 'signed-out' : 'error')
      }
    }
    restore()
    return () => { active = false }
  }, [reload])

  async function selectRestaurant(id) {
    setRestaurantId(id)
    if (id) await SecureStore.setItemAsync('foodly_restaurant_id', id)
    else await SecureStore.deleteItemAsync('foodly_restaurant_id')
    setRefreshKey((value) => value + 1)
  }

  const logout = useCallback(async () => {
    const refreshToken = await getRefreshToken()
    if (refreshToken) {
      try {
        await api('/v1/auth/logout', { method: 'POST', body: { refresh_token: refreshToken }, auth: false })
      } catch {
        // Local sign-out must still complete if the network is unavailable.
      }
    }
    await clearSession()
    setUser(null)
    setRestaurants([])
    setRestaurantId(null)
    setStatus('signed-out')
  }, [])

  async function authenticated() {
    try {
      await reload()
    } catch (requestError) {
      setError(messageOf(requestError))
      setStatus('error')
    }
  }

  if (status === 'loading') {
    return <View style={styles.boot}><StatusBar barStyle="dark-content" /><Loading label="Préparation de votre espace…" /></View>
  }
  if (status === 'error') {
    return (
      <View style={styles.boot}>
        <StatusBar barStyle="dark-content" />
        <Card><Text style={styles.sectionTitle}>Connexion au serveur impossible</Text><ErrorText>{error}</ErrorText><Button title="Réessayer" onPress={() => { setStatus('loading'); reload().catch((e) => { setError(messageOf(e)); setStatus('error') }) }} /><Button title="Se reconnecter" variant="secondary" onPress={logout} /></Card>
      </View>
    )
  }
  if (status === 'signed-out') {
    return <><StatusBar barStyle="dark-content" /><AuthScreen onAuthenticated={authenticated} /></>
  }

  const restaurant = restaurants.find((item) => item.id === restaurantId) || null
  return (
    <>
      <StatusBar barStyle="dark-content" backgroundColor={C.canvas} />
      <AppShell
        user={user}
        restaurants={restaurants}
        restaurant={restaurant}
        selectRestaurant={selectRestaurant}
        reload={reloadAndRefresh}
        logout={logout}
        refreshKey={refreshKey}
        onCreated={refreshScreen}
        onUserUpdated={setUser}
      />
    </>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: C.canvas },
  screen: { flex: 1 },
  boot: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: C.canvas },
  authScreen: { flex: 1, backgroundColor: C.canvas },
  authContent: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  authBrandImage: { width: 72, height: 72, borderRadius: 18, alignSelf: 'center' },
  brandTitle: { textAlign: 'center', color: C.navy, fontSize: 30, fontWeight: '900', marginTop: 10 },
  authIntro: { textAlign: 'center', color: C.muted, marginTop: 6, marginBottom: 22 },
  authCard: { padding: 22 },
  authSwitch: { marginTop: 18, textAlign: 'center', color: C.muted },
  linkText: { color: C.accent, fontWeight: '800' },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingBottom: 12, backgroundColor: C.white, borderBottomWidth: 1, borderColor: C.line },
  brandMini: { width: 38, height: 38, borderRadius: 12, marginRight: 10 },
  topBrand: { color: C.navy, fontSize: 17, fontWeight: '900' },
  topRestaurant: { color: C.muted, fontSize: 12, marginTop: 1 },
  topRestaurantRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  topRestaurantLogo: { borderRadius: 6 },
  topAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' },
  topAvatarText: { color: C.accent, fontWeight: '800' },
  notificationButton: { width: 38, height: 38, marginRight: 8, alignItems: 'center', justifyContent: 'center' },
  notificationIcon: { fontSize: 20 },
  notificationBadge: { position: 'absolute', top: 0, right: 0, minWidth: 17, height: 17, paddingHorizontal: 3, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  notificationBadgeText: { color: C.white, fontSize: 9, fontWeight: '900' },
  page: { padding: 18, paddingBottom: 32, gap: 14 },
  eyebrow: { color: C.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: -8 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { color: C.ink, fontSize: 25, fontWeight: '900', letterSpacing: -0.5 },
  subheading: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, padding: 16, gap: 12 },
  sectionTitle: { color: C.ink, fontSize: 15, fontWeight: '800' },
  muted: { color: C.muted, fontSize: 13, lineHeight: 19 },
  fieldWrap: { gap: 6, marginTop: 2 },
  fieldLabel: { color: C.ink, fontSize: 12, fontWeight: '800' },
  input: { minHeight: 46, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, color: C.ink, backgroundColor: '#fbfbfe', fontSize: 14 },
  inputReadOnly: { color: C.muted, backgroundColor: C.canvas },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  button: { minHeight: 46, paddingHorizontal: 15, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { minHeight: 36, paddingHorizontal: 11, borderRadius: 10 },
  buttonSecondary: { backgroundColor: C.accentSoft, borderWidth: 1, borderColor: '#dedaff' },
  buttonDanger: { backgroundColor: '#fff0f1', borderWidth: 1, borderColor: '#f1ccd1' },
  buttonDisabled: { opacity: 0.55 },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  buttonText: { color: C.white, fontWeight: '800', fontSize: 13 },
  buttonTextDark: { color: C.accent },
  error: { color: C.red, fontSize: 13, lineHeight: 18 },
  loading: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  flex: { flex: 1 },
  chipRow: { gap: 8, paddingVertical: 3 },
  filterRow: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  restaurantChipLogo: { borderRadius: 12 },
  chipSelected: { backgroundColor: C.navy, borderColor: C.navy },
  chipText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  chipTextSelected: { color: C.white },
  quickActions: { flexDirection: 'row', gap: 10 },
  quickCard: { flex: 1, backgroundColor: C.white, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.line, gap: 5 },
  quickIcon: { color: C.accent, fontSize: 22, fontWeight: '900' },
  quickTitle: { color: C.ink, fontWeight: '800', fontSize: 13 },
  quickText: { color: C.muted, fontSize: 11, lineHeight: 16 },
  listRow: { flexDirection: 'row', alignItems: 'center' },
  publicTag: { color: C.green, fontWeight: '800', fontSize: 11, marginTop: 5 },
  privateTag: { color: C.muted, fontWeight: '700', fontSize: 11, marginTop: 5 },
  modeOption: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.line, borderRadius: 13, padding: 12 },
  optionSection: { gap: 10, borderTopWidth: 1, borderColor: C.line, paddingTop: 16 },
  referenceRow: { gap: 9, paddingVertical: 2 },
  referenceOption: { width: 82, gap: 5, alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 5 },
  referenceSelected: { borderWidth: 2, borderColor: C.accent },
  referenceImage: { width: 68, height: 66, borderRadius: 7, backgroundColor: C.canvas },
  referenceLabel: { color: C.ink, fontSize: 10, fontWeight: '700', maxWidth: 72 },
  noReference: { width: 68, height: 66, borderRadius: 7, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' },
  uploadReference: { width: 68, height: 66, borderRadius: 7, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' },
  uploadReferenceText: { color: C.accent, fontSize: 25, fontWeight: '800' },
  modeSelected: { borderColor: C.accent, backgroundColor: '#f7f6ff' },
  radio: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, borderColor: C.line },
  radioSelected: { borderWidth: 6, borderColor: C.accent },
  topSpace: { marginTop: 6 },
  photoPlaceholder: { minHeight: 145, alignItems: 'center', justifyContent: 'center', backgroundColor: C.canvas, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#cdd0df', gap: 7 },
  photoIcon: { color: C.accent, fontSize: 32 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photoThumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: C.canvas },
  saved: { color: C.green, fontSize: 12, fontWeight: '700' },
  stepper: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, gap: 5 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: C.line },
  stepBarDone: { backgroundColor: C.accent },
  stepLabel: { color: C.muted, fontSize: 10, fontWeight: '700' },
  modeIcon: { width: 54, height: 54, borderRadius: 13 },
  price: { color: C.accent, fontSize: 12, fontWeight: '800' },
  previewFrame: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: 14, overflow: 'hidden', backgroundColor: C.navy },
  previewImage: { width: '100%', height: '100%' },
  previewHint: { color: C.white, fontSize: 13, textAlign: 'center', padding: 16 },
  previewBusy: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(27,32,54,0.7)' },
  buttonRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.canvas, borderRadius: 12 },
  gallery: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  publicationCard: { width: '48.5%', padding: 8, gap: 8 },
  publicationImage: { width: '100%', minHeight: 125, backgroundColor: C.canvas, borderRadius: 10 },
  publicationInfo: { gap: 3 },
  publicationActions: { flexDirection: 'row', gap: 5, marginTop: 6, flexWrap: 'wrap' },
  viewer: { flex: 1, backgroundColor: '#10121b', paddingTop: Platform.OS === 'ios' ? 58 : 36, paddingHorizontal: 14, paddingBottom: 25 },
  viewerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46 },
  viewerTitle: { color: C.white, fontSize: 16, fontWeight: '800' },
  closeText: { color: C.white, fontWeight: '700', padding: 8 },
  viewerImage: { flex: 1, width: '100%', marginVertical: 10 },
  viewerMeta: { color: '#c7c9d3', textAlign: 'center', padding: 10 },
  restaurantCard: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  activeTag: { color: C.green, fontWeight: '800', alignSelf: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,22,35,0.42)', padding: 12 },
  modalScrollContent: { flexGrow: 1, justifyContent: 'flex-end' },
  formModal: { padding: 20, marginBottom: Platform.OS === 'ios' ? 18 : 0 },
  restaurantLogoPreview: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoPreview: { borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  issuedCode: { padding: 14, borderRadius: 12, backgroundColor: C.accentSoft, gap: 8, alignItems: 'center' },
  codeText: { color: C.accent, fontSize: 25, fontWeight: '900', letterSpacing: 3 },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, borderColor: C.line, gap: 10 },
  memberName: { color: C.ink, fontSize: 13, fontWeight: '800' },
  buttonStack: { gap: 6, alignItems: 'stretch' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  chevron: { color: C.accent, fontSize: 24, fontWeight: '700' },
  profileCard: { alignItems: 'center', paddingVertical: 25 },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.white, fontSize: 21, fontWeight: '900' },
  profileName: { color: C.ink, fontSize: 18, fontWeight: '900', marginTop: 6 },
  notificationCard: { gap: 6 },
  notificationUnread: { borderColor: C.accent, backgroundColor: '#faf9ff' },
  tabBar: { flexDirection: 'row', backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line, paddingBottom: Platform.OS === 'ios' ? 20 : 6, paddingTop: 7 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 48 },
  tabIcon: { color: C.muted, fontSize: 20, fontWeight: '800', lineHeight: 23 },
  tabLabel: { color: C.muted, fontSize: 10, fontWeight: '700' },
  tabActive: { color: C.accent },
})
