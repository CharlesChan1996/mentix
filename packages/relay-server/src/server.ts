// packages/relay-server/src/server.ts
//
// The central relay. Per docs/architecture.md: this process intentionally
// CAN read plaintext (no E2EE) so it can run its own sanitizer pass as a
// second, independent check on top of whatever the sender's daemon already
// did — never trust a single layer for secret redaction.
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import {
  sanitizeContext,
  verifyPayload,
  type WSMessage,
  type ClientAuthPayload,
  type ClientAuthAckPayload,
  type MentionSendPayload,
  type MentionPushPayload,
  type SessionAttachPayload,
  type SessionTraceStreamPayload,
  type SessionReplyPayload,
  type SessionMessage,
  type AccessLevel,
} from '@mentix/common';
import {
  registerClient,
  unregisterClient,
  getClient,
  isOnline,
  createSessionInvite,
  getSessionByInviteToken,
  getSessionBySessionId,
  markViewed,
  setViewerSocket,
  clearViewerSocket,
  appendMessage,
  type StoredSession,
} from './store.js';

export interface RelayOptions {
  /** Port to listen on. Defaults to 8766. */
  port?: number;
  /** Interface to bind. Defaults to 0.0.0.0 so other machines can connect. */
  host?: string;
  /** Fastify request and event logging. Defaults to true. */
  logger?: boolean;
}

export interface RelayHandle {
  port: number;
  host: string;
  close: () => Promise<void>;
}

// Set by startRelay(). The message handlers below only run after that.
let app!: FastifyInstance;

type Socket = { send: (data: string) => void };

// Tracks the authenticated identity for each live socket connection.
const socketIdentity = new WeakMap<object, { username: string; public_key: string }>();
// Tracks which invite_token an (unauthenticated) viewer socket attached with,
// so a reply from that socket can be resolved back to its session, and so
// the viewer_socket reference is cleared from the session on disconnect.
const socketInviteToken = new WeakMap<object, string>();

async function wsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/ws', { websocket: true }, (socket) => {
    socket.on('message', (raw: Buffer) => {
      let msg: WSMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      handleMessage(socket, msg);
    });

    socket.on('close', () => {
      const identity = socketIdentity.get(socket);
      if (identity) {
        unregisterClient(identity.username);
      }
      const token = socketInviteToken.get(socket);
      if (token) {
        const session = getSessionByInviteToken(token);
        if (session) {
          clearViewerSocket(session, socket);
        }
      }
    });
  });
}

function handleMessage(socket: Socket, msg: WSMessage): void {
  switch (msg.type) {
    case 'CLIENT_AUTH':
      handleClientAuth(socket, msg.payload as ClientAuthPayload);
      break;
    case 'MENTION_SEND':
      handleMentionSend(socket, msg);
      break;
    case 'SESSION_ATTACH':
      handleSessionAttach(socket, msg.payload as SessionAttachPayload);
      break;
    case 'SESSION_REPLY':
      handleSessionReply(socket, msg);
      break;
    case 'HEARTBEAT_PING':
      send(socket, 'HEARTBEAT_PONG', {});
      break;
    default:
      break;
  }
}

function handleClientAuth(socket: Socket, payload: ClientAuthPayload): void {
  // NOTE (MVP): the client-asserted user_id/username is trusted as-is; only
  // public_key is later used to verify MENTION_SEND signatures. A real
  // deployment should verify payload.token against GitHub's token
  // introspection before trusting username/user_id at all.
  registerClient({
    user_id: payload.user_id,
    username: payload.username,
    public_key: payload.public_key,
    socket,
  });
  socketIdentity.set(socket, { username: payload.username, public_key: payload.public_key });

  const ack: ClientAuthAckPayload = {
    success: true,
    connection_id: `conn_${Date.now()}`,
    online_contacts: [],
  };
  send(socket, 'CLIENT_AUTH_ACK', ack);
}

