# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is `0.x`, minor releases may include breaking changes.

## [Unreleased]

### Changed

- The READMEs invite readers to try the plugin, open issues, star the repository and fork it.

### Fixed

- The install steps in the READMEs. The DSH Desktop app manages its own profile, so `dsh plugin --profile desktop ...` does not work there. Desktop users install from the Plugins page, with the package name or with the release address. The command line steps are for `dsh web`. The npm page of 0.2.3 still shows the old steps. The next release updates it.

## [0.2.3] - 2026-12-04

Mentix now ships as a plugin for DeepSeek Harness (DSH). The repository is organised for a server and several harness plugins, which is the shape 0.3 will use.

### Added

- `@mentix/dsh`, the DSH plugin, in `plugins/dsh`. Share a session through a link from the Mentix bar above the message box. The guest opens a chat page with no install and no account. Two access levels: read and comment, or two-way with the agent. Several guests can join one conversation on one timeline. See [`plugins/dsh/CHANGELOG.md`](./plugins/dsh/CHANGELOG.md) for the details.
- A release file, `mentix-dsh-0.2.3.tgz`, on the GitHub release, so the plugin can be installed without npm.
- `plugins/README.md`, which describes what a plugin does and how to add one.
- A CI job that packs the plugin and checks the file list.

### Changed

- The README leads with the DSH plugin, explains how to install and use it, and sets out the plan for Mentix 0.3 (a server and plugins).
- `docs/architecture.md` describes the plugin as it is today, the 0.3 design, and the repository layout.
- `SECURITY.md` and `CONTRIBUTING.md` describe the plugin.
- The workspace covers `packages/*` and `plugins/*`.
- CI runs on Node 22 and 24. Node 20 reached end of life on 2026-04-30.
- Node 22 or later is required.

### Removed

- The 0.2 packages `@mentix/cli`, `@mentix/mcp-server` and `@mentix/relay-server` were removed from `main`, together with their documentation. They remain on npm at 0.2.0 and are deprecated there. Their source is at the [`v0.2.0` tag](https://github.com/CharlesChan1996/mentix/tree/v0.2.0).

## [0.2.0] - 2026-12-03

### Added

- Mentions from Hermes Agent carry the real conversation. Set `MENTIX_HISTORY_SOURCE=hermes` in the MCP server config. The recent turns are read from Hermes's session database, read-only, and go through the same scoping, sanitizing, and preview as before.
- Access levels for a mention, like sharing permissions on a document. `copy` (the default) gives the receiver their own copy, and their replies are comments. `edit` lets them work in the sender's session, and the sender's agent may act on their messages. Set the default with `mentix config set access`, and change it per mention at approval. The agent cannot choose it. Access belongs to each invite link, and the relay marks every reply with it, so a later edit invite on the same session never upgrades an earlier copy link.
- `open_mention` and `reply_to_mention` MCP tools for receivers. Give your agent a `mentix://` link and it brings the shared conversation into your own session. The relay serves them over a new HTTP API, `POST /invite/open` and `POST /invite/reply`.
- `mention_user` takes an optional `harness_session_id`. With `hermes chat --pass-session-id`, the agent knows its session ID and Mentix shares that exact session instead of the most recent one.
- `get_replies` MCP tool. The agent reads the replies to its mentions and can continue the work. It can wait up to 60 seconds for a reply to arrive.
- `mentix relay` starts a relay on the current machine. The relay is now published to npm as `@mentix/relay-server`, and `npx @mentix/relay-server` runs it on its own.
- `mentix mention <contact> <message>` sends a mention by hand, without an agent. It goes through the same preview step.
- `mentix login --dev --name <name>` sets the name of a test identity.
- `MENTIX_HOME` stores the identity in a separate folder.
- `mentix approve` with no id approves the only pending mention, and shows its preview first.
- A two-minute walkthrough on one machine in the README.

### Changed

- `mention_user` no longer requires `session_id`. When it is left out, one is created and returned.
- A receiver sees the sender's note first, then the shared conversation, labeled by who wrote each message.
- The daemon's approval prompt shows the shared messages as plain text instead of JSON.
- The note at the top of a shared slice is now in English.
- Messages longer than 4,000 characters are cut in the share, and the cut is marked.
- The preview, and the agent's tool result, name the Hermes session that was shared and how it was found.
- Archived and hidden Hermes sessions are never picked as the most recent conversation.

### Fixed

- The sanitizer now catches `sk-proj-`, `sk-ant-`, and other current API key formats, and GitHub fine-grained tokens (`github_pat_`). Words such as `task-management` are left alone.
- Approving a mention that was already approved from another terminal no longer crashes the daemon.
- `mentix attach --reply` printed "reply sent" before the shared messages.
- A receiver's replies were shown under the sender's name when the session was opened again. Each message now keeps its author.

### Security

- Replies can now reach the sender's agent, and with edit access the agent may act on them. An agent sees a reply only when it calls `get_replies`, and the reply is marked as written by another person. See the updated design invariants in `docs/architecture.md`.

## [0.1.0] - 2026-12-03

First public release.

### Added

- `mention_user` MCP tool (stdio), tested with Hermes Agent.
- `mentix` CLI: `login` (GitHub OAuth Device Flow, or `--dev` for local testing), `daemon start`, `approve`, `attach`, `reply`, `whoami`.
- Local daemon with a mandatory human preview step before the first share.
- Scoped-by-default context sharing (last 3 turns, no system prompt).
- Two-way replies between sender and receiver after a session is opened.
- Regex-based sanitization of keys, tokens, and home paths, on the sender's machine and on the relay.
- Ed25519 signing of client messages.
- Self-hostable relay server with one-time invite links (30-minute expiry).
- Receivers can view and reply without an account.

### Known limitations

- The relay trusts client-reported identity. See `SECURITY.md`.
- Relay storage is in memory.
- A mention carries the message text passed to the tool, not the harness's full session history.

[Unreleased]: https://github.com/CharlesChan1996/mentix/compare/v0.2.3...HEAD
[0.2.3]: https://github.com/CharlesChan1996/mentix/compare/v0.2.0...v0.2.3
[0.2.0]: https://github.com/CharlesChan1996/mentix/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/CharlesChan1996/mentix/releases/tag/v0.1.0
