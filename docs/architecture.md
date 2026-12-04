# Architecture

This page describes how Mentix works today (the DSH plugin, 0.2.x), what the next version looks like (0.3), and how the repository is laid out so that the next version fits without a move.

## Today: the DSH plugin (0.2.x)

One package, `@mentix/dsh` (`plugins/dsh`). The server part and the plugin part are one piece.

```
 DSH host process                                         guest's browser
┌───────────────────────────────────────────────┐          ┌──────────────────┐
│ @mentix/dsh (host half)                        │          │ invite page      │
│   agent tools   share_to_friend                │  http    │ (guest.html)     │
│                 mentix_threads                 │◄────────►│ chat view,       │
│   share store   ~/.mentix/shares.json          │  one     │ Markdown, theme  │
│   invite server 0.0.0.0:18765  /i/<token>      │  link    └──────────────────┘
│   agent bridge  agent.followup, session/event  │  per
│   panel API     /api/mentix/*  (Connection)    │  person
└───────────────▲───────────────────────────────┘
                │ Connection fetch routes (works on Desktop and web)
┌───────────────┴───────────────┐
│ @mentix/dsh (client half)      │
│   the Mentix bar above the     │
│   message box (client.js)      │
└────────────────────────────────┘
```

**Host half** (`index.js`, `store.js`, `protocol.js`, `guest-server.js`)

- Registers two agent tools. `share_to_friend` prepares a share. `mentix_threads` lets the agent read what guests wrote.
- Builds the snapshot of the last turns from the session event log. It keeps only text that a person typed and text the model wrote. It removes secrets and home folder paths (`protocol.js`).
- Keeps every share as a JSON record in `~/.mentix/shares.json` (`store.js`).
- Runs a small HTTP server for the invite page (`guest-server.js`). It tries `guestPort` (18765) and the next nine ports.
- Passes a guest's message to the agent with `agent.followup`, marked as coming from a real person. Listens to `session/event` and copies the agent's answers and the host's messages to the shared timeline.
- Answers the panel through exact routes on Connection's fetch channel, so the panel works in DSH Desktop and in the web version. Only the owner's page can call them.

**Client half** (`client.js`)

- Adds the Mentix bar to the `conversation.input.dock` slot. It shows pending shares with a preview, the access choice, the link, the thread, and the buttons to confirm, reply, ask the agent, and end the share.

**Invite page** (`guest.html`)

- One file, no external requests. It polls `/api/thread` and posts to `/api/reply`. It renders Markdown and code blocks with a small renderer that escapes everything first.

### Shared timeline

All active shares of one session form one conversation. A message from a guest, the agent's answers and the host's messages are written to the timeline of every share in that session. Each guest's page shows their own messages on the right and other guests' messages with a name and a different colour. A guest message carries the id of the share it came from, and the page never receives that id.

### Design invariants

These protect the people on both ends. A change that weakens one needs an issue and a discussion first.

1. Nothing is shared until the host has seen a preview and confirmed. The agent cannot confirm.
2. Sharing is scoped by default: the last 3 turns, user and assistant text only.
3. Secrets and home folder paths are removed from shared text, from guest replies, and from messages passed to the agent.
4. A guest can read and write messages. A guest message never runs anything by itself. When it reaches the agent, it is marked as coming from a real person, and the agent is told to ask the host before running commands.
5. Only the host grants two-way access, in the panel.
6. Every share has its own random token. Ending a share disables the link at once.

## Mentix 0.3: a server and plugins

0.3 pulls the server part out of the plugin. Users install two things: the Mentix server once per network, and a plugin on each computer.

```
 harness plugin (DSH, Hermes, MCP)   ← the interface of one harness
        │  @mentix/client
        ▼
 Mentix server  (one per network)    ← people, contacts, shared timelines, inbox, invite pages
        ▲
        │  http
 guest's browser
```

**Mentix server** (`packages/server`)

- Starts with one command. Listens on one fixed, uncommon port, so it does not collide with other applications. Announces itself on the local network.
- Identity is a key pair made on first use, plus a name that is unique on that server. No account at a third party.
- Keeps the people directory with presence, contacts, shared timelines, the inbox for people who are offline, and the invite pages. Data lives in SQLite.
- Knows nothing about any harness. It handles people, snapshots and messages.

**Client SDK** (`packages/client`)

- Finds the server (remembered address, local network announcement, scan, or a typed address), keeps the connection, and sends requests. Every plugin uses it.

**Harness plugins** (`plugins/*`)

Each plugin does four things for its harness and nothing else:

1. Read the current session and build a snapshot.
2. Import a received snapshot as a session in the harness.
3. The interface: `@` completion for contacts, the share card, a panel, notifications.
4. In two-way mode, pass a guest's message into the running session and send the agent's answers back.

**Snapshot.** A snapshot (`mentix.snapshot/v1`) holds user and assistant text with the author of each message and the names of the tools used. It holds no system prompt, no tool arguments and no tool output. Every plugin exports and imports the same format, so a conversation can move between harnesses.

**Order of work.** DSH plugin first. Hermes Agent next. Claude Code and Codex through an MCP plugin after that. A service on the public internet comes after the local network version works.

## Repository layout

```
mentix/
├─ plugins/                one folder per harness
│  ├─ dsh/                 @mentix/dsh           shipped (0.2.3)
│  ├─ hermes/              planned
│  └─ mcp/                 planned (Claude Code, Codex, other MCP clients)
├─ packages/               code that does not belong to one harness
│  ├─ common/              @mentix/common        shipped
│  ├─ server/              @mentix/server        planned (0.3)
│  └─ client/              @mentix/client        planned (0.3)
└─ docs/
```

Rules for the layout:

- A harness plugin lives in `plugins/<harness>` and is published as `@mentix/<harness>`. It depends on `@mentix/client` and `@mentix/common`. It never imports from another plugin.
- Code that two plugins need goes into `packages/common` or `packages/client`.
- `packages/server` does not import anything from `plugins/*`.
- The version of the repository follows the product. A release tag `vX.Y.Z` covers every package published in it.
- The 0.2 line (`@mentix/cli`, `@mentix/mcp-server`, `@mentix/relay-server`) is kept at the `v0.2.0` tag.
