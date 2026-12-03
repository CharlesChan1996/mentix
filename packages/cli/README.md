# @mentix/cli

The `mentix` command line tool and local daemon. Part of [Mentix](https://github.com/CharlesChan1996/mentix).

```bash
npm install -g @mentix/cli
```

| Command                         | Purpose                                                                   |
| ------------------------------- | ------------------------------------------------------------------------- |
| `mentix login`                  | Sign in with GitHub (Device Flow). `--dev` creates a local test identity. |
| `mentix whoami`                 | Show the current identity.                                                |
| `mentix daemon start`           | Run the local daemon that connects your agent to the relay.               |
| `mentix approve <id>`           | Approve a pending mention after reviewing its preview.                    |
| `mentix attach <link>`          | Open an invite link. No login needed. `--name` sets your display name.    |
| `mentix reply <session> <text>` | Reply in a session you started.                                           |

Set `MENTIX_RELAY_URL` to your relay. See the [self-hosting guide](https://github.com/CharlesChan1996/mentix/blob/main/docs/self-hosting.md).

License: MIT
