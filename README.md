# Mentix

[![CI](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml/badge.svg)](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@mentix/cli.svg)](https://www.npmjs.com/package/@mentix/cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

_[中文](./README.zh-CN.md)_

**Pull a real person into your running AI agent session — no copy-paste, no re-explaining context.**

Mentix lets you `@mention` someone from inside an AI agent conversation. They get a notification, open a link, and see what you've been working on — without you having to export anything or repeat yourself.

## The problem

Most of us already collaborate through AI agents, but the handoff between people is still manual: generate something, download it, send it to a teammate, have them paste it into their own session and ask you to re-explain what's going on. The agent never actually connects the two of you — it just sits in the middle while you do the connecting by hand.

Mentix tries to close that gap. Instead of exporting and re-explaining, you mention someone by name, they get pinged, and they land directly in the shared context.

## What's working today

The current release is intentionally narrow: one agent harness, one core loop, done properly.

- **Four MCP tools** — the sender's agent invites a person with `mention_user` and reads the answers with `get_replies`. The receiver's agent brings a shared conversation into its own session with `open_mention` and answers with `reply_to_mention`. Tested with [Hermes Agent](https://github.com/NousResearch/hermes-agent). They should work with any standard MCP stdio client.
- **Real conversation context** — with Hermes, a mention carries the recent turns of the conversation you are in. Mentix finds it by its session ID and reads it from Hermes's own session store, read-only. Tool calls and tool output are left out.
- **You choose their access** — like sharing a document: they get their own copy (the default), or they can work in your session. You set it for each invite link. Your agent cannot.
- **Replies come back to the agent** — your agent reads the answer with `get_replies` and continues the work. Each reply is labeled with its author and the access of their link. With copy access, the agent treats a reply as a comment and asks you before acting on it.
- **No account for the receiver** — an invite link is enough to view and reply. Only the sender signs in (GitHub OAuth Device Flow).
- **Scoped by default** — only the last few turns are shared unless you ask for more, and nothing goes out until you approve a preview.
- **Sanitization at every hop** — API keys, tokens and local file paths are redacted before anything leaves your machine, and again on the relay.

Version 0.2 was tested end to end with a real Hermes Agent: one session mentioned a person, a second Hermes session opened the link and replied, and the first agent read the reply and carried on. Version 0.1 was also tested with a real GitHub login and two separate machines.

## What's planned

- **Verified identity on the relay**, so a shared public relay becomes safe to run.
- **Direct delivery into Hermes** — an edit-access message goes straight into your session, and clicking a notification opens a new session with the shared context.
- **More harnesses** — Codex, Claude Code, and other MCP clients, including reading their conversation history.
- **Persistent relay storage**, so restarting the relay keeps open sessions.
- **Richer collaboration** — live co-editing, offline delivery by email or IM, and hooks into meetings and task tracking.

The full roadmap is in [docs/architecture.md](./docs/architecture.md#roadmap).

## Status

Early and changing quickly. Before you rely on it, note the limitations in 0.2:

- There is no public relay yet. `mentix relay` starts one on your machine. To share it with others, see the [self-hosting guide](./docs/self-hosting.md).
- The relay trusts the identity a client reports. Run it only on a network you trust. See [SECURITY.md](./SECURITY.md).
- Relay storage is in memory, so restarting it drops open sessions.
- A reply that reaches your agent is text from another person, and it can try to steer the agent. Keep your harness's approval prompts on, and grant edit access only to people you would let use your terminal.

## Try it in two minutes

You need Node.js 20 or later. You don't need an agent or a GitHub account. You play both people on one machine, in three terminals. The commands are for macOS, Linux, and WSL.

```bash
npm install -g @mentix/cli
```

**Terminal 1: start a relay.**

```bash
mentix relay
```

**Terminal 2: Alice signs in with a test identity and starts her daemon.** `MENTIX_HOME` keeps this test identity apart from any real login.

```bash
export MENTIX_HOME=/tmp/mentix-alice
mentix login --dev --name alice
mentix daemon start
```

**Terminal 3: Alice mentions Bob.** Her agent makes this same call through MCP.

```bash
mentix mention bob "Can you review the rollout plan before 3pm?"
```

Terminal 2 shows exactly what will be shared and Bob's access, then asks for approval. Type `y` to send it with copy access, or `edit` to give Bob edit access. Terminal 3 prints the session id and the invite link.

**Terminal 3: Bob opens the link.** He has no account.

```bash
mentix attach "<invite-link>" --name bob
```

Type a reply and press Enter. It appears in Alice's daemon in terminal 2. Alice answers with `mentix reply <session-id> "..."`.

## Getting started

Requires Node.js 20 or later.

**1. Run a relay** once, for you and the people you'll invite. `mentix relay` on any machine they can reach is enough. Trying it with colleagues on the same network? Follow the [local network quick start](./docs/self-hosting.md#quick-start-on-a-local-network). Everyone then points at it:

```bash
export MENTIX_RELAY_URL=wss://relay.example.com/ws
```

**2. Sender: install, sign in, start the daemon.**

```bash
npm install -g @mentix/cli
mentix login            # GitHub Device Flow; use --dev for a local test identity
mentix daemon start     # keep this running in its own terminal
```

**3. Sender: connect your agent.** For [Hermes Agent](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp), add this to its MCP config:

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_HISTORY_SOURCE: 'hermes'
```

`MENTIX_HISTORY_SOURCE: hermes` shares the recent turns of your Hermes conversation. It needs Node.js 22.13 or later. Leave it out to share only the note your agent writes. Start Hermes with `hermes chat --pass-session-id` so the agent knows its session ID and Mentix shares that exact conversation. Without it, Mentix shares the most recent session.

Any harness with a standard stdio MCP client should work the same way, without the history option. Check its docs for the exact config keys.

**4. Mention someone.** Ask your agent to mention a person, for example: _"Ask octocat to review this plan, and wait for the answer."_ The daemon shows a preview of exactly what will be shared and waits for your approval. If they are online they get a notification. If not, you get an invite link to send them.

The preview also shows their **access**, like sharing a document:

- `copy` (default): they get their own copy and work on it in their own agent. Their replies reach your agent as comments.
- `edit`: they work in your session. Your agent may act on their messages, within your harness's approval rules. Grant it only to people you would let use your terminal.

Set your default with `mentix config set access copy` or `edit`. To change it for one mention, type `edit` or `copy` at the approval prompt, or run `mentix approve --access edit`. Your agent cannot choose it.

**5. Receiver: open the link.** No account needed. From a terminal:

```bash
npm install -g @mentix/cli
mentix attach "<invite-link>" --name Bob
```

Type a reply and press Enter.

Or from their own agent, if it has the Mentix MCP server. A receiver needs no daemon, only the relay address and a display name:

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_RELAY_URL: 'wss://relay.example.com/ws'
      MENTIX_DISPLAY_NAME: 'bob'
```

Then they tell their agent: _"Open this Mentix link: mentix://..."_. The agent brings the shared conversation into its own session with `open_mention`, and answers with `reply_to_mention`.

**6. Sender: read the answer.** Your agent reads replies with `get_replies` and carries on. You can also answer by hand with `mentix reply <session-id> "..."`.

## Documentation

- [Architecture](./docs/architecture.md) — components, protocol, design invariants, roadmap
- [Self-hosting](./docs/self-hosting.md) — running a relay, configuration reference
- [Security policy](./SECURITY.md) — security model, known limitations, reporting
- [Contributing](./CONTRIBUTING.md) — development setup and pull request guidelines
- [Changelog](./CHANGELOG.md)

## Contributing

If any of this sounds interesting — a new harness integration, verified identity on the relay, persistent storage, or just trying it and telling us what broke — issues and pull requests are welcome. This is early enough that direction-setting conversations are as useful as code. Start with [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)
