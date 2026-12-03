import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAccess } from './access.js';

test('reads the two access levels', () => {
  assert.equal(parseAccess('copy'), 'copy');
  assert.equal(parseAccess(' EDIT '), 'edit');
});

test('rejects anything else', () => {
  for (const value of ['', 'write', 'y', undefined, null, 1]) {
    assert.equal(parseAccess(value), undefined);
  }
});
