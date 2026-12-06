import assert from 'node:assert/strict';
import test from 'node:test';

import { localizedQuestion } from '../src/question-copy.ts';

function question(text, changes = {}) {
  return {
    question: text,
    answer_kind: 'detail',
    input_kind: 'text',
    photo_target: null,
    ...changes,
  };
}

test('English mode replaces Macedonian recognition questions', () => {
  assert.equal(
    localizedQuestion(question('Дали телефонот работи исправно?'), 'en'),
    'Does the item work properly?',
  );
  assert.equal(
    localizedQuestion(question('Не се гледа дали е оштетен.'), 'en'),
    'Is there any visible damage?',
  );
});

test('the selected language and already-correct English copy are preserved', () => {
  const macedonian = 'Дали телефонот работи исправно?';
  assert.equal(localizedQuestion(question(macedonian), 'mk'), macedonian);
  assert.equal(localizedQuestion(question('Does the phone work?'), 'en'), 'Does the phone work?');
});