function handleMentionSend(socket: Socket, msg: WSMessage): void {
  const identity = socketIdentity.get(socket);
  if (!identity) {
    return; // not authenticated; drop silently
  }

  const payload = msg.payload as MentionSendPayload;

  // Re-verify the signature the daemon already produced — a stale or
  // compromised client cannot spoof MENTION_SEND as someone else.
  if (msg.signature && !verifyPayload(payload, msg.signature, identity.public_key)) {
    app.log.warn(`rejected MENTION_SEND with invalid signature from ${identity.username}`);
    return;
  }

  if (!payload.slice_preview_approved) {
    // Per docs/architecture.md: the relay refuses to forward
    // anything that was not explicitly approved by the sender after a
    // preview, even though the daemon should never send this unapproved.
    app.log.warn(`rejected unapproved MENTION_SEND for session ${payload.session_id}`);
    return;
  }

  // Second-pass sanitization, independent of whatever the client already did.
  const { cleaned: safeMessage } = sanitizeContext(payload.context_prompt ?? '');
  const { slice, note } = buildSlice(payload, safeMessage);

  const stored = createSessionInvite(identity.username, payload, slice, note);

  const pushPayload: MentionPushPayload = {
    mention_id: `mention_${Date.now()}`,
    session_id: payload.session_id,
    sender_username: identity.username,
    sender_display_name: identity.username,
    context_prompt: safeMessage,
    harness_source: payload.harness_source,
    share_mode: payload.share_policy.mode,
    access: stored.access,
    invite_link: `mentix://attach?token=${stored.invite_token}`,
    invite_token_expires_at: stored.invite_token_expires_at,
    created_at: Date.now(),
  };

  const targetClient = getClient(payload.contact_hint);
  if (targetClient && isOnline(payload.contact_hint)) {
    send(targetClient.socket, 'MENTION_PUSH', pushPayload);
  } else {
    // Per docs/architecture.md (PendingRecipient): the recipient need not
    // be a registered user yet. Phase 1 MVP surfaces the invite link back to
    // the sender so they can forward it manually (e.g. by email); Phase 2
    // wires this into a real email/IM channel automatically.
    app.log.info(
      `${payload.contact_hint} is not connected; invite link: ${pushPayload.invite_link}`
    );
  }

  send(socket, 'MENTION_PUSH', pushPayload); // echo back to the sender with the real invite link
}

/** The first thing a receiver sees: who mentioned them, and what they may do. */
function attachHeader(session: StoredSession): string {
  const owner = session.owner_username;
  const intro = session.note
    ? `${owner} mentioned you: ${session.note}`
    : `${owner} mentioned you.`;
  const access =
    session.access === 'edit'
      ? `Access: edit. ${owner} lets you work in their session. Their agent can act on your replies.`
      : `Access: copy. This is your own copy. Your replies reach ${owner} as comments.`;
  return `${intro}\n${access}`;
}

const MAX_SLICE_MESSAGES = 200;
const MAX_SLICE_MESSAGE_CHARS = 20000;
const SLICE_ROLES = new Set<SessionMessage['role']>(['system', 'user', 'assistant', 'tool']);

/**
 * Builds the stored slice from an approved mention. Each message is checked
 * and sanitized again here. Without a slice, the note itself is the share.
 */
function buildSlice(
  payload: MentionSendPayload,
  safeNote: string
): { slice: SessionMessage[]; note?: string } {
  const incoming = Array.isArray(payload.context_slice) ? payload.context_slice : [];
  const slice = incoming
    .filter((m) => m && typeof m.content === 'string' && SLICE_ROLES.has(m.role))
    .slice(-MAX_SLICE_MESSAGES)
    .map((m, i) => ({
      id: typeof m.id === 'string' ? m.id : `turn-${i}`,
      role: m.role,
      content: sanitizeContext(m.content.slice(0, MAX_SLICE_MESSAGE_CHARS)).cleaned,
      timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
    }));

  if (slice.length === 0) {
    return { slice: [{ id: 'turn-0', role: 'user', content: safeNote, timestamp: Date.now() }] };
  }
  return { slice, note: safeNote || undefined };
}

function handleSessionAttach(socket: Socket, payload: SessionAttachPayload): void {
  const session = getSessionByInviteToken(payload.invite_token);
  if (!session) {
    send<SessionTraceStreamPayload>(socket, 'SESSION_TRACE_STREAM', {
      session_id: payload.session_id ?? 'unknown',
      author: 'system',
      role: 'system',
      delta_content: 'This invite link is invalid or has expired.',
    });
    return;
  }

  const identity = socketIdentity.get(socket);
  if (identity) {
    markViewed(payload.invite_token, identity.username);
  }

  // Remember this socket as the live viewer, so the owner's later replies
  // (SESSION_REPLY from the authenticated side) can be pushed here instead
  // of only landing in storage for a future re-attach.
  setViewerSocket(payload.invite_token, socket);
  socketInviteToken.set(socket, payload.invite_token);

  send<SessionTraceStreamPayload>(socket, 'SESSION_TRACE_STREAM', {
    session_id: session.session_id,
    author: session.owner_username,
    role: 'system',
    delta_content: attachHeader(session),
    access: session.access,
  });

  for (const message of session.slice) {
    send<SessionTraceStreamPayload>(socket, 'SESSION_TRACE_STREAM', {
      session_id: session.session_id,
      author: message.author ?? session.owner_username,
      role: message.role,
      delta_content: message.content,
    });
  }
}

