# Mentix

[![CI](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml/badge.svg)](https://github.com/CharlesChan1996/mentix/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@mentix/dsh.svg)](https://www.npmjs.com/package/@mentix/dsh)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

_[中文](./README.zh-CN.md)_

**Invite a real person into your AI agent session. They open a link, read the conversation, and talk with you and your agent.**

No exporting, no pasting, no re-explaining. Mentix ships today as a plugin for [DeepSeek Harness](https://deepseek.com/en/harness/) (DSH).

<p align="center">
  <img src="./docs/images/guest-chat-light.png" alt="The page a guest opens: shared context, a reply from another guest, the agent's answer, and a message box" width="760">
</p>
<p align="center"><sub>The page your colleague sees. It is a sample conversation.</sub></p>

It is early. If you try it, I would love to hear how it went. See [how to help](#try-it-and-tell-me-what-you-think).

## What it does

- **Share a conversation from DSH.** You tell the agent "Bring Bob in". A **Mentix** bar appears above the message box. You check a preview of what will be shared, confirm, and copy a link.
- **The guest opens a chat page.** The shared context reads as a conversation, with Markdown and code blocks. The guest needs no account and installs nothing. The page follows the light or dark theme of the device and works on a phone.
- **Two ways to take part.**
  - _Read and comment._ The guest reads and leaves comments. You decide when the agent sees them.
  - _Two-way with the agent._ The guest's messages go to your agent. The answers appear on the guest's page.
- **Several people at once.** Share one session with many people. They, you and the agent talk on one timeline.
- **Safe by default.** You confirm every share. Only the last 3 turns are shared. API keys, tokens and home folders are removed.

## Install

You need DSH, version 0.2 or later.

**From the Plugins page** (DSH Desktop and DSH web)

1. Open **Plugins** in the sidebar and press **Add plugin**.
2. Type `@mentix/dsh` and press **Install**.
3. Press **Enable now**. The **Mentix** bar appears above the message box. If it does not, restart DSH.

DSH installs plugins with pnpm. If the page says it cannot find pnpm, run `npm install --global pnpm` once.

**From the command line** (for `dsh web` and headless use)

```bash
npx @deepseek-ai/dsh plugin --profile web add @mentix/dsh
```

The Desktop app manages its own profile, and the command line cannot change it. In Desktop, use the Plugins page above. Restart DSH afterwards.

**From the release address** (DSH Desktop and DSH web)

If npm is slow or blocked for you, install the plugin file that is attached to the GitHub release. In **Plugins**, press **Add plugin** and paste this address instead of the package name:

```
https://github.com/CharlesChan1996/mentix/releases/download/v0.2.3/mentix-dsh-0.2.3.tgz
```

On the command line, for `dsh web`:

```bash
npx @deepseek-ai/dsh plugin --profile web add https://github.com/CharlesChan1996/mentix/releases/download/v0.2.3/mentix-dsh-0.2.3.tgz
```

You can also download `mentix-dsh-0.2.3.tgz` from the [latest release](https://github.com/CharlesChan1996/mentix/releases/latest) and add the downloaded file with `dsh plugin --profile web add ./mentix-dsh-0.2.3.tgz`. Keep it in a folder whose path has no spaces.

To remove the plugin, use the Plugins page, or run `npx @deepseek-ai/dsh plugin --profile web remove @mentix/dsh` for `dsh web`.

## Share a conversation

1. In a DSH session, tell the agent: _"Bring Bob in to look at this plan."_
2. Open the **Mentix** bar above the message box. Check the preview. It shows the last 3 turns of the conversation.
3. Choose the access level and press **Confirm**. The link works only after you confirm. The agent cannot confirm for you.
4. Press **Copy link** and send it to Bob.
5. Bob opens the link in a browser. In two-way mode, his messages reach your agent, and the answers appear on his page.
6. Press **End sharing** in the bar when you are done. The link stops working at once.

### Who can open the link

The plugin starts a small web server on your computer. Links look like `http://192.168.1.23:18765/i/<token>`.

- On the same network, the link works as it is.
- For people on another network, forward the port with a tunnel (Cloudflare Tunnel, Tailscale, ngrok) and set `publicUrl` in the plugin's configuration.
- On Windows, allow DSH on private networks when the firewall asks. Otherwise the page cannot open.

The full guide, with configuration, is in [`plugins/dsh`](./plugins/dsh/README.md).

## How it works

```
 your DSH ── Mentix plugin ──┬── Mentix bar (preview, confirm, link, replies)
                             ├── agent tools: share_to_friend, mentix_threads
                             └── invite page server (a small web server on your computer)
                                        │  http, one link per person
                                        ▼
                                the guest's browser
```

The plugin reads the session, builds a redacted snapshot of the last turns, and serves it on the invite page. In two-way mode it passes the guest's message to your agent and copies the answer back to the page. Shares are kept in `~/.mentix/shares.json`. Nothing leaves your computer except what the guest's browser asks for.

More in [docs/architecture.md](./docs/architecture.md).

## Safety

- You confirm every share. A new share stays pending, and its link shows nothing until you confirm.
- The share is a snapshot of user and assistant text. System prompts, tool calls and tool results stay on your computer.
- API keys, tokens, private keys and home folder paths are removed from shared text, from guest replies and from messages sent to the agent.
- A guest can read and write messages. A guest cannot run anything on your computer.
- In two-way mode, a guest's message reaches your agent. It is marked as coming from a real person, and the agent is told to ask you before it runs commands. That is an instruction to the model. Keep your approval prompts on, and use two-way mode with people you trust.
- Every share has its own random token. Links use plain HTTP, so use them on networks you trust, or put a tunnel with HTTPS in front.

The full list is in [SECURITY.md](./SECURITY.md).

## Status

Version 0.2.3. It works, and it is young.

- The link works while your computer and DSH are running and reachable.
- There are no contacts, no `@` completion in the message box and no notifications yet. The guest gets the link from you.
- The plugin carries its own small web server. This is the first version, where the server and the plugin are one piece.

## Roadmap: Mentix 0.3

Mentix 0.3 splits the work into a server and plugins.

- **Mentix server.** One person starts it with one command (`npx @mentix/server`) for a whole network. It keeps the people directory, contacts, shared timelines, the inbox and the invite pages.
- **Plugins, one per agent harness.** A plugin connects to the server, adds `@` completion for your contacts and a share card in the message box, notifies the receiver, and opens the shared conversation as a session in the receiver's own app.
- **Order.** DSH first. Hermes Agent next. Claude Code and Codex through MCP after that.
- Plugins find the server on the local network by themselves. Users install two things: the server once per network, and a plugin on each computer.
- A service on the public internet comes after the local network version works.

These are plans, and they have no dates. The design is in [docs/architecture.md](./docs/architecture.md#mentix-03-a-server-and-plugins).

## Repository layout

The layout is the one 0.3 will use. Folders marked _planned_ do not exist yet.

| Path              | What it is                                                    | State                                           |
| ----------------- | ------------------------------------------------------------- | ----------------------------------------------- |
| `plugins/dsh`     | `@mentix/dsh`, the plugin for DeepSeek Harness                | **shipped** (0.2.3, with its own invite server) |
| `packages/common` | `@mentix/common`, shared types, redaction and signing helpers | shipped, grows in 0.3                           |
| `packages/server` | `@mentix/server`, the Mentix server                           | _planned_ for 0.3                               |
| `packages/client` | `@mentix/client`, the SDK plugins use to talk to the server   | _planned_ for 0.3                               |
| `plugins/hermes`  | plugin for Hermes Agent                                       | _planned_                                       |
| `plugins/mcp`     | MCP server for Claude Code, Codex and other MCP clients       | _planned_                                       |
| `docs`            | architecture, release notes for maintainers                   |                                                 |

## Earlier versions

Mentix 0.2 was a command line tool, an MCP server and a relay: `@mentix/cli`, `@mentix/mcp-server` and `@mentix/relay-server`, all at 0.2.0. They stay on npm and their source is at the [`v0.2.0` tag](https://github.com/CharlesChan1996/mentix/tree/v0.2.0). They are no longer developed here. The DSH plugin and Mentix 0.3 replace them.

## Try it, and tell me what you think

Mentix is early. Real use is the fastest way for it to get better, so every bit of help counts.

- **Try it.** Install the plugin, share one conversation with a colleague, and see whether it saves you a round of copy and paste.
- **Tell me what you think.** Open an [issue](https://github.com/CharlesChan1996/mentix/issues) for a bug, a confusing step, or an idea. "I tried it and got stuck here" is one of the most useful reports. Questions about the direction are welcome too.
- **Star the repository** if you'd like to follow it. A star also tells me that other people have the same problem.
- **Fork it and build on it.** A plugin for another agent tool (Hermes, Claude Code, Codex, Cursor), a test on macOS or Linux, or a fix to the docs all help. Start with [CONTRIBUTING.md](./CONTRIBUTING.md) and [plugins/README.md](./plugins/README.md).

Thank you for reading this far.

## License

[MIT](./LICENSE)
