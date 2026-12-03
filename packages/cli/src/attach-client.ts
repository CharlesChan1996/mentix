// packages/cli/src/attach-client.ts
//
// WebSocket client for the RECEIVER side of a mention. Per
// docs/architecture.md, the receiver does not need to be logged in to view a shared
// context slice — this intentionally skips CLIENT_AUTH entirely and only
// sends SESSION_ATTACH with the invite token parsed out of the link. The
// relay's handleSessionAttach confirms this: it resolves the session purely
// from invite_token, with no identity check required.
//
// After showing the initial slice, this stays open and becomes a small
// two-way loop: the receiver can type a reply (sent as SESSION_REPLY), and
// any follow-up the original sender writes is pushed here live as
// SESSION_REPLY_PUSH. Per the architecture doc's "comments, never direct edits"
// principle, replies are just appended text — nothing here executes
// anything on the sender's behalf.
import readline from 'node:readline';
import WebSocket from 'ws';
import type {
  WSMessage,
  SessionAttachPayload,
  SessionTraceStreamPayload,
  SessionReplyPayload,
} from '@mentix/common';

const RELAY_URL = process.env.MENTIX_RELAY_URL ?? 'ws://127.0.0.1:8766/ws';

/** Accepts either a bare token or a full `mentix://attach?token=...` link. */
export function parseInviteToken(inviteLinkOrToken: string): string {
  if (inviteLinkOrToken.startsWith('mentix://')) {
    const url = new URL(inviteLinkOrToken);
    const token = url.searchParams.get('token');
    if (!token) {
      throw new Error(`Could not find a "token" parameter in invite link: ${inviteLinkOrToken}`);
    }
    return token;
  }
  return inviteLinkOrToken;
}

export interface AttachOptions {
  /**
   * Display name to attribute replies to. Defaults to "Guest" — the
   * receiver is never required to authenticate to use this.
   */
  displayName?: string;
  /**
   * Send exactly this one reply, then exit, instead of opening an
   * interactive prompt. For scripted/automated testing, where there is no
   * real human typing at a TTY.
   */
  nonInteractiveReply?: string;
}

/**
 * Connects to the relay, requests the scoped slice for an invite token,
 * prints it, then — when running at an interactive terminal — opens a
 * small reply loop. Resolves once the connection closes (user hits Ctrl+C,
 * or the non-interactive single reply has been sent and acknowledged).
 */
export function attachToSession(
  inviteLinkOrToken: string,
  options: AttachOptions = {}
): Promise<void> {
  const token = parseInviteToken(inviteLinkOrToken);
  const displayName = options.displayName ?? 'Guest';

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(RELAY_URL);
    let receivedAny = false;
    let loopStarted = false;
    let rl: readline.Interface | undefined;

    const connectTimeout = setTimeout(() => {
      if (!receivedAny) {
        ws.close();
        reject(
          new Error(
            `Timed out waiting for a response from the relay at ${RELAY_URL}. ` +
              'Is the relay server running, and is the invite link still valid (links expire after 30 minutes)?'
          )
        );
      }
    }, 10000);

    function sendReply(content: string): void {
      const payload: SessionReplyPayload = {
        session_id: '', // filled in by the relay from the invite_token lookup
        invite_token: token,
        author_display_name: displayName,
        content,
        created_at: Date.now(),
      };
      const message: WSMessage<SessionReplyPayload> = {
        type: 'SESSION_REPLY',
        payload,
        timestamp: Date.now(),
      };
      ws.send(JSON.stringify(message));
    }

    function startInteractiveLoop(): void {
      loopStarted = true;
      if (options.nonInteractiveReply !== undefined) {
        const reply = options.nonInteractiveReply;
        // Let the rest of the shared messages print first.
        setTimeout(() => {
          sendReply(reply);
          console.log(`[mentix] reply sent: ${reply}`);
          // Give the relay a moment to deliver it before closing.
          setTimeout(() => ws.close(), 1000);
        }, 300);
        return;
      }

      if (!process.stdin.isTTY) {
        // Not interactive and no scripted reply requested — just view and exit.
        ws.close();
        return;
      }

      console.log('\n[mentix] type a reply and press Enter to send it, or Ctrl+C to leave.');
      rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (trimmed.length > 0) {
          sendReply(trimmed);
        }
      });
      rl.on('close', () => ws.close());
    }

    ws.on('open', () => {
      const payload: SessionAttachPayload = { invite_token: token };
      const message: WSMessage<SessionAttachPayload> = {
        type: 'SESSION_ATTACH',
        payload,
        timestamp: Date.now(),
      };
      ws.send(JSON.stringify(message));
    });

    ws.on('message', (raw) => {
      receivedAny = true;
      clearTimeout(connectTimeout);

      let msg: WSMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'SESSION_TRACE_STREAM') {
        const trace = msg.payload as SessionTraceStreamPayload;
        console.log(formatTrace(trace));
      } else if (msg.type === 'SESSION_REPLY_PUSH') {
        const reply = msg.payload as SessionReplyPayload;
        console.log(`[${reply.author_display_name}] ${reply.content}`);
      }

      // Once the initial slice has streamed in, open the reply loop once.
      if (!loopStarted) {
        startInteractiveLoop();
      }
    });

    // Fallback: if a scripted reply was requested but the slice is empty /
    // never arrives in time, still send it after a short grace period.
    if (options.nonInteractiveReply !== undefined) {
      setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN && !loopStarted) {
          startInteractiveLoop();
        }
      }, 2000);
    }

    ws.on('close', () => {
      clearTimeout(connectTimeout);
      rl?.close();
      resolve();
    });

    ws.on('error', (err) => {
      clearTimeout(connectTimeout);
      rl?.close();
      reject(err);
    });
  });
}

/** One line per shared message: the sender, their agent, or a notice. */
function formatTrace(trace: SessionTraceStreamPayload): string {
  if (trace.role === 'system') {
    return `\n${trace.delta_content}\n`;
  }
  const who =
    trace.role === 'assistant'
      ? `${trace.author}'s agent`
      : trace.role === 'tool'
        ? 'tool'
        : trace.author;
  return `[${who}] ${trace.delta_content}`;
}
