import assert from 'node:assert/strict';
import test from 'node:test';

import { liveStageLabel } from '../src/loading-copy.ts';

test('live progress follows the selected language', () => {
  assert.equal(liveStageLabel('identify', 'fallback', 'en'), 'Recognizing the item');
  assert.equal(liveStageLabel('identify', 'fallback', 'mk'), 'Го препознаваме предметот');
  assert.equal(liveStageLabel('future_stage', 'Server label', 'en'), 'Server label');
});
