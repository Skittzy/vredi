import assert from 'node:assert/strict';
import test from 'node:test';

import { continuationFillTarget, questionPauseTarget } from '../src/loading-progress.ts';

test('question progress varies inside the intended pause band', () => {
  assert.equal(questionPauseTarget(0), 0.34);
  assert.equal(questionPauseTarget(1), 0.46);
  assert.equal(questionPauseTarget(-1), 0.34);
  assert.equal(questionPauseTarget(2), 0.46);
  assert.notEqual(questionPauseTarget(0.2), questionPauseTarget(0.8));
});

test('continuation advances toward completion without ever moving backwards', () => {
  assert.equal(continuationFillTarget(0.4, 0), 0.88);
  assert.equal(continuationFillTarget(0.95, 1), 0.95);
  assert.ok(continuationFillTarget(0.5, 0.5) < 1);
});
