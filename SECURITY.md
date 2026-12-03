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
- **Sanitization at two hops.** API keys, tokens, private keys, and home-directory paths are redacted on the sender's machine and again on the relay. This is regex-based and catches common formats. It is not a guarantee: review the preview before approving.
- **Signed messages.** Each client generates an Ed25519 key pair at login. The relay verifies the signature on every mention against the key the client registered.
- **Short-lived invite links.** Invite tokens expire after 30 minutes.
- **Replies are data only.** A reply is appended as text. It never triggers a tool call on the other side.

Known limitations in 0.1:

- **The relay does not yet verify GitHub tokens.** It trusts the username a client reports when it connects. Signatures prevent impersonation of an already-connected user's messages, but they do not prove who that user is. Until this is fixed, run a relay only on a network you trust, with people you trust. This is the top item on the roadmap.
- **No end-to-end encryption.** The relay reads plaintext so it can run the second sanitization pass. Whoever runs the relay can read shared content.
- **In-memory storage.** Sessions and invites are lost when the relay restarts.
- **Invite links are bearer tokens.** Anyone with a valid link can view the shared slice and reply until it expires. Share links only through channels you trust.
