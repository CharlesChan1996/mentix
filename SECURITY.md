# Security Policy

Mentix moves conversation content between people, so security reports are taken seriously.

## Supported versions

Mentix is pre-1.0. Only the latest `0.x` release receives security fixes.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private reporting instead: go to the [Security tab](https://github.com/CharlesChan1996/mentix/security) and choose **Report a vulnerability**. Include the steps to reproduce, the affected version, and the impact you expect.

You can expect an initial response within 7 days. Once a fix is ready, we will credit you in the release notes unless you prefer otherwise.

## Security model

What Mentix does today:

- **Human preview before sharing.** The daemon holds every outgoing mention until the sender approves a preview. The relay also rejects any mention not marked as approved.
- **Sanitization at every hop.** API keys, tokens, private keys, and home-directory paths are redacted by the MCP server and the daemon on the sender's machine, and again on the relay. This is regex-based and catches common formats. It is not a guarantee: review the preview before approving.
- **Signed messages.** Each client generates an Ed25519 key pair at login. The relay verifies the signature on every mention against the key the client registered.
- **Short-lived invite links.** Invite tokens expire after 30 minutes.
- **Replies are data only.** A reply is appended as text and never runs anything by itself. The sender's agent sees a reply only when it calls `get_replies`, and the reply is labeled with its author and the access of the invite link it came through.
- **Copy access by default.** A receiver gets their own copy, and their replies are labeled as comments. Edit access, which lets the sender's agent act on a receiver's messages, is granted only by the sender: in their settings or at approval, never by the agent. Access is set per invite link, so a later edit invite on the same session does not upgrade an earlier copy link.
- **The daemon listens on loopback only.** Its HTTP API is bound to `127.0.0.1`, so other machines cannot reach it.
- **Conversation history is opt-in.** The MCP server reads a harness conversation only when `MENTIX_HISTORY_SOURCE` is set. It opens the database read-only and skips tool calls and tool output.

Known limitations in 0.2:

- **The relay does not yet verify GitHub tokens.** It trusts the username a client reports when it connects. Signatures prevent impersonation of an already-connected user's messages, but they do not prove who that user is. Until this is fixed, run a relay only on a network you trust, with people you trust. This is the top item on the roadmap.
- **No end-to-end encryption.** The relay reads plaintext so it can run the second sanitization pass. Whoever runs the relay can read shared content.
- **In-memory storage.** Sessions and invites are lost when the relay restarts.
- **Edit access means someone else can direct your agent.** With edit access, your agent may carry out the receiver's requests, including tool calls on your machine, as far as your harness's approval rules allow. Grant it only to people you would let use your terminal, and keep those approval prompts on.
- **An agent with shell access can approve its own mentions.** It could run `mentix approve` itself, with any access level. Keep your harness's approval prompts for shell commands on.
- **A receiver's agent replies without a preview.** `reply_to_mention` sends what the receiver's agent writes. The tool tells the agent to show the text to its user first, and the text is sanitized, but nothing enforces that.
- **Replies reach your agent.** A reply read through `get_replies` becomes part of your agent's context, so a reply is a possible prompt-injection channel. Mentix labels replies as untrusted, but it cannot stop an agent from following one. Invite only people you trust, and keep your harness's approval prompts for commands and file changes turned on.
- **Hermes session selection can be a guess.** When the agent does not pass its session ID (Hermes provides it with `hermes chat --pass-session-id`), Mentix takes the session with the most recent message. An agent can also pass the ID of a different session. The preview names the session either way: check it before you approve.
- **Invite links are bearer tokens.** Anyone with a valid link can view the shared slice and reply until it expires. Share links only through channels you trust.
