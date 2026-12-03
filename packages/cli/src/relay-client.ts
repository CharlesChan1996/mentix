// packages/cli/src/relay-client.ts
//
// The daemon's WebSocket connection to the central relay. Owns auth,
// heartbeats, reconnection, and signing every outbound message with the
// sender's Ed25519 key (see docs/architecture.md).
import WebSocket from 'ws';
import type {
  WSMessage,
  MessageType,
  MentionSendPayload,
  MentionPushPayload,
  SessionReplyPayload,
  ClientAuthPayload,
  ClientAuthAckPayload,
} from '@mentix/common';
import { signPayload } from '@mentix/common';
import type { StoredCredentials } from './github-auth.js';

export type RelayEventHandler = (payload: MentionPushPayload) => void;
export type ReplyEventHandler = (payload: SessionReplyPayload) => void;

export class RelayClient {
  private ws?: WebSocket;
  private readonly url: string;
  private readonly credentials: StoredCredentials;
  private onMentionPush?: RelayEventHandler;
  private heartbeatTimer?: NodeJS.Timeout;
  private reconnectTimer?: NodeJS.Timeout;
  // Correlates an in-flight sendMention() call with the relay's echo of it,
  // keyed by session_id, so that echo is not mistaken for a genuine incoming mention.
  private pendingSentMentions = new Map<string, (payload: MentionPushPayload) => void>();
  private onReplyPush?: ReplyEventHandler;

  constructor(url: string, credentials: StoredCredentials) {
    this.url = url;
    this.credentials = credentials;
  }

  onMentionReceived(handler: RelayEventHandler): void {
    this.onMentionPush = handler;
  }

  onReplyReceived(handler: ReplyEventHandler): void {
    this.onReplyPush = handler;
  }

  connect(): void {
    this.ws = new WebSocket(this.url);

    this.ws.on('open', () => {
      console.log(`[mentix] connected to relay at ${this.url}`);
      this.send('CLIENT_AUTH', this.buildAuthPayload());
      this.startHeartbeat();
    });

    this.ws.on('message', (raw) => {
      let msg: WSMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      this.handleMessage(msg);
    });

    this.ws.on('close', () => {
      console.log('[mentix] relay connection closed, retrying in 5s...');
      this.stopHeartbeat();
      this.reconnectTimer = setTimeout(() => this.connect(), 5000);
    });

    this.ws.on('error', (err) => {
      console.error('[mentix] relay connection error:', err.message);
    });
  }

  close(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }

  /**
   * Sends a mention and resolves once the relay echoes back the real,
   * server-minted invite link for it (see server.ts: every MENTION_SEND
   * gets echoed back to the sender's own socket with the real invite_token).
   * Rejects after 10s if the relay never acknowledges it (e.g. the relay is
   * unreachable, or the connection drops before the echo arrives).
   */
  sendMention(payload: MentionSendPayload): Promise<MentionPushPayload> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingSentMentions.delete(payload.session_id);
        reject(new Error('Timed out waiting for the relay to confirm the mention.'));
      }, 10000);
      this.pendingSentMentions.set(payload.session_id, (ack) => {
        clearTimeout(timeout);
        resolve(ack);
      });
      this.send('MENTION_SEND', payload);
    });
  }

  /** Sends a reply into an already-open session (the owner's side of the conversation). */
  sendReply(sessionId: string, content: string): void {
    const payload: SessionReplyPayload = {
      session_id: sessionId,
      author_display_name: this.credentials.username,
      content,
      created_at: Date.now(),
    };
    this.send('SESSION_REPLY', payload);
  }

  private buildAuthPayload(): ClientAuthPayload {
    return {
      token: this.credentials.access_token ?? 'dev-mode-no-token',
      user_id: this.credentials.user_id,
      username: this.credentials.username,
      public_key: this.credentials.public_key,
      device_info: {
        device_id: deviceId(),
        platform: process.platform,
        client_type: 'cli_daemon',
        client_version: '0.2.0',
      },
    };
  }

  private handleMessage(msg: WSMessage): void {
    switch (msg.type) {
      case 'CLIENT_AUTH_ACK': {
        const ack = msg.payload as ClientAuthAckPayload;
        if (!ack.success) {
          console.error('[mentix] auth rejected by relay:', ack.error);
        }
        break;
      }
      case 'MENTION_PUSH': {
        const payload = msg.payload as MentionPushPayload;
        // Is this the relay echoing back a mention WE just sent (to give us
        // the real invite link), or a genuine incoming mention from someone
        // else? Without this check, the sender would see a false "someone
        // mentioned you" notification for their own outgoing mention.
        const resolvePending = this.pendingSentMentions.get(payload.session_id);
        if (resolvePending && payload.sender_username === this.credentials.username) {
          this.pendingSentMentions.delete(payload.session_id);
          resolvePending(payload);
        } else {
          this.onMentionPush?.(payload);
        }
        break;
      }
      case 'SESSION_REPLY_PUSH': {
        this.onReplyPush?.(msg.payload as SessionReplyPayload);
        break;
      }
      case 'HEARTBEAT_PONG':
        break;
      default:
        break;
    }
  }

  private send<T>(type: MessageType, payload: T): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error(`[mentix] cannot send ${type}: not connected`);
      return;
    }
    const signature = signPayload(payload, this.credentials.secret_key);
    const message: WSMessage<T> = { type, payload, signature, timestamp: Date.now() };
    this.ws.send(JSON.stringify(message));
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      this.send('HEARTBEAT_PING', {});
    }, 30000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
  }
}

function deviceId(): string {
  // Simple stable-enough id for MVP; swap for a persisted UUID if multiple
  // daemon restarts per machine need to be told apart.
  return `${process.platform}-${process.pid}`;
}
