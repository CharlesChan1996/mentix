# Contributing to Mentix

Thanks for your interest. Mentix is early, so issues that question the direction are as welcome as pull requests.

## Ways to help

- Try the DSH plugin and report what broke, especially on macOS and Linux.
- Build or test a plugin for another harness. Hermes Agent comes next, then MCP clients such as Claude Code and Codex.
- Work on an item from the roadmap in [`docs/architecture.md`](./docs/architecture.md#mentix-03-a-server-and-plugins).
- Improve the docs, especially setup on platforms we haven't tested.

For anything larger than a small fix, please open an issue first so we can agree on the approach before you write the code.

## Development setup

Requirements: Node.js 22 or later (see `.nvmrc`) and pnpm 10 (run `corepack enable` to get the version pinned in `package.json`).

```bash
git clone https://github.com/CharlesChan1996/mentix.git
cd mentix
pnpm install
pnpm build
pnpm test
```

To try the DSH plugin from your checkout, link it into a profile and restart DSH:

```bash
npx @deepseek-ai/dsh plugin --profile desktop add ./plugins/dsh
```

## Repository layout

| Path              | Purpose                                                                        |
| ----------------- | ------------------------------------------------------------------------------ |
| `plugins/dsh`     | `@mentix/dsh`, the DeepSeek Harness plugin, with its own invite page server.   |
| `packages/common` | Wire types, sanitizer, context slicer, Ed25519 signing, access levels. No I/O. |
| `plugins/*`       | One folder per agent harness. See [`plugins/README.md`](./plugins/README.md).  |
| `packages/server` | Planned for 0.3: the Mentix server.                                            |
| `packages/client` | Planned for 0.3: the SDK that plugins use to talk to the server.               |

The 0.2 packages (`cli`, `mcp-server`, `relay-server`) were removed from `main`. Their source is at the `v0.2.0` tag.

## Before you open a pull request

```bash
pnpm build
pnpm test
pnpm lint
pnpm format:check
```

CI runs the same commands on Node 22 and 24.

- Keep pull requests focused on one change.
- Add or update tests. The DSH plugin has unit, page and host tests in `plugins/dsh/test`.
- Add an entry to `CHANGELOG.md` under "Unreleased".
- Use [Conventional Commits](https://www.conventionalcommits.org/) style for commit messages, for example `feat(dsh): show the guest's name in the panel` or `fix(dsh): reject expired links`.

## Design invariants

These are deliberate and protect the people on both ends of a share. A change that weakens one needs an issue and a discussion first:

1. Nothing is shared until the host has seen a preview and confirmed. The agent cannot confirm.
2. Sharing is scoped by default: the last 3 turns, user and assistant text only.
3. Secrets and home folder paths are removed from shared text, from guest replies, and from messages passed to the agent.
4. A guest message never runs anything by itself. When it reaches the agent, it is marked as coming from a real person.
5. Only the host grants two-way access.
6. Every share has its own random token, and ending a share disables the link at once.

Details are in [`docs/architecture.md`](./docs/architecture.md#design-invariants).

## Code of conduct

This project follows the [Code of Conduct](./CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](./LICENSE).
