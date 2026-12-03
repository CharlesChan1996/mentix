// packages/cli/src/daemon.ts
//
// The local background process. Owns:
//   1. An HTTP endpoint the MCP server calls (POST /mention).
//   2. The scoped-slice + sanitize pipeline for an outgoing mention.
//   3. The human preview-confirmation step (docs/architecture.md) — this is
//      the one place in the whole system that must never be skipped.
//   4. The persistent WebSocket connection to the relay.
//   5. An inbox of incoming replies, which the agent reads through
//      get_replies (GET /replies).
//
// History: when the MCP server reads the harness conversation (see
// MENTIX_HISTORY_SOURCE), it sends that history with the request and the
// daemon slices it. Otherwise the share is the agent's note alone.
import http from 'node:http';
import readline from 'node:readline';
import {
  sanitizeContext,
  sanitizeMessages,
  buildScopedContextSlice,
  type SharePolicy,
  type SessionMessage,
  type MentionSendPayload,
  type SessionReplyPayload,
  parseAccess,
  type AccessLevel,
} from '@mentix/common';
import { getStoredCredentials } from './github-auth.js';
import { getDefaultAccess } from './settings.js';
import { RelayClient } from './relay-client.js';
import { notify } from './notifier.js';

const DAEMON_PORT = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
const RELAY_URL = process.env.MENTIX_RELAY_URL ?? 'ws://127.0.0.1:8766/ws';

/** Longest message shared as-is. Longer ones are cut, and the cut is visible. */
const MAX_MESSAGE_CHARS = 4000;
/** Upper bound on the number of messages in a "full" share. */
const MAX_FULL_MESSAGES = 100;
/** Longest a get_replies call may wait. Agent harnesses time tool calls out. */
const MAX_REPLY_WAIT_SECONDS = 60;

interface MentionRequestBody {
  contact_hint: string;
  message: string;
  session_id: string;
  share_mode: 'scoped' | 'full';
  last_n_turns: number;
  /** The harness conversation, oldest first. Optional. */
  history?: SessionMessage[];
  /** Where the history came from, shown in the preview. For example "hermes". */
  history_source?: string;
  /** Requested access. Only the CLI sends it. Otherwise the user's setting applies. */
  access?: AccessLevel;
}

interface PendingMention {
  id: string;
  request: MentionRequestBody;
  slice: SessionMessage[];
  /** True when the slice comes from the harness history, not just the note. */
  hasHistory: boolean;
  /** Shown in the preview. The human can still change it at approval. */
  access: AccessLevel;
  createdAt: number;
}

interface InboxReply {
  author: string;
  content: string;
  created_at: number;
  /** The access of the invite link the reply came through. */
  access: AccessLevel;
}

const pendingMentions = new Map<string, PendingMention>();
// Replies the agent has not read yet, keyed by session_id.
const inbox = new Map<string, InboxReply[]>();
// get_replies calls waiting for a reply, keyed by session_id.
const replyWaiters = new Map<string, Set<() => void>>();
// Tracks which relay connection to use for /reply requests, set once startDaemon runs.
let activeRelay: RelayClient | undefined;

