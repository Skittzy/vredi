import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { historyStore } from './history';
import { historyStatusLabels, type HistoryEntry, type HistoryStatus } from './history-store';
import { categoryName, useLanguage } from './language';
import { colors, styles as s } from './styles';
import { Button, Eyebrow, Icon } from './ui';

export function History({ onOpen }: { onOpen: (entry: HistoryEntry) => void }) {
  const { language, text } = useLanguage();
  const outcomes = { sell: text('Продади', 'Sell'), give: text('Подари', 'Give'), recycle: text('Рециклирај', 'Recycle'), unknown: text('Нема сигурна препорака', 'No confident recommendation') };
  const statusNames = {
    pending: text('Без одлука', 'Undecided'), sold: text('Продадено', 'Sold'),
    given: text('Подарено', 'Given away'), recycled: text('Рециклирано', 'Recycled'),
  };
  const nameOf = (entry: HistoryEntry) => [entry.result.item.make, entry.result.item.model].filter(Boolean).join(' ')
    || categoryName(entry.result.item.category, language);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [unavailable, setUnavailable] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryStatus | 'all'>('all');
  const [selected, setSelected] = useState<HistoryEntry>();
  const [busy, setBusy] = useState(false);
  const mutationLock = useRef(false);

  // Reload on each visit; ignore reads that finish after leaving or retrying.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    historyStore.load().then(data => {
      if (!active) return;
      setEntries(data.entries);
      setUnavailable(data.unavailable);
    }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  // Search saved metadata locally without sending photos to the API again.
  const visible = entries.filter(entry => {
    const text = [nameOf(entry), categoryName(entry.result.item.category, language), outcomes[entry.result.outcome]]
      .join(' ').toLocaleLowerCase('mk-MK');
    return (filter === 'all' || (entry.status ?? 'pending') === filter)
      && text.includes(query.trim().toLocaleLowerCase('mk-MK'));
  });

  async function changeEntry(entry: HistoryEntry, status?: HistoryStatus) {
    // Lock before rendering to prevent double taps from racing disk operations.
    if (mutationLock.current) return;
    mutationLock.current = true;
    setBusy(true);
    try {
      if (status) {
        await historyStore.setStatus(entry.id, status);
        setEntries(current => current.map(value => value.id === entry.id ? { ...value, status } : value));
      } else {
        await historyStore.remove(entry.id);
        setEntries(current => current.filter(value => value.id !== entry.id));
      }
      setSelected(undefined);
    } catch {
      Alert.alert(text('Промената не е зачувана', 'Change not saved'), text('Пробај повторно.', 'Please try again.'));
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  }

  function confirmDelete(entry: HistoryEntry) {
    Alert.alert(text('Избриши ја проверката?', 'Delete this check?'), text('Зачуваната фотографија и резултатот ќе се избришат од Vredi. Оригиналната фотографија во галеријата останува.', 'The saved photo and result will be deleted from Vredi. The original gallery photo will remain.'), [
      { text: text('Откажи', 'Cancel'), style: 'cancel' },
      { text: text('Избриши', 'Delete'), style: 'destructive', onPress: () => void changeEntry(entry) },
    ]);
  }

  return <View style={s.historyScreen}>
    <View>
      <Eyebrow>{text('ТВОИТЕ ПРЕДМЕТИ', 'YOUR ITEMS')}</Eyebrow>
      <Text style={s.heading}>{text('Претходни проверки', 'Previous checks')}</Text>
      <Text style={s.body}>{text('Фотографиите и завршените проверки се зачувани на овој уред.', 'Photos and completed checks are saved on this device.')}</Text>
    </View>
    {loading ? <ActivityIndicator color={colors.teal} accessibilityLabel={text('Се вчитува историјата', 'Loading history')} />
      : error ? <View style={s.emptyCard}>
        <Text style={s.body} accessibilityRole="alert">{text('Историјата не можеше да се вчита. Пробај повторно.', 'History could not be loaded. Please try again.')}</Text>
        <Button label={text('Пробај повторно', 'Try again')} onPress={() => setAttempt(value => value + 1)} />
      </View> : <>
        {unavailable > 0 && <Text style={s.body} accessibilityRole="alert">{text('Некои зачувани проверки не може да се отворат.', 'Some saved checks cannot be opened.')}</Text>}
        {entries.length > 0 && <View style={styles.tools}>
          <View style={styles.search}>
            <Icon name="search-outline" size={20} color={colors.teal} />
            <TextInput value={query} onChangeText={setQuery} placeholder={text('Пребарај предмети', 'Search items')}
              placeholderTextColor={colors.teal} accessibilityLabel={text('Пребарај зачувани предмети', 'Search saved items')}
              style={styles.input} returnKeyType="search" autoCorrect={false} />
            {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={text('Исчисти пребарување', 'Clear search')}
              onPress={() => setQuery('')} style={styles.smallAction}><Icon name="close" size={20} /></Pressable>}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} keyboardShouldPersistTaps="handled">
            {(['all', 'pending', 'sold', 'given', 'recycled'] as const).map(value => <Pressable key={value}
              accessibilityRole="button" accessibilityState={{ selected: filter === value }}
              onPress={() => setFilter(value)} style={[styles.chip, filter === value && styles.chipActive]}>
              <Text style={[styles.chipText, filter === value && styles.chipTextActive]}>{value === 'all' ? text('Сите', 'All') : statusNames[value]}</Text>
            </Pressable>)}
          </ScrollView>
        </View>}
        {entries.length === 0 ? <View style={s.emptyCard}>
          <View style={s.emptyArt}>
            <View style={s.emptyArtBack} />
            <View style={s.emptyArtFront}><Icon name="images-outline" size={40} /></View>
          </View>
          <Text style={s.emptyTitle}>{unavailable ? text('Нема достапни проверки', 'No checks available') : text('Сè уште нема проверки', 'No checks yet')}</Text>
          <Text style={[s.body, s.centerText]}>{text('Заврши ја анализата на предметот за да се зачува тука.', 'Complete an item analysis to save it here.')}</Text>
        </View> : visible.length === 0 ? <View style={s.emptyCard}>
          <Icon name="search-outline" size={32} />
          <Text style={s.emptyTitle}>{text('Нема совпаѓања', 'No matches')}</Text>
          <Text style={[s.body, s.centerText]}>{text('Пробај друг збор или прикажи ги сите проверки.', 'Try another word or show all checks.')}</Text>
          <Button label={text('Прикажи ги сите', 'Show all')} secondary onPress={() => { setQuery(''); setFilter('all'); }} />
        </View> : visible.map(entry => {
          const name = nameOf(entry);
          const status = entry.status ?? 'pending';
          // A recorded action replaces the recommendation on the card only.
          const cardStatus = status === 'pending' ? outcomes[entry.result.outcome] : statusNames[status];
          const date = new Date(entry.createdAt).toLocaleString(language === 'mk' ? 'mk-MK' : 'en-US', {
            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
          });
          return <View key={entry.id} style={styles.card}>
            <Pressable accessibilityRole="button"
              accessibilityLabel={`${name}, ${cardStatus}, ${date}. ${text('Отвори зачуван резултат.', 'Open saved result.')}`}
              onPress={() => onOpen(entry)} style={({ pressed }) => [styles.cardMain, pressed && s.pressed]}>
              <Image source={{ uri: entry.photoUri }} style={styles.photo} accessibilityLabel={name} />
              <View style={s.flex}>
                <Text style={s.cardTitle}>{name}</Text>
                <Text style={styles.outcome}>{cardStatus}</Text>
                <Text style={s.small}>{date}</Text>
                {status === 'pending' && <Text style={styles.status}>{statusNames.pending}</Text>}
              </View>
              <Icon name="chevron-forward" size={20} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={text(`Промени статус за ${name}`, `Change status for ${name}`)}
              onPress={() => setSelected(entry)} style={({ pressed }) => [styles.manage, pressed && s.pressed]}>
              <Text style={styles.chipText}>{text('Промени статус', 'Change status')}</Text>
            </Pressable>
          </View>;
        })}
      </>}
    <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => { if (!busy) setSelected(undefined); }}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.dialogContent}>
            <Text style={s.cardTitle}>{text('Што се случи со предметот?', 'What happened to the item?')}</Text>
            <Text style={s.small}>{text('Твој запис за преземената акција. Препораката од анализата останува иста.', 'Your record of the action taken. The analysis recommendation stays the same.')}</Text>
            {(Object.keys(historyStatusLabels) as HistoryStatus[]).map(status => <Pressable key={status}
              disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy, selected: (selected?.status ?? 'pending') === status }}
              onPress={() => { if (selected) void changeEntry(selected, status); }}
              style={({ pressed }) => [styles.statusChoice, pressed && s.pressed]}>
              <Text style={styles.chipText}>{statusNames[status]}</Text>
              {(selected?.status ?? 'pending') === status && <Icon name="checkmark" size={22} color={colors.teal} />}
            </Pressable>)}
            {busy && <ActivityIndicator color={colors.teal} accessibilityLabel={text('Се зачувува промената', 'Saving change')} />}
            <Button label={text('Избриши проверка', 'Delete check')} secondary disabled={busy} onPress={() => { if (selected) confirmDelete(selected); }} />
            <Button label={text('Затвори', 'Close')} disabled={busy} onPress={() => setSelected(undefined)} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, backgroundColor: colors.surface, overflow: 'hidden' },
  cardMain: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  photo: { width: 76, height: 86, borderRadius: 17, backgroundColor: colors.sage },
  outcome: { color: colors.teal, fontSize: 14, fontWeight: '700', marginTop: 5 },
  tools: { gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, borderRadius: 18, backgroundColor: colors.surface },
  input: { flex: 1, minWidth: 0, minHeight: 52, padding: 12, fontSize: 16, color: colors.ink },
  smallAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  filters: { gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.surface },
  status: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: 8 },
  manage: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderTopWidth: 1, borderTopColor: colors.sage },
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.45)' },
  dialog: { maxHeight: '85%', borderRadius: 24, backgroundColor: colors.surface },
  dialogContent: { padding: 24, gap: 14 },
  statusChoice: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.sage },
});
