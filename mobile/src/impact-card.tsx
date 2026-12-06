import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ImpactMetric, ImpactReport } from './pipeline';
import { historyStore } from './history';
import { matchingImpact, resultImpactMetrics, summarizeImpact } from './impact-summary';
import { useLanguage } from './language';
import { colors } from './styles';
import { Icon } from './ui';

async function openSource(url: string, failure: string) {
  try { await Linking.openURL(url); } catch { Alert.alert(failure); }
}

function formattedValue(metric: ImpactMetric, locale: string) {
  return metric.value!.toLocaleString(locale, {
    maximumFractionDigits: metric.value! < 0.1 ? 3 : metric.value! < 10 ? 2 : 1,
  });
}

function displayUnit(metric: ImpactMetric, language: 'mk' | 'en') {
  if (metric.unit === 'kg CO2e') return 'kg CO₂e';
  if (metric.unit === 'litres') return 'L';
  if (metric.unit === 'item') return language === 'mk' ? 'предмет' : 'item';
  return metric.unit;
}

function MetricSpotlight({ metrics }: { metrics: ImpactMetric[] }) {
  const { language, text } = useLanguage();
  const locale = language === 'mk' ? 'mk-MK' : 'en-US';
  const [primary, secondary] = metrics;
  if (!primary) return null;
  const primaryLabel = primary.unit === 'kg CO2e'
    ? text('потенцијално избегнати емисии', 'potential emissions avoided')
    : language === 'mk' ? primary.label_mk : primary.label_en;
  return <View style={styles.spotlight}>
    <View style={styles.primaryMetric}>
      <Text style={styles.primaryValue}>{formattedValue(primary, locale)}</Text>
      <Text style={styles.primaryUnit}>{displayUnit(primary, language)}</Text>
    </View>
    <Text style={styles.primaryLabel}>{primaryLabel}</Text>
    {secondary && <View style={styles.secondaryMetric}>
      <Text style={styles.secondaryValue}>{formattedValue(secondary, locale)} {displayUnit(secondary, language)}</Text>
      <Text numberOfLines={2} style={styles.secondaryLabel}>{language === 'mk' ? secondary.label_mk : secondary.label_en}</Text>
    </View>}
  </View>;
}

function Evidence({ sources, children }: { sources: ImpactReport['sources']; children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const { text } = useLanguage();
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.link}>
      <Text style={styles.linkText}>{text('Како е проценето?', 'How is this estimated?')}</Text>
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.lime} />
    </Pressable>
    {expanded && <View style={styles.evidence}>
      {children}
      {sources.map(source => <Pressable key={source.url} accessibilityRole="link"
        onPress={() => void openSource(source.url, text('Изворот не може да се отвори.', 'Cannot open source.'))} style={styles.link}>
        <View style={styles.flex}><Text style={styles.linkText}>{source.organization}</Text><Text style={styles.note}>{source.title}</Text></View>
        <Icon name="open-outline" size={16} color={colors.lime} />
      </Pressable>)}
    </View>}
  </View>;
}

export function ImpactCard({ report, action }: { report: ImpactReport | null; action: string }) {
  const { language, text } = useLanguage();
  const matched = matchingImpact(report, action);
  const metrics = matched ? resultImpactMetrics(matched) : [];
  const contribution = action === 'sell'
    ? text('Со продажба, предметот останува во употреба подолго.', 'Selling keeps the item in use for longer.')
    : action === 'give'
      ? text('Со подарување, предметот добива уште една употреба.', 'Giving it away gives the item another life.')
      : text('Со рециклирање, вредните материјали може повторно да се искористат.', 'Recycling can return valuable materials to use.');

  return <View style={styles.card}>
    <View style={styles.heading}>
      <Text style={styles.eyebrow}>{text('ТВОЈОТ ЕФЕКТ', 'YOUR IMPACT')}</Text>
      <View style={styles.icon}><Icon name="leaf-outline" size={19} color={colors.lime} /></View>
    </View>
    {metrics.length ? <MetricSpotlight metrics={metrics} /> : <>
      <Text style={styles.fallbackTitle}>{text('Помалку отпад', 'Less waste')}</Text>
      <Text style={styles.fallbackLabel}>{text('Предметот добива подобар следен чекор.', 'The item gets a better next step.')}</Text>
    </>}
    <Text style={styles.contribution}>{contribution}</Text>
    {matched && <Evidence sources={matched.sources}>
      <Text style={styles.note}>{text('Ова е потенцијална процена, не директно мерење на предметот.', 'This is a potential estimate, not a direct measurement of the item.')}</Text>
      <Text style={styles.note}>{matched.caveats[language]}</Text>
      {matched.assumptions.reference_product != null && <Text style={styles.note}>{text('Референтен производ', 'Reference product')}: {String(matched.assumptions.reference_product)}</Text>}
      {metrics.map(metric => <Text key={metric.id} style={styles.note}>{language === 'mk' ? metric.explanation_mk : metric.explanation_en}</Text>)}
    </Evidence>}
  </View>;
}

