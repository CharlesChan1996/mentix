import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Run against a throwaway home folder: the plugin keeps shares in ~/.mentix,
// and a test must neither read nor change the real ones.
const testHome = mkdtempSync(join(tmpdir(), 'mentix-harness-'))
process.env.USERPROFILE = testHome
process.env.HOME = testHome
const { apply } = await import('../index.js')

const sessions = new Map()
const listeners = new Map()
const disposers = []
let capturedRoute
const fetchRoutes = new Map()
const followed = []

const fakeSession = {
  id: 'session-1',
  deriveMessages: () => [
    { role: 'system', content: [{ type: 'text', text: 'SYSTEM PROMPT' }] },
    {
      role: 'user',
      content: [{ type: 'text', text: '帮我把这份方案收一下，ApiKey sk-abcdefghijklmnopqrstuvwxyz012345' }],
    },
    { role: 'assistant', content: [{ type: 'text', text: '好，我先看目录 C:\\Users\\alice\\proj' }] },
    { role: 'user', content: [{ type: 'text', text: '然后列一下三个要点' }] },
    { role: 'assistant', content: [{ type: 'text', text: '要点一、二、三' }] },
  ],
}
sessions.set('session-1', fakeSession)

const tools = new Map()
const agentsService = {
  get: (id) =>
    id === 'session-1'
      ? {
          id,
          followup: (message) => followed.push(message),
        }
      : undefined,
}

const ctx = {
  tools: {
    register(definition) {
      tools.set(definition.name, definition)
      return () => tools.delete(definition.name)
    },
  },
  sessions: { get: (id) => sessions.get(id) },
  on(name, listener) {
    listeners.set(name, [...(listeners.get(name) || []), listener])
    return () => {}
  },
  effect(callback) {
    disposers.push(callback())
  },
  inject(names, callback) {
    callback(ctx)
  },
  connection: {
    fetch: {
      register(route) {
        fetchRoutes.set(route.path, route)
        return () => fetchRoutes.delete(route.path)
      },
    },
  },
  get(name) {
    if (name === 'webServer') {
      return {
        register(route) {
          capturedRoute = route
          return () => {}
        },
      }
    }
    if (name === 'agents') return agentsService
    return undefined
  },
}

apply(ctx, { displayName: 'Alice', guestPort: 18999 })

assert.deepEqual([...tools.keys()].sort(), ['mentix_threads', 'share_to_friend'])
assert.equal(capturedRoute.kind, 'prefix')
assert.equal(capturedRoute.path, '/mentix/api')

// 1. The agent creates a pending share.
const created = await tools
  .get('share_to_friend')
  .execute(
    { friend: 'Bob', note: '帮我看看这三个要点', mode: 'copy', last_n_turns: 2 },
    { agent: { id: 'session-1' }, signal: new AbortController().signal },
  )
assert.equal(created.status, 'pending')
assert.equal(created.shared_messages, 4)
assert.ok(created.invite_url.startsWith('http://'))
assert.ok(!created.invite_url.includes('undefined'))

// 2. Guest cannot read or reply before approval.
const token = created.invite_url.split('/i/')[1]
let response = await fetch(`http://127.0.0.1:18999/i/${token}`)
assert.equal(response.status, 200)
assert.ok((await response.text()).includes('Mentix'))
let thread = await (await fetch(`http://127.0.0.1:18999/api/thread?token=${token}`)).json()
assert.equal(thread.status, 'pending')
assert.deepEqual(thread.slice, [])
assert.equal(thread.title, undefined, 'a pending share reveals no title')
let reply = await fetch('http://127.0.0.1:18999/api/reply', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token, text: '偷看', author: 'Bob' }),
})
assert.equal(reply.status, 409)

// 3. The panel (user) approves; the tool path cannot.
function panelRequest(method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body)
    const request = {
      method,
      url: path,
      on(event, handler) {
        if (event === 'data') handler(Buffer.from(payload))
        if (event === 'end') handler()
        return request
      },
      destroy() {},
    }
    const chunks = []
    const response = {
      statusCode: 0,
      headers: {},
      writeHead(status, headers) {
        this.statusCode = status
        this.headers = headers || {}
        return this
      },
      end(buffer) {
        if (buffer) chunks.push(Buffer.from(buffer))
        try {
          resolve({ status: this.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
        } catch (error) {
          reject(error)
        }
      },
    }
    Promise.resolve(capturedRoute.handler(request, response)).catch(reject)
  })
}

