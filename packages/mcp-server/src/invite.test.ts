import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInviteToken, relayHttpBase } from './invite.js';

test('reads the token from a link or a bare token', () => {
  assert.equal(parseInviteToken('mentix://attach?token=inv_123_abc'), 'inv_123_abc');
  assert.equal(parseInviteToken('inv_123_abc'), 'inv_123_abc');
  assert.throws(() => parseInviteToken('mentix://attach?x=1'), /token/);
});

test('derives the relay HTTP base from its WebSocket URL', () => {
  assert.equal(relayHttpBase('ws://127.0.0.1:8766/ws'), 'http://127.0.0.1:8766');
  assert.equal(relayHttpBase('wss://relay.example.com/ws'), 'https://relay.example.com');
  assert.equal(relayHttpBase('wss://example.com/mentix/ws'), 'https://example.com/mentix');
});
