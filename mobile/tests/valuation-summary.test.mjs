import assert from 'node:assert/strict';
import test from 'node:test';
import { validValuation, valuationLabel } from '../src/valuation-summary.ts';

const base = { basis: 'ai_only', confidence: 'low', suggested_den: 3000, disagreement: false, references: [] };

test('old history entries remain valid', () => {
  assert.equal(validValuation(undefined), true);
  assert.equal(validValuation(null), true);
});

test('rough labels remain explicit in both languages', () => {
  assert.equal(validValuation(base), true);
  assert.match(valuationLabel(base, 'mk'), /Груба AI/);
  assert.match(valuationLabel(base, 'en'), /without market support/);
  assert.match(valuationLabel({ ...base, basis: 'web_estimate' }, 'en'), /Rough AI/);
});

test('invalid provenance and unsafe source links are rejected', () => {
  assert.equal(validValuation({ ...base, basis: 'verified' }), false);
  assert.equal(validValuation({ ...base, suggested_den: NaN }), false);
  assert.equal(validValuation({ ...base, references: [{ url: 'javascript:alert(1)' }] }), false);
  assert.equal(validValuation({ ...base, references: [{ url: 'https://example.com/item', product: 'Phone',
    country: 'MK', sale_type: 'asking', used_for_estimate: true }] }), true);
});
