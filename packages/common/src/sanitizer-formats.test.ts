import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeContext } from './sanitizer.js';

const KEYS = [
  'sk-proj-abcdefghijklmnopqrstuvwxyz123456',
  'sk-ant-api03-abcdefghijklmnopqrstuvwxyz_0123',
  'sk-abcdefghijklmnopqrstuvwxyz0123456789ABCD',
  'github_pat_11ABCDEFG0123456789_abcdefghijklmnop',
];

for (const key of KEYS) {
  test(`redacts ${key.slice(0, 12)}...`, () => {
    const { cleaned, redactions } = sanitizeContext(`my key is ${key} ok`);
    assert.equal(cleaned, 'my key is [REDACTED_SECRET] ok');
    assert.equal(redactions, 1);
  });
}

test('leaves ordinary words that contain sk- alone', () => {
  for (const text of ['use sk-learn for this', 'a task-management-system-for-everyone']) {
    assert.equal(sanitizeContext(text).cleaned, text);
  }
});
