import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeContext } from './sanitizer.js';

test('redacts OpenAI-style API keys', () => {
  const input = 'my key is sk-abcdefghijklmnopqrstuvwxyz123456';
  const { cleaned, redactions } = sanitizeContext(input);
  assert.ok(!cleaned.includes('sk-abcdefghijklmnopqrstuvwxyz123456'));
  assert.equal(redactions, 1);
});

test('redacts GitHub personal access tokens', () => {
  const input = 'token ghp_1234567890123456789012345678901234ab';
  const { cleaned } = sanitizeContext(input);
  assert.ok(!cleaned.includes('ghp_1234567890123456789012345678901234ab'));
});

test('redacts macOS home paths', () => {
  const input = 'file at /Users/chen/project/secret.env';
  const { cleaned } = sanitizeContext(input);
  assert.ok(cleaned.includes('~'));
  assert.ok(!cleaned.includes('/Users/chen'));
});

test('redacts Windows home paths', () => {
  const input = 'file at C:\\Users\\chen\\project\\secret.env';
  const { cleaned } = sanitizeContext(input);
  assert.ok(cleaned.includes('~'));
  assert.ok(!cleaned.includes('C:\\Users\\chen'));
});

test('leaves clean text untouched', () => {
  const input = 'this is a normal message with no secrets';
  const { cleaned, redactions } = sanitizeContext(input);
  assert.equal(cleaned, input);
  assert.equal(redactions, 0);
});
