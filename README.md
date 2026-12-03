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

- **`mention_user` MCP tool** — works with [Hermes Agent](https://github.com/NousResearch/hermes-agent) out of the box. The tool has no Hermes-specific code, so it should work with any standard MCP stdio client.
- **Invite-link based mentions** — the receiver doesn't need an account to view what was shared. Only the sender signs in (GitHub OAuth Device Flow).
- **Scoped by default** — only the last few turns are shared unless you ask for more, and nothing goes out until you approve a preview.
- **Two-way replies** — once a session is open, both sides can go back and forth.
- **Sanitization at every hop** — API keys, tokens and local file paths are redacted before anything leaves your machine, and again on the relay.

All of this has been tested end to end: a real Hermes Agent install calling the tool on its own, a real GitHub login, and two independent machines standing in for sender and receiver.

## What's planned

- **Verified identity on the relay**, so a shared public relay becomes safe to run.
- **More harnesses** — Codex, Claude Code, and other MCP clients.
- **Reading an agent's full session history**, instead of only the message passed to the tool.
- **Richer collaboration** — live co-editing, offline delivery by email or IM, and hooks into meetings and task tracking.

The full roadmap is in [docs/architecture.md](./docs/architecture.md#roadmap).

## Status

Early and changing quickly. Before you rely on it, note the limitations in 0.1:

- There is no public relay yet. You run your own: see the [self-hosting guide](./docs/self-hosting.md).
- The relay trusts the identity a client reports. Run it only on a network you trust. See [SECURITY.md](./SECURITY.md).
- Relay storage is in memory, so restarting it drops open sessions.

## Getting started

Requires Node.js 20 or later.

**1. Run a relay** once, for you and the people you'll invite. Trying it with colleagues on the same network? Follow the [local network quick start](./docs/self-hosting.md#quick-start-on-a-local-network). Everyone then points at it:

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
```

Any harness with a standard stdio MCP client should work the same way. Check its docs for the exact config keys.

**4. Mention someone.** Ask your agent to mention a person. The daemon shows a preview of exactly what will be shared and waits for your approval. You then get an invite link to send them.

**5. Receiver: open the link.** No account needed:

```bash
npm install -g @mentix/cli
mentix attach "<invite-link>" --name Bob
```

Type a reply and press Enter. The sender sees it in their daemon and can answer with `mentix reply <session-id> "..."`.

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
