import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OPEN_PROMPT, normalizeOpenPrompt, openPromptSlots, validateOpenPrompt } from './openPrompt';

test('normalize: bad values fall back to defaults', () => {
  assert.deepEqual(normalizeOpenPrompt(null), DEFAULT_OPEN_PROMPT);
  assert.deepEqual(normalizeOpenPrompt({ enabled: true, start: '9:00', end: '25:00', interval: 5 }), { ...DEFAULT_OPEN_PROMPT, enabled: true });
  assert.deepEqual(normalizeOpenPrompt({ enabled: true, start: '09:30', end: '18:00', interval: 90 }), { enabled: true, start: '09:30', end: '18:00', interval: 90 });
});

test('validate: end after start, interval >= 15', () => {
  assert.equal(validateOpenPrompt({ enabled: true, start: '08:00', end: '21:00', interval: 60 }), '');
  assert.notEqual(validateOpenPrompt({ enabled: true, start: '21:00', end: '08:00', interval: 60 }), '');
  assert.notEqual(validateOpenPrompt({ enabled: true, start: '08:00', end: '08:00', interval: 60 }), '');
  assert.notEqual(validateOpenPrompt({ enabled: true, start: '08:00', end: '09:00', interval: 10 }), '');
});

test('slots: start, start+interval, ... up to and including end', () => {
  assert.deepEqual(openPromptSlots({ enabled: true, start: '09:00', end: '12:00', interval: 60 }), ['09:00', '10:00', '11:00', '12:00']);
  assert.deepEqual(openPromptSlots({ enabled: true, start: '09:00', end: '11:00', interval: 90 }), ['09:00', '10:30']);
  assert.deepEqual(openPromptSlots({ enabled: true, start: '12:00', end: '09:00', interval: 60 }), []);
});