let panel = await panelRequest('GET', `/mentix/api/state?sessionId=session-1`)
assert.equal(panel.status, 200)
assert.equal(panel.body.shares.length, 1)
assert.equal(panel.body.shares[0].slice.length, 4)
assert.ok(panel.body.shares[0].slice[0].text.includes('[REDACTED_SECRET]'))
assert.ok(panel.body.shares[0].slice[1].text.includes('~\\proj'))

// The Desktop path: Connection exact Fetch routes.
assert.deepEqual([...fetchRoutes.keys()].sort(), ['/api/mentix/action', '/api/mentix/state', '/api/mentix/watch'])
let fetched = await fetchRoutes
  .get('/api/mentix/watch')
  .fetch(new Request('http://host/api/mentix/watch?sessionId=session-1'))
assert.equal(fetched.status, 200)
let fetchedBody = await fetched.json()
assert.equal(fetchedBody.shares.length, 1)
assert.equal(fetchedBody.shares[0].status, 'pending')
assert.equal(fetchedBody.hostVersion, '0.2.3')
fetched = await fetchRoutes
  .get('/api/mentix/state')
  .fetch(new Request('http://host/api/mentix/state?sessionId=some-other-id'))
fetchedBody = await fetched.json()
assert.equal(fetchedBody.shares.length, 0)
assert.equal(fetchedBody.others.length, 1, 'a share under another id is still offered')

fetched = await fetchRoutes.get('/api/mentix/action').fetch(
  new Request('http://host/api/mentix/action', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'approve', shareId: created.share_id, mode: 'edit', sessionId: 'some-other-id' }),
  }),
)
assert.equal(fetched.status, 200)
assert.equal((await fetched.json()).status, 'active')
fetched = await fetchRoutes
  .get('/api/mentix/watch')
  .fetch(new Request('http://host/api/mentix/watch?sessionId=some-other-id'))
assert.equal((await fetched.json()).shares.length, 1, 'approving from the panel teaches the share the panel id')

panel = await panelRequest('POST', '/mentix/api/action', { kind: 'approve', shareId: created.share_id, mode: 'edit' })
assert.equal(panel.status, 200)
assert.equal(panel.body.status, 'active')

// 4. Guest replies; edit mode relays the message to the agent.
thread = await (await fetch(`http://127.0.0.1:18999/api/thread?token=${token}`)).json()
assert.equal(thread.status, 'active')
assert.equal(thread.mode, 'edit')
assert.equal(thread.slice.length, 4)
assert.ok(thread.title && thread.title.length > 0, 'an approved share tells the page its title')

// The invite page is the chat page, and it is served with strict headers.
const page = await fetch(`http://127.0.0.1:18999/i/${token}`)
assert.equal(page.status, 200)
const pageHtml = await page.text()
assert.ok(pageHtml.includes('mx:markdown:start'), 'the chat page is served')
assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
assert.equal(page.headers.get('x-frame-options'), 'DENY')
assert.match(page.headers.get('content-security-policy') || '', /default-src 'none'/)
assert.equal(page.headers.get('x-content-type-options'), 'nosniff')
reply = await fetch('http://127.0.0.1:18999/api/reply', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token, text: '我看了一下，第二点可以再具体些', author: 'Bob' }),
})
assert.equal(reply.status, 200)
assert.equal(followed.length, 1)
assert.ok(followed[0].content[0].text.includes('Bob'))
assert.ok(followed[0].content[0].text.includes('第二点可以再具体些'))
assert.equal(followed[0].role, 'user')

// 5. The agent's answer is relayed back to the guest thread.
for (const listener of listeners.get('session/event') || []) {
  listener(fakeSession, {
    type: 'assistant/message',
    data: {
      message: { role: 'assistant', content: [{ type: 'text', text: '好的，第二点我补一版：先给结论，再给依据。' }] },
    },
  })
  listener(fakeSession, {
    type: 'user/message',
    data: { role: 'user', content: [{ type: 'text', text: 'Alice 自己在输入框里说的话' }] },
  })
}
thread = await (await fetch(`http://127.0.0.1:18999/api/thread?token=${token}`)).json()
const roles = thread.thread.map((message) => message.role)
assert.deepEqual(roles, ['system', 'friend', 'ai', 'host'])
assert.ok(thread.thread[2].text.includes('先给结论'))
assert.ok(!thread.thread.some((message) => message.text.includes('[Mentix 共享会话]')))

