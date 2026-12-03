# Self-hosting the relay

Mentix 0.2 does not run a public relay. To mention someone, you and the people you invite connect to a relay you run yourself.

> **Read this first.** In 0.2 the relay trusts the username a client reports when it connects (see [`SECURITY.md`](../SECURITY.md)). Run a relay only on a network you trust, for people you trust.

## Requirements

- Node.js 20 or later (22 recommended)
- pnpm 10, only if you run from source
- A machine reachable by everyone who will use it: a LAN host, a VPN or Tailscale node, or a server behind a reverse proxy with TLS

## Run the relay

```bash
npm install -g @mentix/cli
mentix relay
```

The relay listens on `0.0.0.0:8766` and serves WebSocket connections at `/ws`. A health check is available at `/healthz`. Use `--port` to change the port and `--verbose` to log every connection.

To run only the relay, without the CLI:

```bash
npx @mentix/relay-server
```

This form logs every request, which suits a server. `MENTIX_RELAY_PORT` and `MENTIX_RELAY_HOST` set the port and the interface.

To run it from source:

```bash
git clone https://github.com/CharlesChan1996/mentix.git
cd mentix
pnpm install
pnpm build
pnpm --filter @mentix/relay-server start
```

## Quick start on a local network

The fastest way to try Mentix with colleagues is one relay on your office or home network.

### Who runs what

One relay serves the whole network. Nobody else deploys a server.

| Person                                  | Installs                                       | Keeps running                            |
| --------------------------------------- | ---------------------------------------------- | ---------------------------------------- |
| The relay host (one machine)            | `@mentix/cli`                                  | `mentix relay`                           |
| Anyone who sends mentions               | `@mentix/cli`, plus the MCP server config      | `mentix daemon start`                    |
| Anyone who wants push notifications     | `@mentix/cli`, signed in                       | `mentix daemon start`                    |
| Anyone who opens links in a terminal    | `@mentix/cli`                                  | Nothing. `attach` connects on demand     |
| Anyone who opens links from their agent | The MCP server config, with `MENTIX_RELAY_URL` | Nothing. The agent starts the MCP server |

The daemon is a local process for its own user. It does not serve anyone else.

### 1. Start the relay

