// packages/common/src/sanitizer.ts
//
// Simple regex-based redaction, intentionally not an AI judgment call — per
// the architecture doc's reasoning: this step prevents real incidents (leaked keys,
// local paths), so it ships in the MVP, not as a Phase 2 "nice to have".
// Runs client-side in the daemon AND again server-side in the relay (see
// packages/relay-server/src/server.ts) — never trust a single layer for this.

const SECRET_REGEXES: RegExp[] = [
  /\bsk-(?:proj-|ant-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, // OpenAI and Anthropic style keys
  /\bgithub_pat_[A-Za-z0-9_]{22,}/g, // GitHub fine-grained tokens
  /ghp_[a-zA-Z0-9]{36}/g, // GitHub personal access tokens
  /gho_[a-zA-Z0-9]{36}/g, // GitHub OAuth tokens
  /xox[baprs]-[a-zA-Z0-9-]{10,}/g, // Slack tokens
  /AKIA[0-9A-Z]{16}/g, // AWS access key id
  /bearer\s+[a-zA-Z0-9\-._~+/]+=*/gi, // Bearer tokens
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]+?-----END (RSA |EC |OPENSSH )?PRIVATE KEY-----/g, // Private keys
];

const PATH_REGEXES: RegExp[] = [
  /[a-zA-Z]:\\Users\\[^\s\\/]+/gi, // Windows home path
  /\/Users\/[^\s/]+/gi, // macOS home path
  /\/home\/[^\s/]+/gi, // Linux home path
];

export interface SanitizeResult {
  cleaned: string;
  redactions: number;
}

/**
 * Strips known secret patterns and local home-directory paths from a string.
 */
export function sanitizeContext(input: string): SanitizeResult {
  let cleaned = input;
  let redactions = 0;

  for (const regex of SECRET_REGEXES) {
    cleaned = cleaned.replace(regex, () => {
      redactions++;
      return '[REDACTED_SECRET]';
    });
  }

  for (const regex of PATH_REGEXES) {
    cleaned = cleaned.replace(regex, () => {
      redactions++;
      return '~';
    });
  }

  return { cleaned, redactions };
}

export function sanitizeMessages<T extends { content: string }>(
  messages: T[]
): { messages: T[]; totalRedactions: number } {
  let totalRedactions = 0;
  const sanitized = messages.map((msg) => {
    const { cleaned, redactions } = sanitizeContext(msg.content);
    totalRedactions += redactions;
    return { ...msg, content: cleaned };
  });
  return { messages: sanitized, totalRedactions };
}
