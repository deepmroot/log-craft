// The site is static. Only the Pro waitlist needs a server: each address is kept once, in a private KV store.
//   npx wrangler kv key list --binding WAITLIST --remote     lists who joined
const MAX_BODY = 2048
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/

async function join(request, env) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } })
  const { success } = await env.JOIN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
  if (!success) return Response.json({ error: 'slow_down' }, { status: 429 })
  const origin = request.headers.get('origin')
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'wrong_origin' }, { status: 403 })
  const text = await request.text()
  if (text.length > MAX_BODY) return Response.json({ error: 'too_long' }, { status: 413 })
  let email
  try {
    email = String(JSON.parse(text).email ?? '').trim().toLowerCase()
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 })
  }
  if (email.length > 254 || !EMAIL.test(email)) return Response.json({ error: 'invalid_email' }, { status: 400 })
  if ((await env.WAITLIST.get(email)) === null) await env.WAITLIST.put(email, JSON.stringify({ joined: new Date().toISOString() }))
  return Response.json({ ok: true })
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/waitlist') return join(request, env)
    if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
