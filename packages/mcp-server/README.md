# @mentix/mcp-server

An MCP server (stdio) that gives an AI agent the `mention_user` tool. Part of [Mentix](https://github.com/CharlesChan1996/mentix).

It forwards each call to the local Mentix daemon, which holds the mention until you approve a preview. Run `mentix daemon start` from [`@mentix/cli`](https://www.npmjs.com/package/@mentix/cli) first.

Example for Hermes Agent (`config.yaml`):

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
```

License: MIT
