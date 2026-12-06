import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingImpact, resultImpactMetrics, strikingMetrics, summarizeImpact } from '../src/impact-summary.ts';

function entry(id, status, outcome = 'sell', value = 10) {
  return { id, status, result: { impact: {
    outcome, status: 'estimated', sources: [],
    metrics: [
      { id: 'carbon', unit: 'kg CO2e', status: 'estimated', value },
      { id: 'labour', unit: 'hours', status: 'not_estimated', value: null },
      { id: 'items', unit: 'item', status: 'conditional_count', value: 1 },
    ],
  } } };
}

test('totals count completed circular actions once and exclude pending and old reports', () => {
  const sold = entry('a', 'sold');
  const old = { id: 'old', status: 'given', result: {} };
  const result = summarizeImpact([sold, sold, entry('b', 'pending'), entry('c', 'recycled'), old]);
  assert.equal(result.completed, 3);
  assert.equal(result.assessed, 2);
  assert.deepEqual(result.counts, { sold: 1, given: 1, recycled: 1 });
  assert.equal(result.metrics.length, 1);
  assert.equal(result.metrics[0].value, 20);
});

test('changing status or removing a record changes totals without altering saved estimates', () => {
  const sold = entry('a', 'sold');
  const given = entry('b', 'given', 'give', 5);
  assert.equal(summarizeImpact([sold, given]).metrics[0].value, 15);
  assert.equal(summarizeImpact([{ ...sold, status: 'recycled' }, given]).metrics[0].value, 15);
  assert.equal(summarizeImpact([given]).metrics[0].value, 5);
  assert.equal(sold.result.impact.metrics[0].value, 10);
});

test('missing or non-finite estimates never become zero and different units stay separate', () => {
  const a = entry('a', 'sold');
  const b = entry('b', 'sold', 'sell', 2);
  b.result.impact.metrics[0].unit = 'tonnes CO2e';
  assert.equal(summarizeImpact([a, b]).metrics.length, 2);
  assert.equal(summarizeImpact([entry('c', 'sold', 'sell', NaN)]).metrics.length, 0);
  assert.equal(matchingImpact(a.result.impact, 'recycle'), a.result.impact);
  assert.equal(matchingImpact(null, 'sell'), undefined);
});

test('only striking per-item metrics are selected for the result card', () => {
  const report = entry('a', 'sold').result.impact;
  report.metrics = [
    { id: 'carbon', unit: 'kg CO2e', status: 'estimated', value: 63.4 },
    { id: 'metal', unit: 'kg', status: 'estimated', value: 0.041 },
    { id: 'plastic', unit: 'kg', status: 'estimated', value: 0.008 },
    { id: 'water', unit: 'litres', status: 'estimated', value: 141 },
  ];

  assert.deepEqual(strikingMetrics(report).map(metric => metric.id), ['carbon', 'water']);
});

test('recycling can have qualitative material data without numerical savings', () => {
  const recycled = entry('a', 'recycled', 'recycle');
  recycled.result.impact.status = 'qualitative';
  recycled.result.impact.metrics = [];
  const summary = summarizeImpact([recycled]);
  assert.equal(summary.completed, 1);
  assert.equal(summary.assessed, 0);
  assert.deepEqual(summary.metrics, []);
});

test('a qualitative impact headline remains visible on the result card', () => {
  const report = entry('a', 'sold').result.impact;
  report.status = 'qualitative';
  report.headline = { metric_id: 'items', value: 1, unit: 'item', label_mk: 'Предмет со нов живот', label_en: 'Item with another life' };
  report.metrics = [{ id: 'items', unit: 'item', status: 'conditional_count', value: 1,
    label_mk: 'Предмет со можност за нов живот', label_en: 'Item with a chance for another life' }];

  assert.deepEqual(resultImpactMetrics(report).map(metric => metric.id), ['items']);
});
