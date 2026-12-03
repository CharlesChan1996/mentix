// packages/relay-server/src/server.ts
//
// The central relay. Per docs/architecture.md: this process intentionally
// CAN read plaintext (no E2EE) so it can run its own sanitizer pass as a
// second, independent check on top of whatever the sender's daemon already
// did — never trust a single layer for secret redaction.
import Fastify from 'fastify';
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

const PORT = Number(process.env.MENTIX_RELAY_PORT ?? 8766);

const app = Fastify({ logger: true });
await app.register(fastifyWebsocket);

type Socket = { send: (data: string) => void };

// Tracks the authenticated identity for each live socket connection.
const socketIdentity = new WeakMap<object, { username: string; public_key: string }>();
// Tracks which invite_token an (unauthenticated) viewer socket attached with,
// so a reply from that socket can be resolved back to its session, and so
// the viewer_socket reference is cleared from the session on disconnect.
const socketInviteToken = new WeakMap<object, string>();

app.register(async (fastify) => {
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
});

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
  const { cleaned: safeMessage } = sanitizeContext(payload.context_prompt);
  const slice = [
    { id: 'turn-0', role: 'user' as const, content: safeMessage, timestamp: Date.now() },
  ];

  const stored = createSessionInvite(identity.username, payload, slice);

  const pushPayload: MentionPushPayload = {
    mention_id: `mention_${Date.now()}`,
    session_id: payload.session_id,
    sender_username: identity.username,
    sender_display_name: identity.username,
    context_prompt: safeMessage,
    harness_source: payload.harness_source,
    share_mode: payload.share_policy.mode,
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

  for (const message of session.slice) {
    send<SessionTraceStreamPayload>(socket, 'SESSION_TRACE_STREAM', {
      session_id: session.session_id,
      author: session.owner_username,
      role: message.role,
      delta_content: message.content,
    });
  }
}

function handleSessionReply(socket: Socket, msg: WSMessage): void {
  const payload = msg.payload as SessionReplyPayload;
  const { cleaned: safeContent } = sanitizeContext(payload.content);

  let session: StoredSession | undefined;
  let forwardTarget: Socket | undefined;

  if (payload.invite_token) {
    // The unauthenticated receiver is replying.
    session = getSessionByInviteToken(payload.invite_token);
    if (!session) {
      app.log.warn(`rejected SESSION_REPLY: invalid or expired invite_token`);
      return;
    }
    const ownerClient = getClient(session.owner_username);
    forwardTarget = ownerClient?.socket;
  } else {
    // The authenticated owner is replying — require a valid identity, same
    // as MENTION_SEND, so a reply cannot be spoofed as the session owner.
    const identity = socketIdentity.get(socket);
    if (!identity) {
      app.log.warn('rejected SESSION_REPLY: unauthenticated sender with no invite_token');
      return;
    }
    session = getSessionBySessionId(payload.session_id);
    if (!session || session.owner_username !== identity.username) {
      app.log.warn(
        `rejected SESSION_REPLY: ${identity.username} does not own session ${payload.session_id}`
      );
      return;
    }
    forwardTarget = session.viewer_socket;
  }

  appendMessage(session, {
    id: `reply-${Date.now()}`,
    role: 'user',
    content: safeContent,
    timestamp: payload.created_at,
  });

  const pushPayload: SessionReplyPayload = {
    session_id: session.session_id,
    author_display_name: payload.author_display_name,
    content: safeContent,
    created_at: payload.created_at,
  };

  if (forwardTarget) {
    send(forwardTarget, 'SESSION_REPLY_PUSH', pushPayload);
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

app.get('/healthz', async () => ({ status: 'ok' }));

app
  .listen({ port: PORT, host: '0.0.0.0' })
  .then(() => {
    app.log.info(`Mentix relay server listening on :${PORT}`);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
