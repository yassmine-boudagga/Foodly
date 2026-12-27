import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { REQUEST_IDEAS, REQUEST_LIMIT, addIdea, removeIdea } from './requestIdeas'
import { C } from './theme'

const PLACEHOLDERS = {
  enhancer: 'Ex. retirez les tasses autour de l’assiette et réchauffez un peu la lumière…',
  custom: 'Ex. ambiance de Noël, tons rouge et or, avec une nappe à carreaux…',
  premium: 'Ex. éclairage aux bougies, verres en cristal, ambiance noir et or…',
}

/** The owner's optional request: free text plus combinable inspiration chips. */
export default function RequestComposer({ mode, value, onChange }) {
  const groups = REQUEST_IDEAS[mode] ?? []
  const [groupId, setGroupId] = useState(groups[0]?.id)
  const group = groups.find((item) => item.id === groupId) ?? groups[0]

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Votre demande <Text style={styles.muted}>(optionnel)</Text></Text>
      <Text style={styles.muted}>
        Ce que vous voulez de précis. Votre demande passe avant le style par défaut du mode.
      </Text>
      <TextInput
        accessibilityLabel="Votre demande"
        multiline
        maxLength={REQUEST_LIMIT}
        value={value}
        onChangeText={onChange}
        placeholder={PLACEHOLDERS[mode]}
        placeholderTextColor={C.muted}
        style={styles.input}
      />
      <View style={styles.between}>
        <Text style={[styles.small, styles.flex]}>Le plat lui-même n’est jamais modifié.</Text>
        <Text style={[styles.small, value.length >= REQUEST_LIMIT ? styles.full : value.length > REQUEST_LIMIT - 40 && styles.nearlyFull]}>
          {value.length}/{REQUEST_LIMIT}
        </Text>
        {value ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onChange('')}>
            <Text style={styles.clear}>Effacer</Text>
          </Pressable>
        ) : null}
      </View>
      {group ? (
        <>
          <View style={styles.tabs}>
            {groups.map((item) => {
              const selected = item.id === group.id
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setGroupId(item.id)}
                  style={[styles.tab, selected && styles.tabSelected]}
                >
                  <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{item.label}</Text>
                </Pressable>
              )
            })}
          </View>
          <View style={styles.ideas}>
            {group.ideas.map((idea) => {
              const added = value.includes(idea)
              const noRoom = !added && addIdea(value, idea).length > REQUEST_LIMIT
              return (
                <Pressable
                  key={idea}
                  accessibilityRole="button"
                  accessibilityState={{ selected: added, disabled: noRoom }}
                  disabled={noRoom}
                  onPress={() => onChange(added ? removeIdea(value, idea) : addIdea(value, idea))}
                  style={[styles.idea, added && styles.ideaAdded, noRoom && styles.disabled]}
                >
                  <Text style={[styles.ideaText, added && styles.ideaTextAdded]}>{added ? '✓' : '+'} {idea}</Text>
                </Pressable>
              )
            })}
          </View>
          <Text style={styles.small}>Touchez une idée pour l’ajouter ou la retirer, puis complétez librement.</Text>
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  flex: { flex: 1 },
  title: { color: C.ink, fontSize: 15, fontWeight: '800' },
  muted: { color: C.muted, fontSize: 13, lineHeight: 19, fontWeight: '400' },
  small: { color: C.muted, fontSize: 11 },
  nearlyFull: { color: C.amber },
  full: { color: C.red },
  input: { minHeight: 96, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 13, color: C.ink, backgroundColor: '#fbfbfe', fontSize: 14, textAlignVertical: 'top' },
  between: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clear: { color: C.accent, fontSize: 12, fontWeight: '800' },
  tabs: { flexDirection: 'row', alignSelf: 'flex-start', gap: 4, padding: 4, borderRadius: 12, backgroundColor: C.canvas },
  tab: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
  tabSelected: { backgroundColor: C.white },
  tabText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  tabTextSelected: { color: C.ink },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: { borderWidth: 1, borderColor: C.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  ideaAdded: { borderColor: C.accent, backgroundColor: C.accentSoft },
  ideaText: { color: C.muted, fontSize: 12, fontWeight: '600' },
  ideaTextAdded: { color: C.accent },
  disabled: { opacity: 0.4 },
})
