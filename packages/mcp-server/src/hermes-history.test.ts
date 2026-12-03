import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeHermesContent, readHermesHistory } from './hermes-history.js';

test('decodes plain and structured content', () => {
  assert.equal(decodeHermesContent('hello'), 'hello');
  const structured =
    '\u0000json:' +
    JSON.stringify([
      { type: 'text', text: 'look at this' },
      { type: 'image_url', image_url: { url: 'data:...' } },
    ]);
  assert.equal(decodeHermesContent(structured), 'look at this\n[image]');
  assert.equal(decodeHermesContent(null), '');
  assert.equal(decodeHermesContent('\u0000json:{broken'), '');
});

// node:sqlite ships with Node 22.13 and later. Skip on older versions.
const specifier = 'node:sqlite';
const sqlite = await import(specifier).catch(() => undefined);

test('reads the most recent session, active rows only', { skip: !sqlite }, async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'mentix-hermes-')), 'state.db');
  const db = new sqlite.DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, source TEXT, started_at REAL, archived INTEGER);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
      content TEXT, timestamp REAL, active INTEGER DEFAULT 1);
    INSERT INTO sessions VALUES ('old', 'cli', 1, 0), ('new', 'cli', 2, 0), ('hidden', 'cli', 3, 1);
    INSERT INTO messages (session_id, role, content, timestamp, active) VALUES
      ('old', 'user', 'old question', 10, 1),
      ('new', 'user', 'compacted away', 20, 0),
      ('new', 'user', 'plan the rollout', 21, 1),
      ('new', 'assistant', '', 22, 1),
      ('new', 'tool', 'tool output', 23, 1),
      ('new', 'assistant', 'here is the plan', 24, 1),
      ('hidden', 'user', 'archived session', 99, 1);
  `);
  db.close();

  const history = await readHermesHistory(dbPath);
  assert.equal(history.harness_session_id, 'new');
  assert.equal(history.matched_by, 'most_recent');
  assert.deepEqual(
    history.messages.map((m) => [m.role, m.content]),
    [
      ['user', 'plan the rollout'],
      ['assistant', 'here is the plan'],
    ]
  );
  assert.equal(history.messages[0].timestamp, 21000);
});

test('reads the session with the given id', { skip: !sqlite }, async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'mentix-hermes-')), 'state.db');
  const db = new sqlite.DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, archived INTEGER);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT,
      content TEXT, timestamp REAL, active INTEGER DEFAULT 1);
    INSERT INTO sessions VALUES ('mine', 0), ('other', 0);
    INSERT INTO messages (session_id, role, content, timestamp) VALUES
      ('mine', 'user', 'my conversation', 10),
      ('other', 'user', 'a newer, unrelated one', 20);
  `);
  db.close();

  const mine = await readHermesHistory(dbPath, 'mine');
  assert.equal(mine.harness_session_id, 'mine');
  assert.equal(mine.matched_by, 'session_id');
  assert.equal(mine.messages[0].content, 'my conversation');

  const unknown = await readHermesHistory(dbPath, 'does-not-exist');
  assert.equal(unknown.harness_session_id, 'other');
  assert.equal(unknown.matched_by, 'most_recent');
});

test('explains a missing database', async () => {
  await assert.rejects(readHermesHistory('/nonexistent/state.db'), /No Hermes session database/);
});
