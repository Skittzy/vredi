import type { HistoryEntry, HistoryStatus } from './history-store';
import type { ImpactMetric, ImpactReport } from './pipeline';

export function actionForStatus(status?: HistoryStatus) {
  return status === 'sold' ? 'sell' : status === 'given' ? 'give' : status === 'recycled' ? 'recycle' : undefined;
}

export function matchingImpact(report: ImpactReport | null | undefined, action: string | undefined) {
  return report && report.status !== 'unavailable'
    && ['sell', 'give', 'recycle'].includes(action || '') ? report : undefined;
}

export function quantifiedMetrics(report: Pick<ImpactReport, 'metrics'>): ImpactMetric[] {
  // Missing values are not zero; conditional item counts are displayed separately.
  return report.metrics.filter(metric => metric.status === 'estimated'
    && metric.value !== null && Number.isFinite(metric.value) && metric.value >= 0);
}

export function strikingMetrics(report: Pick<ImpactReport, 'metrics'>): ImpactMetric[] {
  const significant = quantifiedMetrics(report).filter(metric => {
    const value = metric.value!;
    if (metric.unit === 'kg CO2e') return value >= 1;
    if (metric.unit === 'litres') return value >= 10;
    if (metric.unit === 'm2') return value >= 1;
    if (metric.unit.includes('raw material')) return value >= 5;
    if (metric.unit === 'kg') return value >= 0.5;
    return value >= 1;
  });
  const priority = (metric: ImpactMetric) => {
    if (metric.unit === 'kg CO2e') return 0;
    if (metric.unit === 'litres') return 1;
    if (metric.unit.includes('raw material')) return 2;
    if (metric.unit === 'm2') return 3;
    return 4;
  };
  return significant.sort((left, right) => priority(left) - priority(right)).slice(0, 2);
}

export function resultImpactMetrics(report: Pick<ImpactReport, 'metrics' | 'headline'>): ImpactMetric[] {
  const quantified = quantifiedMetrics(report);
  const carbon = quantified.find(metric => metric.unit === 'kg CO2e');
  const selected = [carbon, ...strikingMetrics(report)]
    .filter((metric): metric is ImpactMetric => !!metric)
    .filter((metric, index, all) => all.findIndex(candidate => candidate.id === metric.id
      && candidate.unit === metric.unit) === index)
    .slice(0, 2);
  if (selected.length) return selected;
  if (!report.headline || !Number.isFinite(report.headline.value)) return [];
  const headlineMetric = report.metrics.find(metric => metric.id === report.headline?.metric_id);
  if (headlineMetric?.value !== null && headlineMetric?.value !== undefined) return [headlineMetric];
  return [{
    id: report.headline.metric_id,
    status: 'conditional_count',
    value: report.headline.value,
    unit: report.headline.unit,
    label_mk: report.headline.label_mk,
    label_en: report.headline.label_en,
    explanation_mk: report.headline.label_mk,
    explanation_en: report.headline.label_en,
    source_ids: [],
    conditional_on_action: true,
  }];
}

export function summarizeImpact(entries: HistoryEntry[]) {
  const totals = new Map<string, ImpactMetric>();
  const sources = new Map<string, ImpactReport['sources'][number]>();
  let completed = 0;
  let assessed = 0;
  const counts = { sold: 0, given: 0, recycled: 0 };
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const action = actionForStatus(entry.status);
    if (!action) continue;
    completed += 1;
    counts[entry.status as keyof typeof counts] += 1;
    // One source-backed circular-action scenario follows the action the user
    // actually marks as completed: sell, give, or recycle.
    const report = matchingImpact(entry.result.impact, action);
    if (!report) continue;
    const metrics = quantifiedMetrics(report);
    if (metrics.length) assessed += 1;
    for (const metric of metrics) {
      const key = `${metric.id}:${metric.unit}`;
      const current = totals.get(key);
      totals.set(key, { ...metric, value: (current?.value ?? 0) + metric.value! });
    }
    for (const source of report.sources) sources.set(source.url, source);
  }
  return { completed, assessed, counts, metrics: [...totals.values()], sources: [...sources.values()] };
}
