# Architecture

This document describes how Mentix works today (0.1) and where it is going. It is the reference that code comments point to.

## Overview

A mention involves four pieces:

```
 Sender's machine                                    Receiver's machine
┌───────────────────────────┐                      ┌──────────────────────┐
│ Agent harness (Hermes)    │                      │ mentix attach <link> │
│   │ MCP (stdio)           │                      │   (no login needed)  │
│   ▼                       │                      └──────────┬───────────┘
│ @mentix/mcp-server        │                                 │
│   │ HTTP 127.0.0.1:8765   │                                 │
│   ▼                       │        WebSocket                │
│ mentix daemon ────────────┼──────────────────► relay ◄──────┘
│  - sanitize               │                 (self-hosted)
│  - scope the slice        │
│  - human preview step     │
│  - sign with Ed25519      │
└───────────────────────────┘
```

| Component      | Package                  | Responsibility                                                                                                                          |
| -------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server     | `@mentix/mcp-server`     | Exposes `mention_user` to the harness. Stateless. Forwards to the daemon.                                                               |
| Daemon         | `@mentix/cli`            | Sanitizes, builds the scoped slice, holds the mention for human approval, signs and sends it. Receives replies and shows notifications. |
| Relay          | `@mentix/relay-server`   | Routes mentions, mints invite links, delivers the slice and replies. Sanitizes again.                                                   |
| Receiver CLI   | `@mentix/cli` (`attach`) | Opens an invite link, prints the slice, sends and receives replies.                                                                     |
| Shared library | `@mentix/common`         | Wire types, sanitizer, context slicer, signing. No I/O.                                                                                 |

The MCP server never talks to the relay directly. The daemon is the single place that owns the approval step and the relay connection, which keeps the MCP adapter small and keeps the approval step impossible to skip from the harness side.

## Message flow

### Sending a mention

1. The agent calls `mention_user` with a contact, a message, and a session id.
2. The MCP server sanitizes the message and forwards it to the daemon (`POST /mention`).
3. The daemon sanitizes again, builds the scoped slice, and holds it as a pending mention.
4. The sender approves the preview, either at the daemon's interactive prompt or with `mentix approve <id>`.
5. The daemon signs a `MENTION_SEND` and sends it to the relay.
6. The relay verifies the signature, checks `slice_preview_approved`, sanitizes a third time, stores the session, and mints a one-time invite token.
7. The relay sends `MENTION_PUSH` to the recipient if they are connected, and always echoes it back to the sender with the real invite link.

### Viewing and replying

1. The receiver runs `mentix attach <invite-link>`. No login is required.
2. The relay resolves the session from the invite token and streams the slice as `SESSION_TRACE_STREAM` messages.
3. Either side can send `SESSION_REPLY`. The relay sanitizes it, appends it to the session, and forwards it as `SESSION_REPLY_PUSH` if the other side is connected.

## Protocol

All messages are JSON over WebSocket with this envelope:

```ts
interface WSMessage<T> {
  type: MessageType;
  payload: T;
  signature?: string; // Ed25519 over JSON.stringify(payload), base64
  timestamp: number;
}
```

| Type                                   | Direction        | Purpose                                                  |
| -------------------------------------- | ---------------- | -------------------------------------------------------- |
| `CLIENT_AUTH` / `CLIENT_AUTH_ACK`      | daemon ↔ relay   | Register identity and public key                         |
| `MENTION_SEND`                         | daemon → relay   | An approved mention                                      |
| `MENTION_PUSH`                         | relay → daemon   | Notify the recipient; echo the invite link to the sender |
| `SESSION_ATTACH`                       | receiver → relay | Open a session with an invite token                      |
| `SESSION_TRACE_STREAM`                 | relay → receiver | One message of the shared slice                          |
| `SESSION_REPLY` / `SESSION_REPLY_PUSH` | either side      | Follow-up replies                                        |
| `HEARTBEAT_PING` / `HEARTBEAT_PONG`    | daemon ↔ relay   | Keepalive                                                |

Types are defined in `packages/common/src/types.ts`.

## Context sharing

Sharing is scoped by default: the last 3 turns, without the system prompt. A notice is added at the top of the slice so the receiver knows it is partial. Full history is shared only when the caller passes `share_mode: "full"`, and it still goes through the preview step.

In 0.1 the "history" is the single message passed to `mention_user`. The slicer already works on multi-message histories, so reading a harness's real transcript is an input change, not a redesign.

## Identity

- **Sender:** GitHub OAuth Device Flow. The CLI stores the GitHub identity and a freshly generated Ed25519 key pair locally. `--dev` creates a local-only identity for testing.
- **Receiver:** no account. An invite link is enough to view and reply. A receiver who has not logged in is a pending recipient, identified only by the contact hint and the invite token.

## Notifications

The daemon fires a desktop notification and a terminal bell (BEL plus OSC 9, supported by iTerm2, Kitty, WezTerm, and Windows Terminal). Environment detection (CLI vs. IDE terminal) is in place for adaptive delivery later.

## Design invariants

These protect both people in a mention. Changes that weaken one need an issue and a discussion first.

1. **Preview before the first share.** Nothing leaves the sender's machine until they approve it. The relay independently rejects unapproved mentions.
2. **Scoped by default.** Full history only on explicit request.
3. **Sanitize at every hop.** MCP server, daemon, and relay each run the sanitizer. No single layer is trusted.
4. **Replies are comments.** A reply is appended text. It never edits shared content and never triggers a tool call on the other side.
5. **Replies skip the preview.** The preview gates the decision to share. Once a session is open, requiring approval for every reply would make conversation impractical. Sanitization still applies.

## Roadmap

Planned work, roughly in priority order:

1. **Relay-side identity verification.** Verify the GitHub token on `CLIENT_AUTH` instead of trusting the reported username. Required before running a shared public relay.
2. **Persistent relay storage.** Replace the in-memory store (`packages/relay-server/src/store.ts` is the only file that needs to change).
3. **More harnesses.** Codex, Claude Code, and other MCP clients. The tool is harness-agnostic; each harness needs testing for config, notifications, and user discovery.
4. **Contact discovery.** Autocomplete from GitHub followers, org members, and repository contributors.
5. **Offline delivery.** Email or IM fallback when the recipient is not connected.
6. **Session transcript ingestion.** Feed a harness's real multi-turn history into the slicer. Codex stores sessions under `~/.codex/sessions/`, but compaction, forks, and subagent copies make correct reconstruction non-trivial.
7. **Richer collaboration.** Live co-editing, multiple viewers per session, and integration with meetings and task tracking.
8. **Optional end-to-end encryption** for teams that do not need relay-side sanitization.
