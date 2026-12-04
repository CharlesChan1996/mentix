# Plugins

One folder per agent harness. Each folder is an npm package named `@mentix/<harness>`.

| Folder    | Package       | Harness                                  | State           |
| --------- | ------------- | ---------------------------------------- | --------------- |
| `dsh/`    | `@mentix/dsh` | DeepSeek Harness                         | shipped (0.2.3) |
| `hermes/` | planned       | Hermes Agent                             | planned         |
| `mcp/`    | planned       | Claude Code, Codex and other MCP clients | planned         |

## What a plugin does

A plugin does four things for its harness. The server and the other plugins do the rest.

1. Read the current session and build a snapshot (`mentix.snapshot/v1`).
2. Import a received snapshot as a session in the harness.
3. The interface: `@` completion for contacts, the share card, a panel, notifications.
4. In two-way mode, pass a guest's message into the running session and send the agent's answers back.

Today the DSH plugin also carries its own small web server for the invite page. In 0.3 that part moves to `packages/server`. See [docs/architecture.md](../docs/architecture.md).

## Adding a plugin

1. Open an issue first, so we agree on the approach.
2. Create `plugins/<harness>` with a `package.json`: name `@mentix/<harness>`, MIT license, `repository.directory`.
3. Write a `README.md` with install steps and usage.
4. Put tests in `test/` and add a `test` script. CI runs `pnpm test`.
5. Add a row to the table above and to the layout table in the root README.