export function HomeImpact() {
  const { text } = useLanguage();
  const [summary, setSummary] = useState<ReturnType<typeof summarizeImpact>>();
  const [failed, setFailed] = useState(false);
  const [unavailable, setUnavailable] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    historyStore.load().then(({ entries, unavailable: missing }) => {
      if (active) { setSummary(summarizeImpact(entries)); setUnavailable(missing); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  const metrics = summary ? resultImpactMetrics({ metrics: summary.metrics, headline: null }) : [];
  return <View style={styles.card}>
    <View style={styles.heading}>
      <Text style={styles.eyebrow}>{text('ТВОЈОТ ОТПЕЧАТОК', 'YOUR FOOTPRINT')}</Text>
      <View style={styles.icon}><Icon name="leaf-outline" size={19} color={colors.lime} /></View>
    </View>
    {failed ? <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.link}>
      <Text style={styles.linkText}>{text('Историјата не е достапна. Пробај повторно.', 'History unavailable. Try again.')}</Text>
    </Pressable> : !summary ? <ActivityIndicator color={colors.lime} /> : metrics.length ? <>
      <MetricSpotlight metrics={metrics} />
      <Text style={styles.contribution}>{text('Проценет вкупен ефект од твоите постапки.', 'Estimated combined impact of your actions.')}</Text>
      <Evidence sources={summary.sources}>
        <Text style={styles.note}>{text('Збир од достапните процени за продажба, подарување и рециклирање. Ова не е измерена заштеда.', 'A sum of available estimates for selling, giving and recycling. This is not a measured saving.')}</Text>
      </Evidence>
    </> : <>
      <Text style={styles.fallbackTitle}>{text('Секој добар избор се брои', 'Every better choice matters')}</Text>
      <Text style={styles.contribution}>{text('Кога ќе има сигурна бројчена процена, тука ќе го видиш најважниот ефект.', 'When a reliable estimate is available, your most meaningful impact will appear here.')}</Text>
    </>}
    {unavailable > 0 && <Text style={styles.note}>{text('Дел од историјата моментално не е достапен.', 'Part of the history is currently unavailable.')}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.ink, borderRadius: 28, padding: 20, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  eyebrow: { flex: 1, color: colors.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  icon: { width: 36, height: 36, borderRadius: 14, backgroundColor: 'rgba(203,255,62,0.12)', alignItems: 'center', justifyContent: 'center' },
  spotlight: { gap: 3 },
  primaryMetric: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  primaryValue: { color: colors.canvas, fontSize: 48, lineHeight: 54, fontWeight: '900', letterSpacing: -1.8 },
  primaryUnit: { color: colors.canvas, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  primaryLabel: { color: colors.mint, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  secondaryMetric: { marginTop: 10, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, backgroundColor: 'rgba(255,255,255,0.09)', flexDirection: 'row', alignItems: 'center', gap: 10 },
  secondaryValue: { color: colors.canvas, fontSize: 17, lineHeight: 22, fontWeight: '900' },
  secondaryLabel: { flex: 1, color: colors.mint, fontSize: 12, lineHeight: 16, textAlign: 'right' },
  fallbackTitle: { color: colors.canvas, fontSize: 30, lineHeight: 35, fontWeight: '900', letterSpacing: -0.8 },
  fallbackLabel: { color: colors.mint, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  contribution: { color: colors.canvas, fontSize: 13, lineHeight: 19 },
  note: { color: colors.mint, fontSize: 12, lineHeight: 18 },
  link: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  linkText: { color: colors.lime, fontSize: 13, fontWeight: '800', flexShrink: 1 },
  evidence: { gap: 9 },
  flex: { flex: 1 },
});
