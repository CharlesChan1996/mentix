// packages/mcp-server/src/hermes-history.ts
//
// Reads the current Hermes Agent conversation, so a mention can carry real
// context instead of only the note the agent writes.
//
// Hermes keeps every session in one SQLite file, $HERMES_HOME/state.db
// (default ~/.hermes/state.db). This module opens it read-only and never
// writes to it. When the agent knows its own session id (Hermes puts it in
// the system prompt with `hermes chat --pass-session-id`), that session is
// read. Otherwise "current" means the session with the most recent message.
// Either way, the sender sees exactly what was picked in the preview.
//
// Uses Node's built-in node:sqlite (Node 22.13 or later), so there is no
// native dependency to install.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SessionMessage } from '@mentix/common';

interface StatementLike {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): unknown;
}

interface DatabaseLike {
  prepare(sql: string): StatementLike;
  close(): void;
}

type DatabaseConstructor = new (path: string, options?: { readOnly?: boolean }) => DatabaseLike;

export interface HarnessHistory {
  /** Hermes's own id for the session the messages came from. */
  harness_session_id: string;
  /** How the session was picked. */
  matched_by: 'session_id' | 'most_recent';
  messages: SessionMessage[];
}

/** Only the most recent messages are read. The daemon slices further. */
const MAX_MESSAGES = 200;
/** Hermes stores structured content behind this prefix. */
const JSON_SENTINEL = '\u0000json:';

export function hermesStatePath(): string {
  const home = process.env.HERMES_HOME?.trim();
  return join(home ? home : join(homedir(), '.hermes'), 'state.db');
}

async function loadDatabase(): Promise<DatabaseConstructor> {
  // A variable specifier keeps TypeScript from resolving the module, so
  // this still builds and runs on Node 20, where node:sqlite does not exist.
  const specifier = 'node:sqlite';
  try {
    const mod = (await import(specifier)) as { DatabaseSync: DatabaseConstructor };
    return mod.DatabaseSync;
  } catch {
    throw new Error(
      `Reading Hermes history needs Node.js 22.13 or later. This is Node ${process.versions.node}.`
    );
  }
}

/**
 * Opens read-only when SQLite allows it. A WAL database can refuse a
 * read-only open while Hermes is not running; it is then opened normally.
 * Either way this module only runs SELECT statements.
 */
function openForReading(DatabaseSync: DatabaseConstructor, dbPath: string): DatabaseLike {
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      db.prepare('SELECT 1 FROM sessions LIMIT 1').get();
      return db;
    } catch {
      db.close();
    }
  } catch {
    // Fall through to a normal open.
  }
  try {
    return new DatabaseSync(dbPath);
  } catch (err) {
    throw new Error(`Could not open ${dbPath}: ${(err as Error).message}`);
  }
}

function columnsOf(db: DatabaseLike, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(rows.map((row) => row.name));
}

/** Turns a stored content value into plain text. Images become a marker. */
export function decodeHermesContent(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  if (!raw.startsWith(JSON_SENTINEL)) return raw;
  try {
    const value: unknown = JSON.parse(raw.slice(JSON_SENTINEL.length));
    if (typeof value === 'string') return value;
    if (!Array.isArray(value)) return '';
    return value
      .map((part: { type?: string; text?: string }) => {
        if (part?.type === 'text' && typeof part.text === 'string') return part.text;
        if (part?.type === 'image_url' || part?.type === 'image') return '[image]';
        return '';
      })
      .filter((text) => text.length > 0)
      .join('\n');
  } catch {
    return '';
  }
}

/**
 * Reads a Hermes session: the one with `sessionId` when it exists, otherwise
 * the most recently active one. Only user and assistant messages with text
 * are returned; tool calls and tool output are left out.
 */
export async function readHermesHistory(
  dbPath = hermesStatePath(),
  sessionId?: string
): Promise<HarnessHistory> {
  if (!existsSync(dbPath)) {
    throw new Error(
      `No Hermes session database at ${dbPath}. Set HERMES_HOME if it lives elsewhere.`
    );
  }

  const DatabaseSync = await loadDatabase();
  const db = openForReading(DatabaseSync, dbPath);

  try {
    const messageColumns = columnsOf(db, 'messages');
    const sessionColumns = columnsOf(db, 'sessions');
    // Rows rewound or archived by compaction have active = 0. Hermes itself
    // no longer replays them, so they are left out here too.
    const active = messageColumns.has('active') ? 'AND m.active = 1' : '';
    // Archived and hidden sessions (for example `--source tool` runs) are
    // never picked as the most recent conversation.
    const notArchived = [
      sessionColumns.has('archived') ? 'AND COALESCE(s.archived, 0) = 0' : '',
      sessionColumns.has('hidden') ? 'AND COALESCE(s.hidden, 0) = 0' : '',
    ].join(' ');

    let picked: { id: string } | undefined;
    let matchedBy: HarnessHistory['matched_by'] = 'most_recent';
    const wanted = sessionId?.trim();
    if (wanted) {
      picked = db
        .prepare(
          `SELECT m.session_id AS id FROM messages m
           WHERE m.session_id = ? AND m.role IN ('user', 'assistant') ${active} LIMIT 1`
        )
        .get(wanted) as { id: string } | undefined;
      if (picked) matchedBy = 'session_id';
    }

    const latest =
      picked ??
      (db
        .prepare(
          `SELECT m.session_id AS id FROM messages m JOIN sessions s ON s.id = m.session_id
         WHERE m.role IN ('user', 'assistant') ${active} ${notArchived}
         ORDER BY m.timestamp DESC, m.id DESC LIMIT 1`
        )
        .get() as { id: string } | undefined);
    if (!latest) {
      throw new Error('The Hermes session database has no conversation yet.');
    }

    const rows = db
      .prepare(
        `SELECT m.id AS id, m.role AS role, m.content AS content, m.timestamp AS timestamp
         FROM messages m
         WHERE m.session_id = ? AND m.role IN ('user', 'assistant') ${active}
         ORDER BY m.id DESC LIMIT ${MAX_MESSAGES}`
      )
      .all(latest.id) as Array<{ id: number; role: string; content: unknown; timestamp: number }>;

    const messages: SessionMessage[] = rows
      .reverse()
      .map((row) => ({
        id: `hermes-${row.id}`,
        role: row.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: decodeHermesContent(row.content).trim(),
        // Hermes stores Unix seconds as a float.
        timestamp: Math.round(Number(row.timestamp) * 1000),
      }))
      .filter((message) => message.content.length > 0);

    return { harness_session_id: latest.id, matched_by: matchedBy, messages };
  } finally {
    db.close();
  }
}
