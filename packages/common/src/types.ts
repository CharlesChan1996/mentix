// packages/common/src/types.ts
//
// Shared wire types for Mentix. See docs/architecture.md for the protocol.

export type MessageType =
  | 'CLIENT_AUTH'
  | 'CLIENT_AUTH_ACK'
  | 'MENTION_SEND'
  | 'MENTION_PUSH'
  | 'SESSION_ATTACH'
  | 'SESSION_TRACE_STREAM'
  | 'SESSION_REPLY'
  | 'SESSION_REPLY_PUSH'
  | 'HEARTBEAT_PING'
  | 'HEARTBEAT_PONG';

export interface WSMessage<T = any> {
  type: MessageType;
  payload: T;
  /** Ed25519 signature over JSON.stringify(payload), base64-encoded. */
  signature?: string;
  timestamp: number;
}

export type ShareMode = 'scoped' | 'full';
export type ClientType = 'cli_daemon' | 'vscode_extension' | 'desktop_electron';

export interface DeviceInfo {
  device_id: string;
  platform: string;
  client_type: ClientType;
  client_version: string;
  active_terminal?: string;
  is_gui_focused?: boolean;
}

export interface ClientAuthPayload {
  token: string;
  user_id: string;
  username: string;
  /** Base64-encoded Ed25519 public key. */
  public_key: string;
  device_info: DeviceInfo;
}

export interface ClientAuthAckPayload {
  success: boolean;
  connection_id: string;
  online_contacts: string[];
  error?: string;
}

export interface SharePolicy {
  mode: ShareMode;
  slice_range?: {
    last_n_turns?: number;
    include_system_prompt?: boolean;
    allowed_file_paths?: string[];
  };
}

export interface MentionSendPayload {
  session_id: string;
  /** Email, phone, or GitHub handle — need not be a registered Mentix user yet. */
  contact_hint: string;
  context_prompt: string;
  harness_source: string; // e.g. "hermes-agent"
  resource_url: string; // co-session://live-trace/{session_id}
  share_policy: SharePolicy;
  /**
   * Must be true before the relay will forward this. Set only after the
   * sender has seen a preview of what will be shared and explicitly
   * confirmed — see docs/architecture.md ("deliberate decision, never
   * silent auto-send").
   */
  slice_preview_approved: boolean;
}

export interface MentionPushPayload {
  mention_id: string;
  session_id: string;
  sender_username: string;
  sender_display_name: string;
  context_prompt: string;
  harness_source: string;
  share_mode: ShareMode;
  invite_link: string;
  invite_token_expires_at: number;
  created_at: number;
}

export interface SessionAttachPayload {
  invite_token: string;
  /**
   * Optional — the relay resolves the session purely from invite_token
   * (see relay-server/src/server.ts: getSessionByInviteToken). The receiver
   * typically doesn't know the session_id before attaching, since they only
   * have the invite link/token.
   */
  session_id?: string;
  harness_target?: string;
}

export interface SessionMessage {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  timestamp: number;
}

export interface SessionTraceStreamPayload {
  session_id: string;
  author: string;
  role: SessionMessage['role'];
  delta_content: string;
  tool_calls?: Array<{ name: string; status: string }>;
}

/**
 * A follow-up reply, sent in either direction, after the original
 * mention/share. Per the architecture doc's "comments, never direct edits" principle:
 * a reply is always appended as new content, never used to rewrite or
 * execute anything on the other party's behalf. Unlike the original
 * MENTION_SEND, a reply does NOT require the human-preview-approval gate —
 * that gate exists to let the sender decide what to share in the first
 * place; once a conversation is open, back-and-forth replies are the point.
 * Sanitization still applies to every reply, in both directions.
 */
export interface SessionReplyPayload {
  session_id: string;
  /** Present when sent by an unauthenticated viewer (the original receiver). */
  invite_token?: string;
  author_display_name: string;
  content: string;
  created_at: number;
}

// --- Identity (docs/architecture.md) ---

export interface UserIdentity {
  user_id: string;
  github_handle: string;
  public_key: string;
  directory_sources: {
    followers: string[];
    following: string[];
    org_members: string[];
    recent_repo_contributors: string[];
  };
}

/**
 * A recipient who has been invited but has not (yet) logged in. Per
 * docs/architecture.md, this is intentional — recipients view a shared
 * context slice without pre-registering, and only "upgrade" to a full
 * UserIdentity if/when they choose to reply or participate.
 */
export interface PendingRecipient {
  contact_hint: string;
  invite_token: string;
  upgraded_to_user_id?: string;
}
