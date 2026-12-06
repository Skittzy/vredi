import assert from 'node:assert/strict';
import test from 'node:test';

import { resultActions } from '../src/result-actions.ts';

test('a disposable item recommended for recycling is recycle-only', () => {
  assert.deepEqual(resultActions('recycle', false), ['recycle']);
});

test('a reusable but non-sellable item can still be given or recycled', () => {
  assert.deepEqual(resultActions('give', false), ['give', 'recycle']);
});

test('a resale item retains every route', () => {
  assert.deepEqual(resultActions('sell', true), ['sell', 'give', 'recycle']);
});