Run the relay on one machine as shown in [Run the relay](#run-the-relay). Find that machine's LAN address (for example `192.168.1.20`).

If the relay runs inside WSL on Windows, follow [Running the relay in WSL](#running-the-relay-in-wsl) first. By default, other machines on the network cannot reach WSL.

### 2. Check that it is reachable

From a different machine on the network, open:

```
http://192.168.1.20:8766/healthz
```

The response should be `{"status":"ok"}`. If it times out, check the firewall settings below.

### 3. Point everyone at it

On every machine, sender and receiver alike:

```bash
export MENTIX_RELAY_URL=ws://192.168.1.20:8766/ws
```

Add the line to your shell profile (`~/.bashrc` or `~/.zshrc`) so the daemon and the CLI always pick it up.

### 4. Sign in with GitHub

```bash
mentix login
mentix daemon start
```

The relay delivers a push notification by matching the name you mention against the username each person signed in with. The match is exact and case-sensitive. When everyone signs in with GitHub, you can mention colleagues by their GitHub username.

`mentix login --dev` creates a random name such as `dev-ab12cd`, which is hard for others to mention. Use it only for testing on your own.

If the person you mention is offline, or the name does not match, the mention still works. You get an invite link back and send it to them yourself.

### Running the relay in WSL

WSL 2 uses NAT networking by default. The WSL address (`172.x.x.x`) is only reachable from the Windows host itself. Use one of these two options.

**Option A: mirrored networking (recommended).** Requires Windows 11 22H2 or later.

1. Add this to `C:\Users\<you>\.wslconfig`, then run `wsl --shutdown` and start WSL again:

   ```ini
   [wsl2]
   networkingMode=mirrored
   ```

2. Mirrored mode puts the Hyper-V firewall in front of WSL, and it blocks inbound traffic by default. In an administrator PowerShell, allow the relay port:

   ```powershell
   New-NetFirewallHyperVRule -Name "MentixRelay" -DisplayName "Mentix relay" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 8766
   ```

3. Other machines connect with the Windows host's LAN address.

**Option B: port forwarding.** Works on Windows 10 too. In an administrator PowerShell:

```powershell
$wslIp = (wsl hostname -I).Trim().Split(' ')[0]
netsh interface portproxy add v4tov4 listenport=8766 listenaddress=0.0.0.0 connectport=8766 connectaddress=$wslIp
New-NetFirewallRule -DisplayName "Mentix relay" -Direction Inbound -Protocol TCP -LocalPort 8766 -Action Allow
```

The WSL address can change when WSL restarts. If the relay stops being reachable, remove the old rule with `netsh interface portproxy delete v4tov4 listenport=8766 listenaddress=0.0.0.0` and add it again.

### Limits on a LAN

- Traffic is plain WebSocket, without TLS. Anyone on the network who can capture packets can read shared content.
- The relay trusts the username each client reports (see [`SECURITY.md`](../SECURITY.md)).
- Keep shared content free of anything sensitive while trying it out.

See also [Operational notes](#operational-notes).

## Expose it over TLS

The relay speaks plain WebSocket at `/ws`, and plain HTTP for receivers' agents (`/invite/open`, `/invite/reply`) and `/healthz`. For anything beyond a trusted LAN, put it behind a reverse proxy that terminates TLS, so clients connect with `wss://`.

Example with Caddy:

```
relay.example.com {
    reverse_proxy 127.0.0.1:8766
}
```

Caddy obtains a certificate automatically and proxies both WebSocket upgrades and the HTTP endpoints without extra configuration.

## Point clients at your relay

Everyone, sender and receiver, sets the relay URL:

```bash
export MENTIX_RELAY_URL=wss://relay.example.com/ws
```

A receiver who opens links from their agent sets it in the MCP server's `env` instead. The agent harness starts the MCP server, and it may not read your shell profile:

```yaml
mcp_servers:
  mentix:
    command: 'npx'
    args: ['-y', '@mentix/mcp-server']
    env:
      MENTIX_RELAY_URL: 'wss://relay.example.com/ws'
      MENTIX_DISPLAY_NAME: 'bob'
```

## Configuration reference

| Variable                  | Used by                      | Default                        | Purpose                                                             |
| ------------------------- | ---------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| `MENTIX_RELAY_PORT`       | relay                        | `8766`                         | Port the relay listens on                                           |
| `MENTIX_RELAY_HOST`       | relay                        | `0.0.0.0`                      | Interface the relay binds                                           |
| `MENTIX_RELAY_URL`        | daemon, `attach`, MCP server | `ws://127.0.0.1:8766/ws`       | Relay WebSocket URL                                                 |
| `MENTIX_DAEMON_PORT`      | daemon, MCP server, CLI      | `8765`                         | Local daemon HTTP port                                              |
| `MENTIX_DAEMON_HOST`      | MCP server                   | `127.0.0.1`                    | Local daemon host                                                   |
| `MENTIX_HOME`             | `login`, daemon              | the OS config folder           | Where the identity is stored                                        |
| `MENTIX_HISTORY_SOURCE`   | MCP server                   | not set                        | `hermes` shares the Hermes conversation. Unset shares the note only |
| `MENTIX_DISPLAY_NAME`     | MCP server                   | `Guest`                        | Name a receiver's agent signs replies with                          |
| `MENTIX_GITHUB_CLIENT_ID` | `login`                      | the project's public OAuth App | Override to use your own GitHub OAuth App                           |
| `MENTIX_HARNESS_SOURCE`   | daemon                       | `hermes-agent`                 | Label for the calling harness (informational)                       |

## Using your own GitHub OAuth App

The CLI ships with the project's public OAuth App client ID, so `mentix login` works without setup. Device Flow only needs a client ID, never a client secret, so the ID is safe to publish.

To use your own app instead:

1. Create an OAuth App at [github.com/settings/developers](https://github.com/settings/developers).
2. Turn on **Enable Device Flow**.
3. Set `MENTIX_GITHUB_CLIENT_ID` to its client ID.

## Operational notes

- **Storage is in memory.** Restarting the relay drops all sessions and pending invites.
- **Invite links expire after 30 minutes.**
- **One live viewer per session.** If a second person attaches with the same link, the newer connection receives live replies.
