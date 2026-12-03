// packages/cli/src/daemon.ts
//
// The local background process. Owns:
//   1. An HTTP endpoint the MCP server calls (POST /mention).
//   2. The scoped-slice + sanitize pipeline for an outgoing mention.
//   3. The human preview-confirmation step (docs/architecture.md) — this is
//      the one place in the whole system that must never be skipped.
//   4. The persistent WebSocket connection to the relay.
//
// Scope note: the daemon shares the single `message` string the calling
// agent passes to `mention_user`, treated as one turn. It does not read a
// harness's own session transcript. The slicing and sanitizing pipeline in
// @mentix/common already works on multi-message histories; feeding it a
// real transcript is future work (see docs/architecture.md, "Roadmap").
import http from 'node:http';
import readline from 'node:readline';
import {
  sanitizeContext,
  buildScopedContextSlice,
  type SharePolicy,
  type SessionMessage,
  type MentionSendPayload,
} from '@mentix/common';
import { getStoredCredentials } from './github-auth.js';
import { RelayClient } from './relay-client.js';
import { notify } from './notifier.js';

const DAEMON_PORT = Number(process.env.MENTIX_DAEMON_PORT ?? 8765);
const RELAY_URL = process.env.MENTIX_RELAY_URL ?? 'ws://127.0.0.1:8766/ws';

interface PendingMention {
  id: string;
  request: MentionRequestBody;
  slice: SessionMessage[];
  createdAt: number;
}

interface MentionRequestBody {
  contact_hint: string;
  message: string;
  session_id: string;
  share_mode: 'scoped' | 'full';
  last_n_turns: number;
}

const pendingMentions = new Map<string, PendingMention>();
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
    console.log(`  Join with: mentix attach ${push.invite_link}\n`);
  });

  relay.onReplyReceived((reply) => {
    notify({
      title: `Mentix: ${reply.author_display_name} replied`,
      message: reply.content,
    });
    console.log(
      `\n[mentix] ${reply.author_display_name} replied on session ${reply.session_id}: ${reply.content}`
    );
    console.log(`  Reply with: mentix reply ${reply.session_id} "<your message>"\n`);
  });

  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/mention') {
      handleMentionRequest(req, res, relay);
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/approve/')) {
      const id = decodeURIComponent(req.url.split('/approve/')[1] ?? '');
      handleApprove(id, res, relay);
      return;
    }
    if (req.method === 'POST' && req.url === '/reply') {
      handleReplyRequest(req, res);
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });

  server.listen(DAEMON_PORT, '127.0.0.1', () => {
    console.log(`[mentix] daemon listening on http://127.0.0.1:${DAEMON_PORT}`);
    console.log('[mentix] waiting for mention_user tool calls from your AI harness...');
  });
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

    const singleTurnHistory: SessionMessage[] = [
      { id: 'turn-0', role: 'user', content: parsed.message, timestamp: Date.now() },
    ];

    const { cleaned: sanitizedMessage, redactions } = sanitizeContext(parsed.message);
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

    const slice = buildScopedContextSlice(
      singleTurnHistory.map((m) => ({ ...m, content: sanitizedMessage })),
      policy
    );

    const pendingId = `mention-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pendingMentions.set(pendingId, {
      id: pendingId,
      request: { ...parsed, message: sanitizedMessage },
      slice,
      createdAt: Date.now(),
    });

    // Human preview confirmation is mandatory (docs/architecture.md): a
    // deliberate decision, never a silent automatic send. If the daemon is
    // attached to an interactive terminal, ask right now; otherwise leave it
    // pending for `mentix approve <id>`.
    if (process.stdin.isTTY) {
      askForApproval(pendingId, relay, res);
    } else {
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          requires_preview_approval: true,
          mention_id: pendingId,
          preview: slice,
          approve_hint: `mentix approve ${pendingId}`,
        })
      );
    }
  });
}

function askForApproval(pendingId: string, relay: RelayClient, res: http.ServerResponse): void {
  const pending = pendingMentions.get(pendingId);
  if (!pending) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'pending mention not found' }));
    return;
  }

  console.log('\n[mentix] about to share this context slice:');
  console.log(JSON.stringify(pending.slice, null, 2));
  console.log(`  with: ${pending.request.contact_hint}`);
  console.log(`  mode: ${pending.request.share_mode}`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('Send this invitation? [y/N] ', async (answer) => {
    rl.close();
    if (answer.trim().toLowerCase() === 'y') {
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

async function handleApprove(
  id: string,
  res: http.ServerResponse,
  relay: RelayClient
): Promise<void> {
  if (!pendingMentions.has(id)) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'pending mention not found or already resolved' }));
    return;
  }
  const result = await dispatchMention(id, relay);
  res.statusCode = 200;
  res.end(JSON.stringify(result));
}

async function dispatchMention(
  pendingId: string,
  relay: RelayClient
): Promise<{ mention_id: string; invite_link: string } | { error: string }> {
  const pending = pendingMentions.get(pendingId)!;
  pendingMentions.delete(pendingId);

  const sessionId = pending.request.session_id;
  const payload: MentionSendPayload = {
    session_id: sessionId,
    contact_hint: pending.request.contact_hint,
    context_prompt: pending.request.message,
    // NOTE: hardcoded for now — the MCP server itself is harness-agnostic
    // (plain stdio), but it doesn't currently tell the daemon which harness
    // invoked it. Target harness for initial validation is Hermes Agent
    // (see docs/architecture.md); this string is informational only and does
    // not gate any behavior.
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
  };

  try {
    const ack = await relay.sendMention(payload);
    console.log(`[mentix] invite sent. Link: ${ack.invite_link}`);
    return {
      mention_id: pendingId,
      invite_link: ack.invite_link,
    };
  } catch (err) {
    const message = (err as Error).message;
    console.error(`[mentix] failed to confirm mention with relay: ${message}`);
    return { error: message };
  }
}
