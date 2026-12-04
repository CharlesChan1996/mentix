# Changelog

## 0.2.3

First public release of the DSH plugin.

- Share the last few turns of a session through a link. The guest reads the context and replies in a chat page, with no install and no account.
- The invite page is a chat page. The shared context reads as a conversation. Messages render Markdown and code blocks, with a copy button on code. Your replies appear as bubbles on the right.
- Several guests in one conversation. All shares of the same session use one timeline. Each guest sees the agent, the host and the other guests, each with a name. A guest who joins later sees what was said before. Everyone sees a note when someone joins or leaves.
- A guest message that was passed to the agent shows under the guest's name when you share the session again, with no relay wrapper around it.
- In two-way mode the page shows a typing indicator while your agent answers. A "new messages" button appears when you have scrolled up.
- Enter sends. Shift+Enter starts a new line. Enter does not send while an input method is composing, so Chinese and Japanese input work.
- The page follows the light or dark theme of the device and fits a phone screen. It updates in place, so what you are typing is never lost.
- The Mentix bar above the message box previews the share, sets the access level, confirms, copies the link, shows replies, and ends the share. The agent cannot confirm a share.
- Redaction removes API keys (`sk-`, `sk-proj-`, `sk-ant-`, `github_pat_`, Slack tokens, AWS access key ids), bearer tokens, private keys, and home folder paths.
- The invite page sends strict security headers: a content security policy, no referrer, and no framing.
- Package name `@mentix/dsh`, keyword `dsh-plugin`. A release file `mentix-dsh-0.2.3.tgz` is attached to the GitHub release.
