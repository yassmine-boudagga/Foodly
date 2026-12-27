import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { CTA_PRESETS } from './overlay'
import { C } from './theme'

function Row({ label, hint, checked, onToggle, disabled = false, children }) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onToggle(!checked)}
        style={styles.rowHeader}
      >
        <View style={styles.flex}>
          <Text style={styles.label}>{label}</Text>
          {hint ? <Text style={styles.small}>{hint}</Text> : null}
        </View>
        <View style={[styles.box, checked && styles.boxChecked, disabled && styles.disabled]}>
          {checked ? <Text style={styles.check}>✓</Text> : null}
        </View>
      </Pressable>
      {checked ? children : null}
    </View>
  )
}

function Input({ label, value, maxLength, onChange, ...props }) {
  return (
    <View style={styles.inputWrap}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        maxLength={maxLength}
        onChangeText={onChange}
        placeholderTextColor={C.muted}
        style={[styles.input, props.multiline && styles.multiline]}
        {...props}
      />
      <Text style={[styles.small, styles.counter]}>{value.length}/{maxLength}</Text>
    </View>
  )
}

function Chip({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  )
}

/** Chooses exactly what is written on the visual. */
export default function OverlayEditor({ overlay, onChange, restaurant, mode }) {
  const hasLogo = Boolean(restaurant?.logo_asset_id)
  const set = (key, patch) => onChange({ ...overlay, [key]: { ...overlay[key], ...patch } })
  const customCta = !CTA_PRESETS.includes(overlay.cta.value)

  return (
    <View style={styles.section}>
      <View style={styles.rowHeader}>
        <Text style={[styles.title, styles.flex]}>Texte et logo sur le visuel</Text>
        <Switch
          accessibilityLabel="Texte et logo sur le visuel"
          value={overlay.enabled}
          onValueChange={(enabled) => onChange({ ...overlay, enabled })}
          trackColor={{ true: C.accent, false: '#cdd0df' }}
          thumbColor={C.white}
        />
      </View>
      <Text style={styles.muted}>
        {!overlay.enabled
          ? 'Désactivé : une image seule, sans texte, logo ni bouton.'
          : mode === 'enhancer'
            ? 'La photo retouchée reste identique : le texte est posé par-dessus. Cochez uniquement ce que vous voulez voir écrit.'
            : 'Cochez uniquement ce que vous voulez voir écrit. Les textes sont modifiables pour ce visuel.'}
      </Text>
      {overlay.enabled ? (
        <View style={styles.list}>
          <Row label="Nom du restaurant" checked={overlay.name.on} onToggle={(on) => set('name', { on })}>
            <Input label="Nom du restaurant" value={overlay.name.value} maxLength={120} placeholder="Nom affiché sur le visuel" onChange={(value) => set('name', { value })} />
          </Row>
          <Row label="Message promotionnel" hint="Le texte le plus visible, ex. une offre du jour." checked={overlay.promo.on} onToggle={(on) => set('promo', { on })}>
            <Input label="Message promotionnel" multiline value={overlay.promo.value} maxLength={160} placeholder="20% de réduction aujourd’hui !" onChange={(value) => set('promo', { value })} />
          </Row>
          <Row label="Bouton d’action (CTA)" hint="Un court appel à l’action, affiché comme un bouton." checked={overlay.cta.on} onToggle={(on) => set('cta', { on })}>
            <View style={styles.chips}>
              {CTA_PRESETS.map((item) => (
                <Chip key={item} label={item} selected={overlay.cta.value === item} onPress={() => set('cta', { value: item })} />
              ))}
              <Chip label="Personnalisé…" selected={customCta} onPress={() => { if (!customCta) set('cta', { value: '' }) }} />
            </View>
            {customCta ? (
              <Input label="Bouton d’action personnalisé" value={overlay.cta.value} maxLength={80} placeholder="Ex. Livraison offerte ce soir" onChange={(value) => set('cta', { value })} />
            ) : null}
          </Row>
          <Row label="Adresse" checked={overlay.address.on} onToggle={(on) => set('address', { on })}>
            <Input label="Adresse" value={overlay.address.value} maxLength={200} placeholder="12 rue de la Paix, Tunis" onChange={(value) => set('address', { value })} />
          </Row>
          <Row label="Téléphone" checked={overlay.phone.on} onToggle={(on) => set('phone', { on })}>
            <Input label="Téléphone" keyboardType="phone-pad" value={overlay.phone.value} maxLength={40} placeholder="+216 00 000 000" onChange={(value) => set('phone', { value })} />
          </Row>
          <Row
            label="Logo du restaurant"
            hint={hasLogo ? 'Intégré discrètement dans un coin.' : 'Aucun logo : ajoutez-en un dans les paramètres.'}
            checked={hasLogo && overlay.logo.on}
            disabled={!hasLogo}
            onToggle={(on) => set('logo', { on })}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: 10, borderTopWidth: 1, borderColor: C.line, paddingTop: 16 },
  flex: { flex: 1 },
  title: { color: C.ink, fontSize: 15, fontWeight: '800' },
  label: { color: C.ink, fontSize: 13, fontWeight: '700' },
  muted: { color: C.muted, fontSize: 13, lineHeight: 19 },
  small: { color: C.muted, fontSize: 11 },
  list: { borderWidth: 1, borderColor: C.line, borderRadius: 14, overflow: 'hidden' },
  row: { padding: 13, gap: 10, borderBottomWidth: 1, borderColor: C.line },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 25, height: 25, borderRadius: 7, borderWidth: 2, borderColor: '#cdd0df', alignItems: 'center', justifyContent: 'center' },
  boxChecked: { backgroundColor: C.accent, borderColor: C.accent },
  check: { color: C.white, fontSize: 14, fontWeight: '900' },
  disabled: { opacity: 0.5 },
  inputWrap: { gap: 4 },
  input: { minHeight: 44, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, color: C.ink, backgroundColor: '#fbfbfe', fontSize: 14 },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  counter: { textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  chipSelected: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  chipTextSelected: { color: C.white },
})
