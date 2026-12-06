import { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { liveStageLabel } from './loading-copy';
import { useLanguage, type Language } from './language';
import type { PipelineTrace, PipelineTraceEvent } from './pipeline';
import { colors } from './styles';
import { Icon } from './ui';

const statusMeta: Record<PipelineTraceEvent['status'], { symbol: string; label: [string, string]; color: string }> = {
  running: { symbol: '…', label: ['Во тек', 'In progress'], color: colors.teal },
  complete: { symbol: '✓', label: ['Успешно', 'Complete'], color: colors.teal },
  failed: { symbol: '×', label: ['Неуспешно', 'Failed'], color: colors.error },
  skipped: { symbol: '–', label: ['Прескокнато', 'Skipped'], color: colors.muted },
};

function duration(event: PipelineTraceEvent, language: Language) {
  if (event.duration_ms === null) return language === 'mk' ? 'во тек' : 'in progress';
  return event.duration_ms < 1000
    ? `${event.duration_ms} ms`
    : `${(event.duration_ms / 1000).toFixed(1)} s`;
}

function detailsText(event: PipelineTraceEvent) {
  return JSON.stringify({ ...event.details, ...(event.error ? { error: event.error } : {}) }, null, 2);
}

export function PipelineInspector({ trace, onMinimize }: {
  trace?: PipelineTrace;
  onMinimize: () => void;
}) {
  const { language, text } = useLanguage();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const report = trace ? JSON.stringify(trace, null, 2) : undefined;

  return <View style={styles.safe}>
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <View style={styles.headerCopy}>
        <Text style={styles.eyebrow}>{text('САМО ЗА РАЗВОЈ', 'DEVELOPMENT ONLY')}</Text>
        <Text style={styles.title}>{text('Дијагностика', 'Diagnostics')}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text('Минимизирај дијагностика', 'Minimize diagnostics')}
        hitSlop={8}
        onPress={onMinimize}
        style={({ pressed }) => [styles.minimize, pressed && styles.pressed]}
      >
        <Icon name="chevron-down" size={19} />
        <Text style={styles.minimizeText}>{text('Минимизирај', 'Minimize')}</Text>
      </Pressable>
    </View>

    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
      {trace ? <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <View style={[styles.liveDot, trace.status === 'failed' && styles.failedDot]} />
          <Text style={styles.summaryStatus}>{trace.status}</Text>
        </View>
        <Text style={styles.summaryText}>{trace.summary}</Text>
        <Text selectable style={styles.traceId}>Trace: {trace.trace_id}</Text>
      </View> : <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <View style={styles.waitingDot} />
          <Text style={styles.summaryStatus}>{text('СЕ ЧЕКА ТРАГА', 'WAITING FOR TRACE')}</Text>
        </View>
        <Text style={styles.summaryText}>{text('Дијагностиката сè уште не добила податоци.', 'Diagnostics have not received any data yet.')}</Text>
        <Text style={styles.waitingHelp}>{text('Провери дали API серверот работи, дали VREDI_DEBUG_TRACE=true е во вистинскиот .env и дали Expo е целосно рестартиран.', 'Check that the API server is running, VREDI_DEBUG_TRACE=true is in the correct .env, and Expo was fully restarted.')}</Text>
      </View>}

      <View style={styles.privacy}>
        <Icon name="shield-checkmark-outline" size={20} />
        <Text style={styles.privacyText}>{text('Се прикажуваат мерливи чекори и резултати. API клучеви, фотографијата и скриено моделско размислување не се снимаат.', 'Only observable steps and results are shown. API keys, the photo, and hidden model reasoning are not recorded.')}</Text>
      </View>

      {trace?.status === 'waiting_for_answer' && <Pressable
        accessibilityRole="button"
        accessibilityLabel={text('Минимизирај и одговори на прашањето', 'Minimize and answer the question')}
        onPress={onMinimize}
        style={({ pressed }) => [styles.answerReady, pressed && styles.pressed]}
      >
        <View style={styles.answerReadyCopy}>
          <Text style={styles.answerReadyTitle}>{text('Прашањето е подготвено', 'The question is ready')}</Text>
          <Text style={styles.answerReadyText}>{text('Минимизирај ја дијагностиката за да одговориш.', 'Minimize diagnostics to answer it.')}</Text>
        </View>
        <Icon name="arrow-forward" size={22} color={colors.canvas} />
      </Pressable>}

      {trace && <View style={styles.timeline}>
        {trace.events.map((event, index) => {
          const meta = statusMeta[event.status];
          const isExpanded = expanded[index] ?? event.status === 'failed';
          const hasDetails = Object.keys(event.details).length > 0 || Boolean(event.error);
          return <View key={`${event.name}-${index}`} style={styles.stage}>
            <View style={[styles.status, { backgroundColor: meta.color }]}>
              <Text style={styles.statusSymbol}>{meta.symbol}</Text>
            </View>
            <View style={styles.stageBody}>
              <View style={styles.stageHeading}>
                <View style={styles.stageCopy}>
                  <Text style={styles.stageName}>{liveStageLabel(event.name, event.label, language)}</Text>
                  <Text style={[styles.stageStatus, { color: meta.color }]}>{meta.label[language === 'mk' ? 0 : 1]} · {duration(event, language)}</Text>
                </View>
                {hasDetails && <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isExpanded ? text('Сокриј детали', 'Hide details') : text('Прикажи детали', 'Show details')}
                  onPress={() => setExpanded(current => ({ ...current, [index]: !isExpanded }))}
                  style={styles.expand}
                >
                  <Icon name={isExpanded ? 'chevron-up' : 'chevron-down'} size={18} />
                </Pressable>}
              </View>
              <Text style={styles.stageSummary}>{event.summary}</Text>
              {event.details.selected_crop === true && <Text style={styles.stageSummary}>
                {text('Испратени се целата фотографија и исечокот од избраната област.', 'The full photo and the selected-area crop were sent.')}
              </Text>}
              {isExpanded && hasDetails && <Text selectable style={styles.code}>{detailsText(event)}</Text>}
            </View>
          </View>;
        })}
      </View>}

      {report && <Pressable
        accessibilityRole="button"
        onPress={() => void Share.share({ title: 'Vredi diagnostic trace', message: report })}
        style={({ pressed }) => [styles.share, pressed && styles.pressed]}
      >
        <Icon name="share-outline" size={21} color={colors.canvas} />
        <Text style={styles.shareText}>{text('Сподели дијагностички извештај', 'Share diagnostic report')}</Text>
      </Pressable>}
      <Text style={styles.footer}>{text('Трагата се чува само во меморијата на локалниот сервер и автоматски истекува.', 'The trace is kept only in local server memory and expires automatically.')}</Text>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { minHeight: 72, paddingHorizontal: 18, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  headerCopy: { flex: 1 },
  eyebrow: { color: colors.teal, fontSize: 10, lineHeight: 14, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 25, lineHeight: 30, fontWeight: '900', letterSpacing: -0.6 },
  minimize: { minHeight: 48, borderRadius: 18, paddingHorizontal: 14, backgroundColor: colors.surfaceStrong, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  minimizeText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  content: { padding: 18, paddingBottom: 40, gap: 14 },
  summary: { borderRadius: 24, padding: 18, backgroundColor: colors.ink },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.lime },
  waitingDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.sage },
  failedDot: { backgroundColor: colors.coral },
  summaryStatus: { color: '#C8D8D2', fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.8 },
  summaryText: { color: colors.canvas, fontSize: 20, lineHeight: 26, fontWeight: '900', marginTop: 9 },
  traceId: { color: '#AFC1BA', fontSize: 10, lineHeight: 15, marginTop: 8 },
  waitingHelp: { color: '#AFC1BA', fontSize: 12, lineHeight: 18, marginTop: 10 },
  privacy: { borderRadius: 20, padding: 15, backgroundColor: colors.mint, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  privacyText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 18 },
  answerReady: { minHeight: 68, borderRadius: 22, paddingHorizontal: 17, paddingVertical: 13, backgroundColor: colors.teal, flexDirection: 'row', alignItems: 'center', gap: 12 },
  answerReadyCopy: { flex: 1 },
  answerReadyTitle: { color: colors.canvas, fontSize: 15, lineHeight: 20, fontWeight: '900' },
  answerReadyText: { color: '#C8D8D2', fontSize: 11, lineHeight: 16, marginTop: 2 },
  timeline: { gap: 10 },
  stage: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  status: { width: 34, height: 34, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  statusSymbol: { color: 'white', fontSize: 19, lineHeight: 22, fontWeight: '900' },
  stageBody: { flex: 1, minWidth: 0, borderRadius: 22, padding: 15, backgroundColor: colors.surface },
  stageHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stageCopy: { flex: 1, minWidth: 0 },
  stageName: { color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: '900' },
  stageStatus: { fontSize: 10, lineHeight: 15, fontWeight: '900', marginTop: 2, textTransform: 'uppercase' },
  stageSummary: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 7 },
  expand: { width: 34, height: 34, borderRadius: 13, backgroundColor: colors.surfaceStrong, alignItems: 'center', justifyContent: 'center' },
  code: { color: colors.ink, fontSize: 10, lineHeight: 15, fontFamily: 'Courier', backgroundColor: colors.canvas, borderRadius: 14, padding: 12, marginTop: 11 },
  share: { minHeight: 56, borderRadius: 21, paddingHorizontal: 18, backgroundColor: colors.ink, flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center' },
  shareText: { color: colors.canvas, fontSize: 15, fontWeight: '900' },
  pressed: { opacity: 0.65 },
  footer: { color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
});
