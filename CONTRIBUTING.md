# Contributing to Mentix

Thanks for your interest. Mentix is early, so issues that question the direction are as welcome as pull requests.

## Ways to help

- Try it with your agent harness and report what broke.
- Add or test an integration for another MCP-capable harness (Codex, Claude Code, and others).
- Work on an item from the roadmap in [`docs/architecture.md`](./docs/architecture.md#roadmap).
- Improve the docs, especially setup on platforms we haven't tested.

For anything larger than a small fix, please open an issue first so we can agree on the approach before you write the code.

## Development setup

Requirements: Node.js 20 or later (22 recommended, see `.nvmrc`) and pnpm 10 (run `corepack enable` to get the version pinned in `package.json`).

```bash
git clone https://github.com/CharlesChan1996/mentix.git
cd mentix
pnpm install
pnpm build
pnpm test
```

To run the full loop locally, follow [Try it in two minutes](./README.md#try-it-in-two-minutes) with `node packages/cli/dist/bin.js` in place of `mentix`. `mentix login --dev` skips GitHub OAuth for local testing.

## Repository layout

| Package                 | Purpose                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `packages/common`       | Wire types, sanitizer, context slicer, Ed25519 signing, access levels. No I/O.                            |
| `packages/mcp-server`   | The four MCP tools (stdio). Sender tools forward to the daemon. Receiver tools call the relay's HTTP API. |
| `packages/cli`          | The `mentix` CLI and the local daemon. Owns the human preview step and the access setting.                |
| `packages/relay-server` | The relay: routing, invite links, reply delivery. `mentix relay` runs it.                                 |

## Before you open a pull request

```bash
pnpm build
pnpm test
pnpm lint
pnpm format:check
```

CI runs the same commands on Node 20 and 22.

- Keep pull requests focused on one change.
- Add or update tests for logic in `packages/common` and `packages/mcp-server`.
- Add an entry to `CHANGELOG.md` under "Unreleased".
- Use [Conventional Commits](https://www.conventionalcommits.org/) style for commit messages, for example `feat(cli): add --name to attach` or `fix(relay): reject expired invite tokens`.

## Design invariants

These are deliberate and protect the people on both ends of a mention. A change that weakens one needs an issue and a discussion first:

1. Nothing is shared until the sender has seen a preview and approved it.
2. Sharing is scoped by default. Full history only when the sender explicitly asks.
3. Content is sanitized by the MCP server and the daemon on the sender's machine, and again on the relay.
4. A reply is appended text that never runs anything by itself. An agent sees it only through `get_replies`, labeled with its author and its link's access.
5. Replies skip the preview, and are still sanitized.
6. Only a person grants edit access. The agent can never request it through a tool.

Details are in [`docs/architecture.md`](./docs/architecture.md#design-invariants).

## Code of conduct

This project follows the [Code of Conduct](./CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](./LICENSE).