// 6. Tool can read the thread but cannot approve.
const listed = await tools.get('mentix_threads').execute({ messages: 6 }, { agent: { id: 'session-1' } })
assert.equal(listed.shares.length, 1)
assert.equal(listed.shares[0].status, 'active')
assert.equal(listed.shares[0].messages.length, 4)
assert.equal(listed.shares[0].messages[0].role, 'system')
assert.equal(listed.shares[0].messages[1].role, 'friend')

// 7. Copy mode does not wake the agent.
await panelRequest('POST', '/mentix/api/action', { kind: 'close', shareId: created.share_id })
thread = await (await fetch(`http://127.0.0.1:18999/api/thread?token=${token}`)).json()
assert.equal(thread.status, 'closed')
reply = await fetch('http://127.0.0.1:18999/api/reply', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token, text: '结束之后还能发吗', author: 'Bob' }),
})
assert.equal(reply.status, 410)
assert.equal(followed.length, 1)

// 8. Several guests share one timeline: the agent, the host and every guest.
{
  const create = async (friend, mode) => {
    const made = await tools
      .get('share_to_friend')
      .execute(
        { friend, note: '', mode, last_n_turns: 2 },
        { agent: { id: 'session-1' }, signal: new AbortController().signal },
      )
    return { id: made.share_id, token: made.invite_url.split('/i/')[1], friend, mode }
  }
  const approve = async (guest) => {
    const approved = await panelRequest('POST', '/mentix/api/action', {
      kind: 'approve',
      shareId: guest.id,
      mode: guest.mode,
    })
    assert.equal(approved.status, 200)
  }
  const open = async (friend, mode) => {
    const guest = await create(friend, mode)
    await approve(guest)
    return guest
  }
  const view = async (guest) =>
    await (await fetch(`http://127.0.0.1:18999/api/thread?token=${encodeURIComponent(guest.token)}`)).json()
  const say = async (guest, text, name) => {
    await new Promise((resolve) => setTimeout(resolve, 650)) // the page limits how fast one guest can send
    const response = await fetch('http://127.0.0.1:18999/api/reply', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: guest.token, text, author: name }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).thread
  }
  const lines = (page) => page.thread.filter((m) => m.role !== 'system').map((m) => `${m.role}:${m.author}:${m.text}`)
  const base = followed.length

  const carol = await open('Carol', 'edit')
  const dave = await open('Dave', 'edit')

  await say(carol, '周三上午我有空', 'Carol')
  await say(dave, '那我周三下午', 'Dave')
  assert.equal(followed.length - base, 2, 'each guest message is passed to the agent once')
  assert.ok(followed[base].content[0].text.includes('Carol'))
  assert.ok(followed[base + 1].content[0].text.includes('Dave'))

  // The agent answers once, and the host says something. Everyone is in the same room.
  for (const listener of listeners.get('session/event') || []) {
    listener(fakeSession, {
      type: 'assistant/message',
      data: { message: { role: 'assistant', content: [{ type: 'text', text: '好的：Carol 上午，Dave 下午。' }] } },
    })
    listener(fakeSession, {
      type: 'user/message',
      data: { role: 'user', content: [{ type: 'text', text: '就这么定' }] },
    })
  }

  const carolPage = await view(carol)
  const davePage = await view(dave)
  assert.deepEqual(lines(carolPage), [
    'friend:Carol:周三上午我有空',
    'peer:Dave:那我周三下午',
    'ai:Alice 的 AI:好的：Carol 上午，Dave 下午。',
    'host:Alice:就这么定',
  ])
  assert.deepEqual(lines(davePage), [
    'peer:Carol:周三上午我有空',
    'friend:Dave:那我周三下午',
    'ai:Alice 的 AI:好的：Carol 上午，Dave 下午。',
    'host:Alice:就这么定',
  ])
  assert.ok(
    !JSON.stringify(carolPage).includes('"from"') && !JSON.stringify(davePage).includes('"from"'),
    'a guest never sees another share id',
  )
  assert.ok(!JSON.stringify(carolPage).includes(dave.id) && !JSON.stringify(carolPage).includes(dave.token))

  // A third guest joins late. What was said so far is in the context the new share starts from,
  // taken from the agent's own session, where the relayed guest messages are kept.
  fakeSession.snapshotEvents = () => [
    ...followed
      .slice(base, base + 2)
      .map((m) => ({ type: 'user/message', data: { role: 'user', source: { kind: 'user' }, content: m.content } })),
    {
      type: 'assistant/message',
      data: {
        message: {
          role: 'assistant',
          source: { kind: 'model' },
          content: [{ type: 'text', text: '好的：Carol 上午，Dave 下午。' }],
        },
      },
    },
    {
      type: 'user/message',
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '就这么定' }] },
    },
  ]
  const erin = await open('Erin', 'edit')
  const erinPage = await view(erin)
  assert.deepEqual(
    erinPage.slice.map((m) => `${m.role}:${m.author || ''}:${m.text}`),
    [
      'user:Carol:周三上午我有空',
      'user:Dave:那我周三下午',
      'assistant::好的：Carol 上午，Dave 下午。',
      'user::就这么定',
    ],
    'the context shows each guest by name, without the relay wrapper',
  )
  assert.deepEqual(lines(erinPage), [], 'nothing is repeated on the timeline')
  const carolAfter = await view(carol)
  assert.ok(
    carolAfter.thread.some((m) => m.role === 'system' && m.text.includes('Erin 加入了这次对话')),
    'the others are told',
  )
  await say(erin, '我也加入', 'Erin')
  assert.ok(lines(await view(carol)).includes('peer:Erin:我也加入'))
  assert.ok(lines(await view(dave)).includes('peer:Erin:我也加入'))
  assert.equal(followed.length - base, 3)

  // The host's panel counts only what each guest wrote through their own link.
  const state = await (
    await fetchRoutes.get('/api/mentix/watch').fetch(new Request('http://host/api/mentix/watch?sessionId=session-1'))
  ).json()
  const rows = Object.fromEntries(state.shares.map((row) => [row.friend, row.newReplies]))
  assert.equal(rows.Carol, 1)
  assert.equal(rows.Dave, 1)
  assert.equal(rows.Erin, 1)

  // A host comment from the panel reaches every guest.
  await panelRequest('POST', '/mentix/api/action', { kind: 'post', shareId: carol.id, text: '大家注意时间' })
  for (const guest of [carol, dave, erin]) {
    assert.ok(lines(await view(guest)).includes('host:Alice:大家注意时间'), `${guest.friend} sees the host comment`)
  }

  // A guest who leaves is announced, and the rest carry on.
  await panelRequest('POST', '/mentix/api/action', { kind: 'close', shareId: dave.id })
  assert.ok((await view(carol)).thread.some((m) => m.role === 'system' && m.text.includes('Dave 离开了这次对话')))
  await say(carol, '那我们继续', 'Carol')
  assert.ok(lines(await view(erin)).includes('peer:Carol:那我们继续'))
  assert.ok(!lines(await view(dave)).includes('peer:Carol:那我们继续'), 'someone who left stops getting messages')

  // Something said while a share waits for approval reaches that guest once, however many shares hold it.
  const gina = await create('Gina', 'edit')
  await say(carol, '补一句', 'Carol')
  await say(erin, '我同意', 'Erin')
  await approve(gina)
  assert.deepEqual(lines(await view(gina)), ['peer:Carol:补一句', 'peer:Erin:我同意'])

  // The context a new share starts from shows a relayed guest message as that guest.
  fakeSession.snapshotEvents = () => [
    {
      type: 'user/message',
      data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Alice 开头的问题' }] },
    },
    {
      type: 'user/message',
      data: {
        role: 'user',
        source: { kind: 'user' },
        content: [{ type: 'text', text: followed[base].content[0].text }],
      },
    },
    {
      type: 'assistant/message',
      data: { message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: '记下了' }] } },
    },
  ]
  const frank = await open('Frank', 'copy')
  const frankPage = await view(frank)
  const relayedInSlice = frankPage.slice.find((m) => m.author === 'Carol')
  assert.ok(relayedInSlice, 'the earlier guest message is in the new share as Carol')
  assert.equal(relayedInSlice.text, '周三上午我有空')
  delete fakeSession.snapshotEvents
}

for (const dispose of disposers) {
  if (typeof dispose === 'function') dispose()
}
await new Promise((resolve) => setTimeout(resolve, 120))
rmSync(testHome, { recursive: true, force: true })
console.log(
  'host harness OK: share -> approve -> guest reply -> agent relay -> guest sees answer -> three guests, one timeline',
)
