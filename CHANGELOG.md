# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is `0.x`, minor releases may include breaking changes.

## [Unreleased]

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

[Unreleased]: https://github.com/CharlesChan1996/mentix/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/CharlesChan1996/mentix/releases/tag/v0.1.0