export function startDaemon(): void {
  const credentials = getStoredCredentials();
  if (!credentials) {
    console.error(
      '[mentix] no credentials found. Run `mentix login` (or `mentix login --dev`) first.'
    );
    process.exit(1);
  }

  const relay = new RelayClient(RELAY_URL, credentials);
  activeRelay = relay;
  relay.connect();

  relay.onMentionReceived((push) => {
    notify({
      title: `Mentix: ${push.sender_display_name} mentioned you`,
      message: push.context_prompt,
      openUrl: push.invite_link,
    });
    console.log(`\n[mentix] ${push.sender_display_name} invited you to session ${push.session_id}`);
    console.log(`  ${push.context_prompt}`);
    console.log(
      push.access === 'edit'
        ? '  Access: edit. You can work in their session.'
        : '  Access: copy. You get your own copy.'
    );
    console.log(`  Join with: mentix attach ${push.invite_link}`);
    console.log('  Or ask your agent to open the link (open_mention).\n');
  });

  relay.onReplyReceived((reply) => {
    recordReply(reply);
    notify({
      title: `Mentix: ${reply.author_display_name} replied`,
      message: reply.content,
    });
    console.log(
      `\n[mentix] ${reply.author_display_name} replied on session ${reply.session_id} (${reply.access === 'edit' ? 'edit' : 'copy'}): ${reply.content}`
    );
    console.log(`  Reply with: mentix reply ${reply.session_id} "<your message>"`);
    console.log('  Your agent can read it with get_replies.\n');
  });

  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/mention') {
      handleMentionRequest(req, res, relay);
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/approve/')) {
      const id = decodeURIComponent(req.url.split('/approve/')[1] ?? '');
      handleApprove(id, req, res, relay);
      return;
    }
    if (req.method === 'POST' && req.url === '/reply') {
      handleReplyRequest(req, res);
      return;
    }
    if (req.method === 'GET' && req.url === '/pending') {
      handlePendingList(res);
      return;
    }
    if (req.method === 'GET' && req.url?.startsWith('/replies')) {
      handleRepliesRequest(req, res);
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });

  server.listen(DAEMON_PORT, '127.0.0.1', () => {
    console.log(`[mentix] daemon listening on http://127.0.0.1:${DAEMON_PORT}`);
    console.log('[mentix] waiting for mentions from your agent or from `mentix mention`...');
  });
}

function handlePendingList(res: http.ServerResponse): void {
  const pending = [...pendingMentions.values()].map((p) => ({
    mention_id: p.id,
    contact_hint: p.request.contact_hint,
    session_id: p.request.session_id,
    created_at: p.createdAt,
    access: p.access,
    history_source: p.request.history_source,
    preview: p.slice,
  }));
  res.statusCode = 200;
  res.end(JSON.stringify({ pending }));
}

function handleReplyRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    let parsed: { session_id: string; message: string };
    try {
      parsed = JSON.parse(body);
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'invalid JSON body' }));
      return;
    }
    if (!activeRelay) {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: 'daemon is not connected to the relay yet' }));
      return;
    }
    // Sanitized again here, in addition to the relay's own server-side pass —
    // same defense-in-depth principle as the original mention flow.
    const { cleaned } = sanitizeContext(parsed.message);
    activeRelay.sendReply(parsed.session_id, cleaned);
    res.statusCode = 200;
    res.end(JSON.stringify({ sent: true }));
  });
}

// --- Replies inbox (read by the agent through get_replies) ---

function recordReply(reply: SessionReplyPayload): void {
  const list = inbox.get(reply.session_id) ?? [];
  list.push({
    author: reply.author_display_name,
    content: reply.content,
    created_at: reply.created_at,
    // Anything the relay did not mark as edit is treated as a comment.
    access: reply.access === 'edit' ? 'edit' : 'copy',
  });
  inbox.set(reply.session_id, list);

  const waiters = replyWaiters.get(reply.session_id);
  replyWaiters.delete(reply.session_id);
  waiters?.forEach((wake) => wake());
}

/** Returns the unread replies for a session. Each reply is returned once. */
function takeReplies(sessionId: string): InboxReply[] {
  const list = inbox.get(sessionId) ?? [];
  inbox.delete(sessionId);
  return list;
}

function handleRepliesRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const sessionId = url.searchParams.get('session_id');
  if (!sessionId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'session_id is required' }));
    return;
  }
  const requested = Number(url.searchParams.get('wait') ?? 0) || 0;
  const waitSeconds = Math.min(Math.max(requested, 0), MAX_REPLY_WAIT_SECONDS);

  const respond = (): void => {
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        session_id: sessionId,
        replies: takeReplies(sessionId),
      })
    );
  };

  if ((inbox.get(sessionId)?.length ?? 0) > 0 || waitSeconds === 0) {
    respond();
    return;
  }

  // Wait for a reply to arrive, or for the timeout.
  let done = false;
  const stopWaiting = (): void => {
    done = true;
    clearTimeout(timer);
    replyWaiters.get(sessionId)?.delete(finish);
  };
  const finish = (): void => {
    if (done) return;
    stopWaiting();
    respond();
  };
  const timer = setTimeout(finish, waitSeconds * 1000);
  const waiters = replyWaiters.get(sessionId) ?? new Set<() => void>();
  waiters.add(finish);
  replyWaiters.set(sessionId, waiters);
  // The caller gave up (for example a tool-call timeout): stop waiting.
  res.on('close', () => {
    if (!done) stopWaiting();
  });
}

// --- Outgoing mentions ---

/** Cuts a long message so one huge tool result cannot dominate the share. */
function clipMessage(message: SessionMessage): SessionMessage {
  if (message.content.length <= MAX_MESSAGE_CHARS) return message;
  const hidden = message.content.length - MAX_MESSAGE_CHARS;
  return {
    ...message,
    content: `${message.content.slice(0, MAX_MESSAGE_CHARS)}\n[... ${hidden} more characters not shared]`,
  };
}

function sliceHistory(history: SessionMessage[], policy: SharePolicy): SessionMessage[] {
  if (policy.mode === 'full' && history.length > MAX_FULL_MESSAGES) {
    return buildScopedContextSlice(history, {
      mode: 'scoped',
      slice_range: { last_n_turns: MAX_FULL_MESSAGES / 2, include_system_prompt: false },
    });
  }
  return buildScopedContextSlice(history, policy);
}

function handleMentionRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  relay: RelayClient
): void {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    let parsed: MentionRequestBody;
    try {
      parsed = JSON.parse(body);
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'invalid JSON body' }));
      return;
    }

    const { cleaned: sanitizedNote, redactions: noteRedactions } = sanitizeContext(
      parsed.message ?? ''
    );
    const rawHistory = Array.isArray(parsed.history)
      ? parsed.history.filter((m) => m && typeof m.content === 'string')
      : [];
    const { messages: history, totalRedactions } = sanitizeMessages(rawHistory.map(clipMessage));
    const redactions = noteRedactions + totalRedactions;
    if (redactions > 0) {
      console.log(`[mentix] sanitizer redacted ${redactions} item(s) before preview`);
    }

    const policy: SharePolicy =
      parsed.share_mode === 'full'
        ? { mode: 'full' }
        : {
            mode: 'scoped',
            slice_range: { last_n_turns: parsed.last_n_turns, include_system_prompt: false },
          };

    const hasHistory = history.length > 0;
    const slice: SessionMessage[] = hasHistory
      ? sliceHistory(history, policy)
      : [{ id: 'turn-0', role: 'user', content: sanitizedNote, timestamp: Date.now() }];

    const access = parseAccess(parsed.access) ?? getDefaultAccess();
    const pendingId = `mention-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pendingMentions.set(pendingId, {
      id: pendingId,
      request: { ...parsed, message: sanitizedNote },
      slice,
      hasHistory,
      access,
      createdAt: Date.now(),
    });

    // Human preview confirmation is mandatory (docs/architecture.md): a
    // deliberate decision, never a silent automatic send. If the daemon is
    // attached to an interactive terminal, ask right now; otherwise leave it
    // pending for `mentix approve <id>`.
    if (process.stdin.isTTY) {
      askForApproval(pendingId, relay, res);
    } else {
      console.log(`[mentix] waiting for approval: mentix approve ${pendingId}`);
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          requires_preview_approval: true,
          mention_id: pendingId,
          note: sanitizedNote,
          access,
          history_source: hasHistory ? parsed.history_source : undefined,
          preview: slice,
          approve_hint: `mentix approve ${pendingId}`,
        })
      );
    }
  });
}

function describeAccess(access: AccessLevel, contact: string): string {
  return access === 'edit'
    ? `edit. ${contact} can work in this session, and your agent may act on their messages.`
    : `copy. ${contact} gets their own copy. Their replies reach you as comments.`;
}

function indent(text: string): string {
  return text.replaceAll('\n', '\n    ');
}

function askForApproval(pendingId: string, relay: RelayClient, res: http.ServerResponse): void {
  const pending = pendingMentions.get(pendingId);
  if (!pending) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'pending mention not found' }));
    return;
  }

  const { contact_hint: contact, share_mode: mode, message: note } = pending.request;
  console.log(`\n[mentix] about to share this with ${contact} (${mode}):`);
  if (pending.hasHistory) {
    const source = pending.request.history_source ?? 'the agent';
    console.log(`  note: ${indent(note)}`);
    console.log(`  conversation, ${pending.slice.length} messages from ${source}:`);
  }
  for (const message of pending.slice) {
    console.log(`  ${message.role}: ${indent(message.content)}`);
  }
  console.log(`  access: ${describeAccess(pending.access, contact)}`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const question = 'Send this invitation? [y/N, or type "edit" / "copy" to change access] ';
  rl.question(question, async (answer) => {
    rl.close();
    const choice = answer.trim().toLowerCase();
    const changed = parseAccess(choice);
    if (changed) pending.access = changed;
    if (choice === 'y' || choice === 'yes' || changed) {
      const result = await dispatchMention(pendingId, relay);
      res.statusCode = 200;
      res.end(JSON.stringify(result));
    } else {
      pendingMentions.delete(pendingId);
      res.statusCode = 200;
      res.end(JSON.stringify({ cancelled: true }));
    }
  });
}

function handleApprove(
  id: string,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  relay: RelayClient
): void {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    const pending = pendingMentions.get(id);
    if (!pending) {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'pending mention not found or already resolved' }));
      return;
    }
    // `mentix approve --access edit|copy` overrides the access shown in the preview.
    let requested: unknown;
    try {
      requested = body ? (JSON.parse(body) as { access?: unknown }).access : undefined;
    } catch {
      requested = undefined;
    }
    const changed = parseAccess(requested);
    if (changed) pending.access = changed;

    const result = await dispatchMention(id, relay);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  });
}

async function dispatchMention(
  pendingId: string,
  relay: RelayClient
): Promise<
  | { mention_id: string; session_id: string; invite_link: string; access: AccessLevel }
  | { error: string }
> {
  const pending = pendingMentions.get(pendingId);
  if (!pending) {
    // Already approved or cancelled, for example from another terminal.
    return { error: 'this mention was already approved or cancelled' };
  }
  pendingMentions.delete(pendingId);

  const sessionId = pending.request.session_id;
  const payload: MentionSendPayload = {
    session_id: sessionId,
    contact_hint: pending.request.contact_hint,
    context_prompt: pending.request.message,
    // Only a real conversation travels as a slice. A note-only mention is
    // carried by context_prompt alone, so the receiver doesn't see it twice.
    ...(pending.hasHistory ? { context_slice: pending.slice } : {}),
    // NOTE: informational only. The MCP server doesn't tell the daemon which
    // harness invoked it. It does not gate any behavior.
    harness_source: process.env.MENTIX_HARNESS_SOURCE ?? 'hermes-agent',
    resource_url: `co-session://live-trace/${sessionId}`,
    share_policy:
      pending.request.share_mode === 'full'
        ? { mode: 'full' }
        : {
            mode: 'scoped',
            slice_range: {
              last_n_turns: pending.request.last_n_turns,
              include_system_prompt: false,
            },
          },
    slice_preview_approved: true,
    access: pending.access,
  };

  try {
    const ack = await relay.sendMention(payload);
    console.log(`[mentix] invite sent (access: ${pending.access}). Link: ${ack.invite_link}`);
    return {
      mention_id: pendingId,
      session_id: sessionId,
      invite_link: ack.invite_link,
      access: pending.access,
    };
  } catch (err) {
    const message = (err as Error).message;
    console.error(`[mentix] failed to confirm mention with relay: ${message}`);
    return { error: message };
  }
}
