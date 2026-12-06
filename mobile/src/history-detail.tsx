import { ImpactCard } from './impact-card';
import { actionForStatus } from './impact-summary';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { HistoryEntry } from './history-store';
import { categoryName, useLanguage } from './language';
import { colors, styles as s } from './styles';
import { Eyebrow, Icon, type IconName } from './ui';

// Completed actions use a local summary, not another recommendation or AI call.
export function HistoryDetail({ entry }: { entry: HistoryEntry }) {
  const { language, text } = useLanguage();
  const { item, price } = entry.result;
  const status = entry.status;
  const category = categoryName(item.category, language);
  const name = [item.make, item.model].filter(Boolean).join(' ') || category;
  const title = status === 'sold' ? text('Продадено', 'Sold')
    : status === 'given' ? text('Подарено', 'Given away') : text('Рециклирано', 'Recycled');
  const icon: IconName = status === 'sold' ? 'pricetag-outline' : status === 'given' ? 'heart-outline' : 'leaf-outline';
  const locale = language === 'mk' ? 'mk-MK' : 'en-US';
  const date = new Date(entry.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const estimate = price.kind !== 'unknown' && price.low_den !== null
    ? `${price.low_den.toLocaleString(locale)}${price.high_den !== null && price.high_den !== price.low_den ? `–${price.high_den.toLocaleString(locale)}` : ''} ${text('ден.', 'MKD')}`
    : undefined;

  return <View style={styles.screen}>
    <View style={styles.status}>
      <Icon name={icon} size={28} color={colors.teal} />
      <View style={s.flex}>
        <Text style={styles.title}>{title}</Text>
      </View>
    </View>
    <ImpactCard report={entry.result.impact} action={actionForStatus(entry.status) ?? 'unknown'} />
    <View style={styles.itemHeader}>
      <Image source={{ uri: entry.photoUri }} style={styles.photo} resizeMode="cover" accessibilityLabel={name} />
      <View style={styles.itemText}>
        <Text style={[s.cardTitle, styles.itemName]}>{name}</Text>
        <Text style={[s.small, styles.photoCaption]}>{category}</Text>
        <Text style={[s.small, styles.photoCaption]}>{text('Проверено на', 'Scanned on')}: {date}</Text>
      </View>
    </View>
    {status === 'sold' && <View style={styles.details}>
      <Eyebrow>{text('ПРОЦЕНА ПРИ ПРОВЕРКАТА', 'ESTIMATE AT SCAN TIME')}</Eyebrow>
      <Text style={styles.title}>{estimate || text('Нема зачувана процена', 'No saved estimate')}</Text>
      <Text style={[s.small, styles.secondaryText]}>{text('Ова не е конечната продажна цена. Таа не е внесена во Vredi.', 'This is not the final sale price. No sale price was recorded in Vredi.')}</Text>
    </View>}
    <View style={styles.details}>
      <Eyebrow>{status === 'recycled' ? text('МАТЕРИЈАЛ И КАТЕГОРИЈА', 'MATERIAL AND CATEGORY') : text('ЗАЧУВАНИ ДЕТАЛИ', 'SAVED DETAILS')}</Eyebrow>
      <Text style={[s.body, styles.bodyText]}>{text('Категорија', 'Category')}: {category}</Text>
      <Text style={[s.body, styles.bodyText]}>{text('Материјал', 'Material')}: {item.material || text('Не е утврден', 'Not identified')}</Text>
      {status !== 'recycled' && item.condition && <Text style={[s.body, styles.bodyText]}>{text('Состојба при проверката', 'Condition at scan time')}: {item.condition}</Text>}
      <Text style={[s.small, styles.secondaryText]}>{text('За промена на статусот, врати се во историјата.', 'To change the status, return to History.')}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { gap: 22 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: 22, backgroundColor: colors.sage },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: colors.ink },
  itemName: { fontSize: 20, lineHeight: 27 },
  photoCaption: { fontSize: 16, lineHeight: 23 },
  secondaryText: { fontSize: 15, lineHeight: 22 },
  bodyText: { fontSize: 18, lineHeight: 27 },
  itemHeader: { gap: 14 },
  itemText: { gap: 5 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 22, backgroundColor: colors.surface },
  details: { padding: 18, gap: 10, borderRadius: 22, backgroundColor: colors.surface },
});
