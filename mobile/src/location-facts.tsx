import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from './language';
import { colors } from './styles';
import { Icon } from './ui';

// Public map categories describe source listings, not a Vredi acceptance check.
// Keep this distinct from the verified directory contacts in the result screen.
export function LocationFacts({ material, source, sourceUrl }: {
  material: string;
  source: string;
  sourceUrl: string;
}) {
  const { text } = useLanguage();

  async function openSource() {
    try {
      await Linking.openURL(sourceUrl);
    } catch {
      Alert.alert(text('Изворот не може да се отвори', 'Cannot open the source'),
        text('Провери ја конекцијата и пробај повторно.', 'Check your connection and try again.'));
    }
  }

  return <View style={styles.facts}>
    <View style={styles.material}>
      <Icon name="layers-outline" size={19} color={colors.teal} />
      <View style={styles.flex}>
        <Text style={styles.label}>{text('Прифаќа според изворот', 'Accepts according to source')}</Text>
        <Text style={styles.value}>{material}</Text>
      </View>
    </View>
    <Text style={styles.note}>{text(
      'Провери ги условите кај изворот пред да го однесеш предметот.',
      'Check the source’s acceptance rules before taking your item.',
    )}</Text>
    <Pressable accessibilityRole="link" accessibilityLabel={text(`Отвори извор: ${source}`, `Open source: ${source}`)}
      onPress={() => void openSource()} style={({ pressed }) => [styles.source, pressed && styles.pressed]}>
      <Text style={styles.sourceText}>{text('Извор', 'Source')}: {source}</Text>
      <Icon name="open-outline" size={16} color={colors.teal} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  facts: { gap: 9, paddingVertical: 12 },
  flex: { flex: 1 },
  material: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 15, backgroundColor: colors.sage },
  label: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  value: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  source: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceText: { flexShrink: 1, color: colors.teal, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  pressed: { opacity: 0.65 },
});
