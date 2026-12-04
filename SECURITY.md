# Security Policy

Mentix moves conversation content between people, so security reports are taken seriously.

## Supported versions

Mentix is pre-1.0. Only the latest `0.x` release receives security fixes. The 0.2.0 packages `@mentix/cli`, `@mentix/mcp-server` and `@mentix/relay-server` are no longer developed and receive no fixes. Do not run the 0.2 relay on a network you do not trust.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private reporting instead: go to the [Security tab](https://github.com/CharlesChan1996/mentix/security) and choose **Report a vulnerability**. Include the steps to reproduce, the affected version, and the impact you expect.

You can expect an initial response within 7 days. Once a fix is ready, we will credit you in the release notes unless you prefer otherwise.

## Security model of the DSH plugin (`@mentix/dsh`)

What the plugin does today:

- **The host confirms every share.** A new share stays pending. Its link shows nothing until the host confirms in the Mentix bar. The agent has no tool that confirms a share.
- **Scoped by default.** A share holds the last 3 turns, as user and assistant text. System prompts, tool calls and tool results are not shared.
- **Redaction.** API keys (`sk-`, `sk-proj-`, `sk-ant-`, `github_pat_`, Slack tokens, AWS access key ids), bearer tokens, private keys and home folder paths are removed from the shared text, from guest replies and from messages passed to the agent. It is regex-based and catches common formats. It is not a guarantee: read the preview before you confirm.
- **One random token per share.** Ending a share disables its link at once. A pending share shows no content and no title.
- **Guests cannot run anything.** A guest sends text. The plugin appends it to the timeline and, in two-way mode, passes it to the agent as a message from a real person.
- **Two-way access is granted by the host only,** in the panel.
- **The panel API is for the owner only.** It is served on the DSH connection channel, not on the invite port.
- **The invite page sends strict headers:** a content security policy that allows no external resources, `no-referrer`, and no framing. Markdown from the shared text and from guests is escaped before it is rendered, and only `http` and `https` links are created.
- **Local data.** Shares are stored in `~/.mentix/shares.json` on the host's machine.

Known limitations in 0.2.3:

- **Plain HTTP.** The invite server speaks HTTP. A link is a bearer token: anyone who has it can read the shared slice and write to it until the share ends. Send links only through channels you trust. Use the plugin on networks you trust, or put a tunnel with HTTPS in front of it.
- **The invite server listens on all interfaces** (`0.0.0.0`) so that people on the same network can open the link. Without a valid token it shows nothing. Close it with the firewall if you do not want it reachable.
- **Two-way mode means someone else can talk to your agent.** The message is marked as coming from a real person and the agent is told to ask you before running commands. That is an instruction to the model, and a model can be talked around. Keep DSH's approval prompts on, and use two-way mode with people you would let sit at your keyboard.
- **A guest message is a possible prompt-injection channel.** The same is true of the shared text itself. Redaction and labels reduce the risk. They cannot remove it.
- **No end-to-end encryption and no user accounts.** Whoever holds the link is the guest.
- **Redaction is not exhaustive.** Secrets in an unusual format can stay in the text.

## The 0.2 relay

The 0.2 relay trusted the identity a client reported, kept data in memory and had no end-to-end encryption. These limits are the reason 0.3 starts with a new server design. See the [architecture](./docs/architecture.md).
