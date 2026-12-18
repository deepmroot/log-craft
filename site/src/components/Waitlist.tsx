import { useState } from 'react'

/** Pro waitlist: the same newsletter endpoint as log (rewritten to listeningkit.com by vercel.json). */
export default function Waitlist() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setState('sending')
    try {
      const r = await fetch('/api/kit/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, offer: 'log-craft-pro' }) })
      setState(r.ok ? 'done' : 'error')
    } catch {
      setState('error')
    }
  }
  if (state === 'done') return <p className="rounded-xl bg-white/15 px-4 py-3 font-bold text-white">You're on the list. We'll email you when Pro opens.</p>
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.com" aria-label="Email"
        className="min-w-0 flex-1 rounded-xl border-0 bg-white px-4 py-3 text-[15px] text-ink outline-none ring-2 ring-transparent focus:ring-brand-300" />
      <button disabled={state === 'sending'} className="shadow-hard rounded-xl bg-ink px-5 py-3 text-[15px] font-bold text-white hover:bg-black disabled:opacity-60">
        {state === 'sending' ? 'Joining…' : 'Join the waitlist'}
      </button>
      {state === 'error' && <p className="text-[13px] text-white sm:basis-full">That didn't go through. Try again in a minute.</p>}
    </form>
  )
}
