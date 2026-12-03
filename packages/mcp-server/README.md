# @mentix/mcp-server

An MCP server (stdio) that lets an AI agent bring a real person into the conversation, and open conversations others share with you. Part of [Mentix](https://github.com/CharlesChan1996/mentix).

| Tool               | Side     | What it does                                                                                 |
| ------------------ | -------- | -------------------------------------------------------------------------------------------- |
| `mention_user`     | sender   | Invites a person. They get a notification and a link to the recent part of the conversation. |
| `get_replies`      | sender   | Reads their replies. Can wait up to 60 seconds. Labeled with the access you gave them.       |
| `open_mention`     | receiver | Opens a `mentix://` link and brings the shared conversation into this session.               |
| `reply_to_mention` | receiver | Answers the person who shared it.                                                            |

Every mention is held by the local daemon until you approve a preview, and the access level (`copy` or `edit`) is your choice, never the agent's. Senders run `mentix daemon start` from [`@mentix/cli`](https://www.npmjs.com/package/@mentix/cli) first. Receivers need no daemon.

Example for Hermes Agent (`config.yaml`):

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_HISTORY_SOURCE: 'hermes'
      MENTIX_RELAY_URL: 'ws://192.168.1.20:8766/ws'
      MENTIX_DISPLAY_NAME: 'alice'
```

| Variable                | Purpose                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `MENTIX_HISTORY_SOURCE` | `hermes` shares the recent Hermes conversation, read-only. Needs Node.js 22.13 or later. |
| `MENTIX_RELAY_URL`      | The relay. Used by the receiver tools. Default `ws://127.0.0.1:8766/ws`.                 |
| `MENTIX_DISPLAY_NAME`   | The name your replies are signed with. Default `Guest`.                                  |

Start Hermes with `hermes chat --pass-session-id`. The agent then passes its session ID to `mention_user`, and that exact session is shared. Without it, the most recent session is shared.

License: MIT
