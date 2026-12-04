# @mentix/dsh

Invite a real person into your [DeepSeek Harness](https://deepseek.com/en/harness/) (DSH) session.

You pick a conversation and press share. You send a link. Your colleague opens it in a browser and reads the context as a chat. They write back from the same page. In two-way mode their messages go to your agent, and the answers appear on their page.

<p align="center">
  <img src="https://raw.githubusercontent.com/CharlesChan1996/mentix/main/docs/images/guest-chat-light.png" alt="The page a guest opens: shared context, a reply from another guest, the agent's answer, and a message box" width="760">
</p>

中文说明：[README.zh-CN.md](README.zh-CN.md)

## Install

**From the Plugins page** (DSH Desktop and DSH web)

1. Open **Plugins** in the sidebar and press **Add plugin**.
2. Type `@mentix/dsh` and press **Install**.
3. Press **Enable now**. A **Mentix** bar appears above the message box. If it does not, restart DSH.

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

1. Tell the agent: "Bring Bob in to look at this plan."
2. Open the **Mentix** bar. Check the preview. It shows the last 3 turns, with secrets and home folders removed.
3. Choose the access level and press **Confirm**:
   - **Read and comment.** The guest reads and leaves comments. Comments appear in your panel. You decide when the agent sees them.
   - **Two-way with the agent.** The guest's messages go to your agent, and its answers come back to the page.
4. Press **Copy link** and send it to Bob.

The link works after you confirm. The agent cannot confirm for you.

## Several people in one conversation

Share the same session with more than one person. Every share of that session is one conversation. Each guest sees the agent, you, and the other guests on one timeline. Their own messages are on the right. Other guests have their own colour and name. A guest who joins later sees what was said before. Everyone sees a note when someone joins or leaves.

## The invite link

The plugin starts a small web server on your machine. Links look like this:

```
http://192.168.1.23:18765/i/<token>
```

- The guest must reach your machine. On the same network the link works as it is.
- For people on another network, forward the port with a tunnel (Cloudflare Tunnel, Tailscale, ngrok) and set `publicUrl`.
- On Windows, allow DSH on private networks when the firewall asks. Otherwise the page cannot open.

## Configuration

The plugin works without configuration. To change a setting, add a `config` block to its row in your profile:

```yaml
- id: mentix
  name: '@mentix/dsh'
  config:
    displayName: 'Alice' # the name the guest sees. Default: "DSH 用户"
    guestPort: 18765 # first port to try. The next 9 ports are tried if it is busy
    publicUrl: '' # set it when the port is exposed through a tunnel
```

Shares are stored in `~/.mentix/shares.json`.

## Safety

- You confirm every share. A new share stays pending, and its link shows nothing until you confirm.
- The share is a snapshot of recent user and assistant text. System prompts, tool calls, and tool results stay on your machine.
- API keys, tokens, private keys, and home folder paths are removed from the shared text, from guest replies, and from messages sent to the agent.
- A guest can read and write messages. A guest cannot run anything on your machine.
- In two-way mode a guest's message reaches your agent. The message is marked as coming from a real person, and the agent is told to ask you before it runs commands. That is an instruction to the model. Keep your approval prompts on, and use two-way mode with people you trust.
- Every share has its own random token. Ending a share disables the link at once.
- The page loads nothing from other websites and sets strict security headers.

Read the full list in [SECURITY.md](https://github.com/CharlesChan1996/mentix/blob/main/SECURITY.md). More detail on using the plugin is in [docs/DETAIL.md](docs/DETAIL.md).

## Limits

- The link works while your machine and DSH are running and reachable. There is no cloud relay in this version.
- Shared data stays on your machine in `~/.mentix`.
- Two-way mode shares one session. It is a conversation, and it does not do live co-editing.
- One link belongs to one person. Anyone who holds the link sees that person's page.

## What comes next

This version carries its own small web server. Mentix 0.3 moves it into a separate server that one person starts for a whole network, with contacts, `@` completion in the message box, notifications, and a copy of the conversation that opens in the receiver's own DSH. The plan is in the [project README](https://github.com/CharlesChan1996/mentix#roadmap-mentix-03).

## Feedback, stars and forks

This plugin is the DSH part of [Mentix](https://github.com/CharlesChan1996/mentix). It is early, and feedback helps a lot.

- If you try it, please tell me how it went in an [issue](https://github.com/CharlesChan1996/mentix/issues), even in one line.
- If it is useful to you, a [star](https://github.com/CharlesChan1996/mentix) helps other people find it.
- Forks are welcome, and so are plugins for other agent tools.

MIT license.
