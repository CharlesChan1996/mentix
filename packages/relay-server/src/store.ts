// packages/relay-server/src/store.ts
//
// MVP-only in-memory store. Everything here is lost on restart. Before any
// real multi-user deployment, replace with a persisted store (SQLite or
// Postgres) — this file is intentionally the single place that would need
// to change; nothing else in the relay should reach around it.
import type { AccessLevel, MentionSendPayload, SessionMessage } from '@mentix/common';

export interface ConnectedClient {
  user_id: string;
  username: string;
  public_key: string;
  socket: { send: (data: string) => void };
}

export interface StoredSession {
  session_id: string;
  owner_username: string;
  slice: SessionMessage[];
  /** The sender's note, when it is shown apart from a conversation slice. */
  note?: string;
  /** What the receiver may do. See docs/architecture.md, "Access". */
  access: AccessLevel;
  invite_token: string;
  invite_token_expires_at: number;
  viewed_by: Set<string>;
  /**
   * The receiver's live socket, while they are actively attached (see
   * SESSION_ATTACH handling). Used to push the owner's follow-up replies to
   * them without requiring them to re-attach. MVP assumes one live viewer
   * per session at a time — fine for a single invited collaborator; would
   * need a Set if multiple people attach to the same session concurrently.
   */
  viewer_socket?: { send: (data: string) => void };
}

const connectedClients = new Map<string, ConnectedClient>(); // keyed by username
const sessionsByInviteToken = new Map<string, StoredSession>();
// Same StoredSession objects, indexed by session_id too, so the
// authenticated owner (who only knows session_id, not the invite_token) can
// find their own session to send a reply into it.
const sessionsBySessionId = new Map<string, StoredSession>();

export function registerClient(client: ConnectedClient): void {
  connectedClients.set(client.username, client);
}

export function unregisterClient(username: string): void {
  connectedClients.delete(username);
}

export function getClient(username: string): ConnectedClient | undefined {
  return connectedClients.get(username);
}

export function isOnline(username: string): boolean {
  return connectedClients.has(username);
}

/** 30 minutes, per docs/architecture.md ("one-time, short-lived"). */
const INVITE_TTL_MS = 30 * 60 * 1000;

export function createSessionInvite(
  ownerUsername: string,
  payload: MentionSendPayload,
  slice: SessionMessage[],
  note?: string
): StoredSession {
  const invite_token = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const stored: StoredSession = {
    session_id: payload.session_id,
    owner_username: ownerUsername,
    slice,
    note,
    access: payload.access === 'edit' ? 'edit' : 'copy',
    invite_token,
    invite_token_expires_at: Date.now() + INVITE_TTL_MS,
    viewed_by: new Set(),
  };
  sessionsByInviteToken.set(invite_token, stored);
  sessionsBySessionId.set(payload.session_id, stored);
  return stored;
}

export function getSessionByInviteToken(token: string): StoredSession | undefined {
  const session = sessionsByInviteToken.get(token);
  if (!session) return undefined;
  if (Date.now() > session.invite_token_expires_at) {
    sessionsByInviteToken.delete(token);
    sessionsBySessionId.delete(session.session_id);
    return undefined;
  }
  return session;
}

/** Looked up by the authenticated owner, who only has the session_id. */
export function getSessionBySessionId(sessionId: string): StoredSession | undefined {
  return sessionsBySessionId.get(sessionId);
}

export function markViewed(token: string, viewerUsername: string): void {
  const session = sessionsByInviteToken.get(token);
  session?.viewed_by.add(viewerUsername);
}

export function setViewerSocket(token: string, socket: { send: (data: string) => void }): void {
  const session = sessionsByInviteToken.get(token);
  if (session) {
    session.viewer_socket = socket;
  }
}

export function clearViewerSocket(
  session: StoredSession,
  socket: { send: (data: string) => void }
): void {
  if (session.viewer_socket === socket) {
    session.viewer_socket = undefined;
  }
}

export function appendMessage(session: StoredSession, message: SessionMessage): void {
  session.slice.push(message);
}
