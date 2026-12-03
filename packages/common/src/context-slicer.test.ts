import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScopedContextSlice, defaultSharePolicy } from './context-slicer.js';
import type { SessionMessage } from './types.js';

function makeHistory(n: number): SessionMessage[] {
  const history: SessionMessage[] = [
    { id: 'sys-0', role: 'system', content: 'system prompt', timestamp: 0 },
  ];
  for (let i = 0; i < n; i++) {
    history.push({ id: `u-${i}`, role: 'user', content: `user turn ${i}`, timestamp: i * 2 + 1 });
    history.push({
      id: `a-${i}`,
      role: 'assistant',
      content: `assistant turn ${i}`,
      timestamp: i * 2 + 2,
    });
  }
  return history;
}

test('scoped mode excludes system prompt by default', () => {
  const history = makeHistory(5);
  const sliced = buildScopedContextSlice(history, defaultSharePolicy());
  assert.ok(!sliced.some((m) => m.role === 'system' && m.content === 'system prompt'));
});

test('scoped mode keeps only the last N turns', () => {
  const history = makeHistory(5);
  const sliced = buildScopedContextSlice(history, defaultSharePolicy());
  // notice message + 3 turns * 2 messages (user+assistant) = 7
  assert.equal(sliced.length, 7);
  assert.equal(sliced[0].id, 'slice-notice');
});

test('full mode returns the entire history unchanged', () => {
  const history = makeHistory(5);
  const sliced = buildScopedContextSlice(history, { mode: 'full' });
  assert.deepEqual(sliced, history);
});

test('include_system_prompt keeps the system message when explicitly requested', () => {
  const history = makeHistory(2);
  const sliced = buildScopedContextSlice(history, {
    mode: 'scoped',
    slice_range: { last_n_turns: 2, include_system_prompt: true },
  });
  assert.ok(sliced.some((m) => m.role === 'system' && m.content === 'system prompt'));
});
