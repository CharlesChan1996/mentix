/**
 * The small HTTP server that serves the invite page a real person opens.
 * It is independent of the DSH Web GUI: it binds the LAN address so a friend
 * can open `http://<lan-ip>:<port>/i/<token>` from any device on the network,
 * or from a tunnel that forwards the port.
 */
import { createServer } from 'node:http'

const MAX_BODY_BYTES = 64 * 1024

/**
 * @param {object} options
 * @param {string} options.html - the invite page served for every /i/<token> path.
 * @param {(token: string) => Promise<{ status: number, body: unknown }>} options.getThread
 * @param {(input: { token: string, text: string, author: string }) => Promise<{ status: number, body: unknown }>} options.postReply
 * @returns {import('node:http').Server} a server that is not yet listening.
 */
export function createGuestServer(options) {
  const { html, getThread, postReply } = options

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://mentix.invalid')
      if (request.method === 'GET' && (url.pathname === '/i' || url.pathname.startsWith('/i/'))) {
        return send(response, 200, 'text/html; charset=utf-8', html)
      }
      if (request.method === 'GET' && url.pathname === '/api/thread') {
        const result = await getThread(url.searchParams.get('token') ?? '')
        return sendJson(response, result.status, result.body)
      }
      if (request.method === 'POST' && url.pathname === '/api/reply') {
        const body = await readJson(request)
        if (body === undefined) return sendJson(response, 400, { error: '请求格式不对。' })
        const result = await postReply({
          token: typeof body.token === 'string' ? body.token : '',
          text: typeof body.text === 'string' ? body.text : '',
          author: typeof body.author === 'string' ? body.author : '',
        })
        return sendJson(response, result.status, result.body)
      }
      if (request.method === 'GET' && url.pathname === '/healthz') {
        return sendJson(response, 200, { ok: true })
      }
      return sendJson(response, 404, { error: '没有这个页面。' })
    } catch (error) {
      console.error('[mentix] guest request failed:', error)
      return sendJson(response, 500, { error: '服务器出错了。' })
    }
  })
}

/** @param {import('node:http').ServerResponse} response */
function sendJson(response, status, body) {
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(body))
}

/** @param {import('node:http').ServerResponse} response */
function send(response, status, contentType, text) {
  const payload = Buffer.from(text, 'utf8')
  response.writeHead(status, {
    'content-type': contentType,
    'content-length': payload.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    // The invite token is in the page address. Keep it out of referrers, keep
    // the page out of frames, and let it load nothing from other origins.
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'content-security-policy':
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  })
  response.end(payload)
}

/** @param {import('node:http').IncomingMessage} request */
function readJson(request) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        request.destroy()
        resolve(undefined)
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        resolve(undefined)
      }
    })
    request.on('error', () => resolve(undefined))
  })
}
