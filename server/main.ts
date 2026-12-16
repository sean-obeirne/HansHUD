// HansHUD proxy HTTP server: localhost only, no dependencies.
// Exposed to the tailnet with `tailscale serve` (see README).
import { createServer } from 'node:http'
import { USER_AGENT } from '../src/net.ts'
import { createProxy, type Fetcher } from './proxy.ts'

const PORT = Number(process.env.PORT ?? 8788)

const fetcher: Fetcher = async url => {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) })
  let body: unknown
  try {
    body = res.status === 200 ? await res.json() : undefined
  } catch {
    return { status: 502, body: undefined }
  }
  return { status: res.status, body }
}

const handle = createProxy(fetcher)

createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'X-User-Agent, Content-Type',
    'Access-Control-Max-Age': '86400',
  }
  if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end()
  if (req.method !== 'GET') return void res.writeHead(405, cors).end()
  const url = new URL(req.url ?? '/', 'http://localhost')
  const t0 = Date.now()
  const r = await handle(url.pathname, url.searchParams)
  res.writeHead(r.status, {
    ...cors,
    'Content-Type': 'application/json',
    'Cache-Control': r.maxAge ? `public, max-age=${r.maxAge}` : 'no-store',
  })
  res.end(JSON.stringify(r.body))
  console.log(`${r.status} ${url.pathname}${url.search} ${Date.now() - t0}ms`)
}).listen(PORT, '127.0.0.1', () => console.log(`HansHUD proxy on http://127.0.0.1:${PORT}`))
