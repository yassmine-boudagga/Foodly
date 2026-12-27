import { Pressable, StyleSheet, Text, View } from 'react-native'
import { FORMATS } from './formats'
import { C } from './theme'

export default function FormatPicker({ mode, value, onChange }) {
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Format du visuel">
      {FORMATS.filter((item) => mode === 'enhancer' || !item.enhancerOnly).map((item) => {
        const selected = item.id === value
        const height = item.ratio > 1 ? 20 : 34
        return (
          <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(item.id)}
            style={[styles.option, selected && styles.selected]}
          >
            <View style={styles.shapeBox}>
              <View style={[styles.shape, { height, width: height * item.ratio }, selected && styles.shapeSelected]} />
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.description}>{item.description}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  option: { flexBasis: '45%', flexGrow: 1, alignItems: 'center', gap: 5, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: C.line },
  selected: { borderColor: C.accent, backgroundColor: '#f7f6ff' },
  shapeBox: { height: 38, alignItems: 'center', justifyContent: 'center' },
  shape: { borderWidth: 2, borderColor: '#b5b9c8', borderRadius: 5 },
  shapeSelected: { borderColor: C.accent, backgroundColor: C.accentSoft },
  title: { color: C.ink, fontSize: 13, fontWeight: '800' },
  description: { color: C.muted, fontSize: 11, textAlign: 'center' },
})
