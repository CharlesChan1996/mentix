# Architecture

This document describes how Mentix works today (0.2) and where it is going. It is the reference that code comments point to.

## Overview

A mention involves four pieces:

```
 Sender's machine                                 Receiver's machine
┌──────────────────────────────┐                  ┌──────────────────────────────┐
│ Agent harness (Hermes)       │                  │ mentix attach <link>         │
│   │ MCP (stdio)              │                  │   or their agent, with       │
│   ▼                          │                  │   open_mention and           │
│ @mentix/mcp-server           │                  │   reply_to_mention           │
│   │ HTTP 127.0.0.1:8765      │                  │ (no login needed)            │
│   ▼                          │                  └───────────────┬──────────────┘
│ mentix daemon                │                                  │ WebSocket or HTTP
│  - sanitize                  │      WebSocket                   ▼
│  - scope the slice           ├───────────────────────────────► relay (self-hosted)
│  - human preview step        │
│  - sign with Ed25519         │
│  - inbox for replies         │
└──────────────────────────────┘
```

| Component      | Package                  | Responsibility                                                                                                                                                      |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server     | `@mentix/mcp-server`     | Sender tools `mention_user` and `get_replies`, receiver tools `open_mention` and `reply_to_mention`. Reads the harness conversation when enabled.                   |
| Daemon         | `@mentix/cli`            | Sanitizes, builds the scoped slice, holds the mention for human approval, signs and sends it. Keeps an inbox of replies for `get_replies`, and shows notifications. |
| Relay          | `@mentix/relay-server`   | Routes mentions, mints invite links, delivers the slice and replies, and marks each reply with its link's access. Sanitizes again.                                  |
| Receiver CLI   | `@mentix/cli` (`attach`) | Opens an invite link, prints the slice, sends and receives replies.                                                                                                 |
| Shared library | `@mentix/common`         | Wire types, sanitizer, context slicer, signing, access levels. No I/O.                                                                                              |

On the sender's side, the MCP server never talks to the relay directly. The daemon is the single place that owns the approval step and the relay connection, which keeps the MCP adapter small and keeps the approval step impossible to skip from the harness side. The receiver tools are the exception: a receiver runs no daemon, so `open_mention` and `reply_to_mention` call the relay's HTTP API with the invite token.

## Message flow

### Sending a mention

1. The agent calls `mention_user` with a contact and a note. The session id is optional.
2. The MCP server sanitizes the note. If a history source is enabled, it reads the current conversation from the harness. It forwards both to the daemon (`POST /mention`).
3. The daemon sanitizes again, builds the scoped slice, and holds it as a pending mention.
4. The sender approves the preview, either at the daemon's interactive prompt or with `mentix approve <id>`.
5. The daemon signs a `MENTION_SEND` and sends it to the relay.
6. The relay verifies the signature, checks `slice_preview_approved`, sanitizes a third time, stores the session, and mints a one-time invite token.
7. The relay sends `MENTION_PUSH` to the recipient if they are connected, and always echoes it back to the sender with the real invite link.

### Viewing and replying

1. The receiver runs `mentix attach <invite-link>`. No login is required.
2. The relay resolves the session from the invite token and streams the slice as `SESSION_TRACE_STREAM` messages.
3. Either side can send `SESSION_REPLY`. The relay sanitizes it, appends it to the session, and forwards it as `SESSION_REPLY_PUSH` if the other side is connected.
4. A receiver's agent can do the same without a terminal: `open_mention` brings the shared conversation into the receiver's own agent session, and `reply_to_mention` answers. Both use the relay's HTTP API with the invite token.
5. The sender's daemon keeps incoming replies in an inbox. The agent reads them with `get_replies` (`GET /replies`), which can wait up to 60 seconds for one to arrive. Each reply is returned once.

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

Types are defined in `packages/common/src/types.ts`. A `SESSION_REPLY_PUSH` to the sender carries `access`: the access of the invite link the reply came through.

The relay also serves a small HTTP API for receivers' agents. The invite token is the credential, as on the WebSocket.

| Endpoint             | Body                                | Returns                                                        |
| -------------------- | ----------------------------------- | -------------------------------------------------------------- |
| `POST /invite/open`  | `{ invite_token }`                  | The owner, access level, note, and the session's messages      |
| `POST /invite/reply` | `{ invite_token, author, content }` | `{ sent: true, session_id }`. Delivered like a `SESSION_REPLY` |
| `GET /healthz`       |                                     | `{ status: "ok" }`                                             |

### Local daemon API

The daemon listens on `127.0.0.1` only (port 8765 by default). The MCP server and the CLI use it.

