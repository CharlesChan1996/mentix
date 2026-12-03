# @mentix/cli

The `mentix` command line tool and local daemon. Part of [Mentix](https://github.com/CharlesChan1996/mentix).

```bash
npm install -g @mentix/cli
```

| Command                            | Purpose                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| `mentix login`                     | Sign in with GitHub (Device Flow). `--dev --name alice` creates a local test identity.           |
| `mentix whoami`                    | Show the current identity.                                                                       |
| `mentix config get`                | Show your settings.                                                                              |
| `mentix config set access <level>` | Default access for your mentions: `copy` (their own copy) or `edit` (they work in your session). |
| `mentix relay`                     | Run a relay on this machine. One relay can serve a whole team.                                   |
| `mentix daemon start`              | Run the local daemon that connects your agent to the relay.                                      |
| `mentix mention <who> <text>`      | Mention someone by hand. Your agent makes the same call through MCP. `--access` sets the access. |
| `mentix approve [id]`              | Approve a pending mention after reviewing its preview. `--access` changes the access.            |
| `mentix attach <link>`             | Open an invite link. No login needed. `--name` sets your display name.                           |
| `mentix reply <session> <text>`    | Reply in a session you started.                                                                  |

Set `MENTIX_RELAY_URL` to your relay. See the [self-hosting guide](https://github.com/CharlesChan1996/mentix/blob/main/docs/self-hosting.md).

License: MIT
