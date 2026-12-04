/**
 * Durable store for Mentix shares. Shares are plain JSON records; the file is
 * rewritten atomically after every mutation so a restart keeps live invite
 * links working. This is plugin-owned data, not Session state.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAX_SHARES = 200

export class ShareStore {
  /** @param {string} directory - directory that holds shares.json. */
  constructor(directory) {
    this.directory = directory
    this.file = join(directory, 'shares.json')
    /** @type {Map<string, any>} */
    this.shares = new Map()
    this.load()
  }

  load() {
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8'))
      const list = Array.isArray(raw?.shares) ? raw.shares : []
      for (const share of list) {
        if (share && typeof share.id === 'string' && typeof share.token === 'string') {
          this.shares.set(share.id, normalize(share))
        }
      }
    } catch {
      /* first run, or an unreadable file: start empty rather than fail activation */
    }
  }

  save() {
    try {
      mkdirSync(this.directory, { recursive: true })
      const temporary = `${this.file}.tmp`
      writeFileSync(temporary, JSON.stringify({ version: 1, shares: [...this.shares.values()] }, null, 2), 'utf8')
      renameSync(temporary, this.file)
    } catch (error) {
      console.error('[mentix] could not persist shares:', error)
    }
  }

  /** @param {any} share - record to store. */
  put(share) {
    this.shares.set(share.id, share)
    this.prune()
    this.save()
  }

  /** @param {string} id - share id. */
  get(id) {
    return this.shares.get(id)
  }

  /** @param {string} token - invite token. */
  byToken(token) {
    if (typeof token !== 'string' || token.length === 0) return undefined
    for (const share of this.shares.values()) {
      if (share.token === token) return share
    }
    return undefined
  }

  /**
   * Shares that belong to a session. A share remembers every id its session
   * was seen under (the agent id, the Session id, the id the panel uses), so
   * any of them finds it.
   * @param {string} sessionId - owning DSH session.
   */
  forSession(sessionId) {
    const list = []
    for (const share of this.shares.values()) {
      if (share.sessionId === sessionId || (share.aliases || []).includes(sessionId)) list.push(share)
    }
    return list.sort((a, b) => b.createdAt - a.createdAt)
  }

  /** All shares, newest first. */
  all() {
    return [...this.shares.values()].sort((a, b) => b.createdAt - a.createdAt)
  }

  /** @param {string} sessionId - owning DSH session. */
  activeForSession(sessionId) {
    return this.forSession(sessionId).filter((share) => share.status === 'active')
  }

  prune() {
    const all = [...this.shares.values()].sort((a, b) => b.createdAt - a.createdAt)
    const closed = all.filter((share) => share.status === 'closed')
    const keep = new Set(all.slice(0, MAX_SHARES).map((share) => share.id))
    // Drop the oldest closed shares first when over the cap.
    for (const share of closed.slice(100)) keep.delete(share.id)
    for (const id of [...this.shares.keys()]) {
      if (!keep.has(id)) this.shares.delete(id)
    }
  }
}

/** @param {any} share - a persisted record. */
function normalize(share) {
  return {
    id: share.id,
    token: share.token,
    sessionId: String(share.sessionId ?? ''),
    aliases: Array.isArray(share.aliases) ? share.aliases.filter((id) => typeof id === 'string' && id) : [],
    title: String(share.title ?? ''),
    friend: String(share.friend ?? '朋友'),
    note: String(share.note ?? ''),
    mode: share.mode === 'edit' ? 'edit' : 'copy',
    status: share.status === 'active' || share.status === 'closed' ? share.status : 'pending',
    createdAt: Number(share.createdAt) || Date.now(),
    approvedAt: Number(share.approvedAt) || 0,
    openedAt: Number(share.openedAt) || 0,
    closedAt: Number(share.closedAt) || 0,
    slice: Array.isArray(share.slice) ? share.slice : [],
    thread: Array.isArray(share.thread) ? share.thread : [],
    hostSeenAt: Number(share.hostSeenAt) || 0,
    lastGuestAt: Number(share.lastGuestAt) || 0,
    lastNudgeAt: Number(share.lastNudgeAt) || 0,
  }
}