| Endpoint                         | Used by                      | Purpose                                                     |
| -------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `POST /mention`                  | MCP server, `mentix mention` | Holds a mention until it is approved                        |
| `GET /pending`                   | `mentix approve`             | Lists mentions waiting for approval                         |
| `POST /approve/:id`              | `mentix approve`             | Approves one. An optional `{ access }` overrides its access |
| `POST /reply`                    | `mentix reply`               | Sends a reply in a session you started                      |
| `GET /replies?session_id=&wait=` | `get_replies`                | Returns unread replies, each once. Waits up to 60 seconds   |

## Context sharing

Sharing is scoped by default: the last 3 turns, without the system prompt. A notice is added at the top of the slice so the receiver knows it is partial. Full history is shared only when the caller passes `share_mode: "full"`, and it still goes through the preview step.

### Where the history comes from

Reading the conversation is opt-in, per harness. Without a history source, the share is the note the agent passed to `mention_user`.

| Source | Setting                        | How it works                                                                                                                                                                                      |
| ------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hermes | `MENTIX_HISTORY_SOURCE=hermes` | Opens `$HERMES_HOME/state.db` (default `~/.hermes/state.db`) read-only. Reads the session named by `harness_session_id`, or the most recent one. User and assistant text only. Needs Node 22.13+. |

The agent can pass its own session ID as `harness_session_id`. Hermes puts it in the system prompt when started with `hermes chat --pass-session-id`, and Mentix then reads that exact session. Without it, or when the ID is not in the database, Mentix takes the session with the most recent message, which can be the wrong one when several Hermes sessions are running. Archived and hidden sessions are never picked as the most recent one. The preview names the session that was picked and how.

Tool calls and tool output are never read. Each message is cut at 4,000 characters, and a full share is capped at 100 messages.

## Access

The sender decides what the receiver may do, like sharing permissions on a document.

| Access           | The receiver                                                                  | The sender's agent                                                                               |
| ---------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `copy` (default) | Gets their own copy. Works on it in their own agent session (`open_mention`). | Sees their replies as comments from another person, to ask the user about before acting on.      |
| `edit`           | Works in the sender's session. Their messages are requests to it.             | May carry out their requests as it would the user's, within the harness's normal approval rules. |

Access belongs to each invite link, not to the session. The relay marks every reply with the access of the link it came through, so a later edit invite on the same session never upgrades an earlier copy link.

The access level is set by the human sender. `mentix config set access copy|edit` sets the default. The preview shows the access for each mention, and the sender can change it at approval (type `edit` or `copy` at the prompt, or `mentix approve --access edit`). `mention_user` has no access parameter, so the agent cannot grant edit access by itself.

In 0.2, an edit-access message reaches the sender's agent when the agent calls `get_replies`. Delivering it straight into the sender's Hermes session, without waiting for the agent to ask, is planned (see Roadmap). The protocol already carries the access level, so that change does not affect the wire format.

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
4. **Replies are comments, unless the sender grants edit access.** A reply is appended text and never runs anything by itself. The sender's agent sees it only when it calls `get_replies`, wrapped and labeled with the receiver's name and access level. With copy access, the agent treats it as information and asks the user before acting on a request in it. With edit access, the agent may act on it as on the user's own requests, under the harness's approval rules.
5. **Replies skip the preview.** The preview gates the decision to share. Once a session is open, requiring approval for every reply would make conversation impractical. Sanitization still applies.
6. **Only a person grants edit access.** Copy is the default. Edit access comes from the sender's setting or their choice at approval, is shown in the preview, and can never be requested by the agent through a tool.

## Roadmap

Planned work, roughly in priority order:

1. **Relay-side identity verification.** Verify the GitHub token on `CLIENT_AUTH` instead of trusting the reported username. Required before running a shared public relay.
2. **Direct delivery into Hermes sessions.** Through the Hermes gateway: an edit-access message goes straight into the sender's session, and clicking a copy-access notification opens a new session on the receiver's side with the shared context.
3. **Persistent relay storage.** Replace the in-memory store (`packages/relay-server/src/store.ts` is the only file that needs to change).
4. **More harnesses.** Codex, Claude Code, and other MCP clients. The tool is harness-agnostic; each harness needs testing for config, notifications, and user discovery.
5. **Contact discovery.** Autocomplete from GitHub followers, org members, and repository contributors.
6. **Offline delivery.** Email or IM fallback when the recipient is not connected.
7. **History from more harnesses.** Hermes is supported. Codex stores sessions under `~/.codex/sessions/`, but compaction, forks, and subagent copies make correct reconstruction non-trivial. A harness that passes its session id to MCP servers would remove the "most recent session" guess.
8. **Richer collaboration.** Live co-editing, multiple viewers per session, and integration with meetings and task tracking.
9. **Optional end-to-end encryption** for teams that do not need relay-side sanitization.