function handleSessionReply(socket: Socket, msg: WSMessage): void {
  const payload = msg.payload as SessionReplyPayload;

  if (payload.invite_token) {
    // The receiver is replying. The invite token is their credential.
    const result = replyAsViewer(
      payload.invite_token,
      payload.author_display_name,
      payload.content
    );
    if (!result.ok) {
      app.log.warn(`rejected SESSION_REPLY: ${result.error}`);
    }
    return;
  }

  // The authenticated owner is replying — require a valid identity, same
  // as MENTION_SEND, so a reply cannot be spoofed as the session owner.
  const identity = socketIdentity.get(socket);
  if (!identity) {
    app.log.warn('rejected SESSION_REPLY: unauthenticated sender with no invite_token');
    return;
  }
  const session = getSessionBySessionId(payload.session_id);
  if (!session || session.owner_username !== identity.username) {
    app.log.warn(
      `rejected SESSION_REPLY: ${identity.username} does not own session ${payload.session_id}`
    );
    return;
  }
  if (typeof payload.content !== 'string' || payload.content.trim().length === 0) {
    return;
  }
  deliverReply(session, identity.username, payload.content, session.viewer_socket);
}

type ReplyResult = { ok: true; session_id: string } | { ok: false; status: number; error: string };

/** A reply from whoever holds the invite link, over WebSocket or HTTP. */
function replyAsViewer(token: string, author: unknown, content: unknown): ReplyResult {
  const session = getSessionByInviteToken(token);
  if (!session) {
    return { ok: false, status: 404, error: 'This invite link is invalid or has expired.' };
  }
  if (typeof content !== 'string' || content.trim().length === 0) {
    return { ok: false, status: 400, error: 'The reply is empty.' };
  }
  const ownerSocket = getClient(session.owner_username)?.socket;
  deliverReply(session, cleanName(author), content, ownerSocket, session.access);
  return { ok: true, session_id: session.session_id };
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().slice(0, 64) : '';
  return name.length > 0 ? sanitizeContext(name).cleaned : 'Guest';
}

const MAX_REPLY_CHARS = 20000;

/** Sanitizes a reply, keeps it in the session, and pushes it to the other side. */
function deliverReply(
  session: StoredSession,
  author: string,
  content: string,
  target: Socket | undefined,
  access?: AccessLevel
): void {
  const { cleaned: safeContent } = sanitizeContext(content.slice(0, MAX_REPLY_CHARS));
  const createdAt = Date.now();

  appendMessage(session, {
    id: `reply-${createdAt}`,
    role: 'user',
    author,
    content: safeContent,
    timestamp: createdAt,
  });

  const pushPayload: SessionReplyPayload = {
    session_id: session.session_id,
    author_display_name: author,
    content: safeContent,
    created_at: createdAt,
    ...(access ? { access } : {}),
  };

  if (target) {
    send(target, 'SESSION_REPLY_PUSH', pushPayload);
  } else {
    app.log.info(
      `reply on session ${session.session_id} stored but the other party is not connected right now`
    );
  }
}

function send<T>(socket: Socket, type: WSMessage['type'], payload: T): void {
  const message: WSMessage<T> = { type, payload, timestamp: Date.now() };
  socket.send(JSON.stringify(message));
}

/** Starts a relay and resolves once it is listening. */
export async function startRelay(options: RelayOptions = {}): Promise<RelayHandle> {
  const port = options.port ?? 8766;
  const host = options.host ?? '0.0.0.0';

  app = Fastify({ logger: options.logger ?? true });
  await app.register(fastifyWebsocket);
  await app.register(wsRoutes);
  app.get('/healthz', async () => ({ status: 'ok' }));

  // Receiver-side HTTP API for the open_mention and reply_to_mention MCP
  // tools. The invite token is the credential, as on the WebSocket.
  app.post('/invite/open', async (request, reply) => {
    const body = (request.body ?? {}) as { invite_token?: unknown };
    const session =
      typeof body.invite_token === 'string'
        ? getSessionByInviteToken(body.invite_token)
        : undefined;
    if (!session) {
      return reply.code(404).send({ error: 'This invite link is invalid or has expired.' });
    }
    return {
      session_id: session.session_id,
      owner: session.owner_username,
      access: session.access,
      note: session.note ?? null,
      expires_at: session.invite_token_expires_at,
      messages: session.slice.map((m) => ({
        role: m.role,
        author: m.author ?? session.owner_username,
        content: m.content,
        timestamp: m.timestamp,
      })),
    };
  });

  app.post('/invite/reply', async (request, reply) => {
    const body = (request.body ?? {}) as {
      invite_token?: unknown;
      author?: unknown;
      content?: unknown;
    };
    if (typeof body.invite_token !== 'string') {
      return reply.code(400).send({ error: 'invite_token is required' });
    }
    const result = replyAsViewer(body.invite_token, body.author, body.content);
    if (!result.ok) {
      return reply.code(result.status).send({ error: result.error });
    }
    return { sent: true, session_id: result.session_id };
  });

  await app.listen({ port, host });
  const instance = app;
  return {
    port,
    host,
    close: async () => {
      await instance.close();
    },
  };
}
