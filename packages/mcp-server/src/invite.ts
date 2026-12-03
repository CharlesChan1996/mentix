// packages/mcp-server/src/invite.ts
//
// Helpers for the receiver-side tools, which talk to the relay over HTTP.

/** Accepts a full `mentix://attach?token=...` link or a bare token. */
export function parseInviteToken(linkOrToken: string): string {
  if (linkOrToken.startsWith('mentix://')) {
    const token = new URL(linkOrToken).searchParams.get('token');
    if (!token) {
      throw new Error(`Could not find a "token" parameter in the invite link: ${linkOrToken}`);
    }
    return token;
  }
  return linkOrToken;
}

/** Turns the relay WebSocket URL (ws://host:8766/ws) into its HTTP base. */
export function relayHttpBase(wsUrl: string): string {
  const url = new URL(wsUrl);
  if (url.protocol === 'ws:') url.protocol = 'http:';
  if (url.protocol === 'wss:') url.protocol = 'https:';
  url.pathname = url.pathname.replace(/\/ws\/?$/, '');
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}
