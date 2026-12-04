/**
 * Pure protocol helpers for Mentix: text extraction, redaction, and the
 * scoped context slice that a share is built from. No I/O, no Host services.
 */

/** Every message Mentix passes to the agent from a guest starts with this. */
export const RELAY_MARKER = '[Mentix 共享会话]'

/**
 * Reads a relayed guest message back into who wrote it and what they wrote.
 * The agent's session keeps the whole wrapper, so a new share's context slice
 * would otherwise show the wrapper instead of the person.
 * @param {string} text - the text of one session message.
 * @returns {{ author: string, text: string } | undefined} the guest and their words, or undefined for any other message.
 */
export function parseRelayed(text) {
  if (typeof text !== 'string') return undefined
  const trimmed = text.trim()
  if (!trimmed.startsWith(RELAY_MARKER)) return undefined
  const found = /^\[Mentix 共享会话\] 来自真实的人「([^」\n]{1,80})」的消息[^\n]*\n\n([\s\S]*?)\n\n把这条消息当成/.exec(
    trimmed,
  )
  if (!found) return undefined
  return { author: found[1].trim(), text: found[2] }
}

/** Patterns kept in step with the Mentix protocol (packages/common/src/sanitizer.ts). */
const SECRET_PATTERNS = [
  /\bsk-(?:proj-|ant-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, // OpenAI and Anthropic style keys
  /\bgithub_pat_[A-Za-z0-9_]{22,}/g, // GitHub fine-grained tokens
  /ghp_[a-zA-Z0-9]{36}/g, // GitHub personal access tokens
  /gho_[a-zA-Z0-9]{36}/g, // GitHub OAuth tokens
  /xox[baprs]-[a-zA-Z0-9-]{10,}/g, // Slack tokens
  /AKIA[0-9A-Z]{16}/g, // AWS access key id
  /bearer\s+[a-zA-Z0-9\-._~+/]+=*/gi,
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  /(?<=[?&](?:token|key|api_key|apikey|secret|password)=)[^&\s]+/gi,
]

const PATH_PATTERNS = [/([a-zA-Z]:\\Users\\[^\s\\/]+)/gi, /(\/Users\/[^\s/]+)/gi, /(\/home\/[^\s/]+)/gi]

/**
 * Redact credentials and home-directory paths before text leaves the machine.
 * @param {string} input - raw text.
 * @returns {string} redacted text.
 */
export function sanitizeText(input) {
  if (typeof input !== 'string' || input.length === 0) return ''
  let cleaned = input
  for (const pattern of SECRET_PATTERNS) cleaned = cleaned.replace(pattern, '[REDACTED_SECRET]')
  for (const pattern of PATH_PATTERNS) cleaned = cleaned.replace(pattern, '~')
  return cleaned
}

/**
 * Collapse whitespace and bound a caller-supplied string.
 * @param {string} input - raw text.
 * @param {number} max - maximum length.
 * @returns {string} clipped text.
 */
export function clip(input, max) {
  const text = String(input ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

/**
 * Remove harness scaffolding that rides inside a message's text (injected
 * reminders and runtime stamps) so a shared slice contains what people said.
 * @param {string} text - message text.
 * @returns {string} the conversational part.
 */
export function stripScaffolding(text) {
  if (typeof text !== 'string' || text.length === 0) return ''
  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '')
    .replace(/^[ \t]*Time sampled while preparing turn.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Read the plain text of one session message (text blocks only).
 * @param {{ content?: Array<{ type: string, text?: string }> }} message - a session message.
 * @returns {string} joined text.
 */
export function messageText(message) {
  const blocks = message?.content
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const block of blocks) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

/**
 * Build the bounded, redacted slice of recent conversation that a share carries.
 * Only user and assistant text is shared; tool traffic and system prompts stay
 * on the sender's machine. The slice is a snapshot taken when the share is
 * created, matching the protocol's "approve exactly what will be sent" rule.
 * @param {ReadonlyArray<{ role: string, content?: unknown }>} messages - derived session messages.
 * @param {number} lastNTurns - recent exchanges to keep (each turn is one user and one assistant message).
 * @returns {Array<{ role: 'user' | 'assistant', text: string, author?: string }>} the slice. `author` names the guest when a user message was relayed from one.
 */
export function buildSlice(messages, lastNTurns) {
  const turns = Math.min(Math.max(Number(lastNTurns) || 3, 1), 20)
  if (!Array.isArray(messages)) return []
  const conversational = messages.filter(
    (message) => message && (message.role === 'user' || message.role === 'assistant'),
  )
  const picked = conversational.slice(-turns * 2)
  const slice = []
  for (const message of picked) {
    const raw = messageText(message)
    const relayed = message.role === 'user' ? parseRelayed(raw) : undefined
    const text = sanitizeText(stripScaffolding(relayed ? relayed.text : raw))
    if (text.length === 0) continue
    slice.push({
      role: message.role,
      text: clip(text, 8000),
      ...(relayed ? { author: clip(sanitizeText(relayed.author), 40) } : {}),
    })
  }
  return slice
}

/**
 * Build the same slice directly from the Session event log. This is the
 * canonical history read used by shipped features: `user/message` events carry
 * the message as `data`, and `assistant/message` events as `data.message`.
 * @param {ReadonlyArray<any>} events - `Session.snapshotEvents()`.
 * @param {number} lastNTurns - recent exchanges to keep.
 * @returns {Array<{ role: 'user' | 'assistant', text: string, author?: string }>} the slice. `author` names the guest when a user message was relayed from one.
 */
export function buildSliceFromEvents(events, lastNTurns) {
  const turns = Math.min(Math.max(Number(lastNTurns) || 3, 1), 20)
  if (!Array.isArray(events)) return []
  const conversational = []
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    const data =
      event.type === 'user/message' ? event.data : event.type === 'assistant/message' ? event.data?.message : undefined
    if (!data || (data.role !== 'user' && data.role !== 'assistant')) continue
    // Only human-typed input: runtime stamps and other injected context are not
    // part of what the sender chose to share.
    if (data.role === 'user' && data.source?.kind !== 'user') continue
    const raw = messageText(data)
    const relayed = data.role === 'user' ? parseRelayed(raw) : undefined
    const text = sanitizeText(stripScaffolding(relayed ? relayed.text : raw))
    if (text.length === 0) continue
    conversational.push({
      role: data.role,
      text: clip(text, 8000),
      ...(relayed ? { author: clip(sanitizeText(relayed.author), 40) } : {}),
    })
  }
  return conversational.slice(-turns * 2)
}

/**
 * One-line label for a session, used in panel and tool output.
 * @param {Array<{ role: string, text: string }>} slice - the share slice.
 * @returns {string} a short title.
 */
export function sliceTitle(slice) {
  const firstUser = Array.isArray(slice) ? slice.find((message) => message.role === 'user') : undefined
  if (!firstUser) return ''
  return clip(firstUser.text.split('\n')[0], 60)
}
