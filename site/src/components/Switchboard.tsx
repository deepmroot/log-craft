import { useEffect, useState } from 'react'

/** The router as a switchboard: pick an ingredient, watch the request try each provider in order. */
type Hop = { name: string; kind: 'free' | 'key' | 'paid'; note?: string }
const ROUTES: { cap: string; ask: string; hops: Hop[]; found: number; result: string }[] = [
  { cap: 'Footage', ask: '"city skyline at dawn, 1950s"', hops: [{ name: 'Internet Archive', kind: 'free' }, { name: 'Wikimedia Commons', kind: 'free' }, { name: 'NASA', kind: 'free' }, { name: 'Pixabay', kind: 'key', note: 'free key' }, { name: 'Veo 3.1', kind: 'paid' }], found: 0, result: 'On Guard! (1956) · Prelinger Archives · public domain' },
  { cap: 'Photo', ask: '"Alan Turing, 1930s"', hops: [{ name: 'Wikimedia Commons', kind: 'free' }, { name: 'Openverse', kind: 'free' }, { name: 'Seedream 4.5', kind: 'paid' }], found: 0, result: 'Alan Turing aged 16 · Wikimedia Commons · public domain' },
  { cap: 'Music', ask: '"slow build, 100 BPM"', hops: [{ name: 'Openverse', kind: 'free', note: 'Jamendo, ccMixter' }, { name: 'Stable Audio', kind: 'paid' }, { name: 'ElevenLabs Music', kind: 'paid' }], found: 0, result: 'The Shining · Mezhdunami · CC BY 3.0, credited' },
  { cap: 'Voice', ask: '"Every video you want to make…"', hops: [{ name: 'Kokoro', kind: 'free', note: 'on your machine' }, { name: 'ElevenLabs', kind: 'paid' }], found: 0, result: 'Kokoro am_michael · Apache-2.0 · $0' },
  { cap: 'Sound', ask: '"film projector, close"', hops: [{ name: 'log-craft library', kind: 'free' }, { name: 'Freesound (CC0)', kind: 'free' }, { name: 'ElevenLabs SFX', kind: 'paid' }], found: 0, result: 'sfx-projector · log-craft library · CC0' },
  { cap: 'AI video', ask: '"a CRT monitor glowing in the dark"', hops: [{ name: 'Library first', kind: 'free' }, { name: 'Wan 2.7', kind: 'paid' }, { name: 'Veo 3.1', kind: 'paid' }], found: 1, result: 'Wan 2.7 · 4 s · $0.20 · labelled AI in the credits' },
]

export default function Switchboard() {
  const [cap, setCap] = useState(0)
  const [step, setStep] = useState(-1)
  const r = ROUTES[cap]
  useEffect(() => {
    setStep(-1)
    let k = -1
    const id = setInterval(() => {
      k += 1
      setStep(k)
      if (k >= r.found) clearInterval(id)
    }, 520)
    return () => clearInterval(id)
  }, [cap, r.found])
  return (
    <div className="overflow-hidden rounded-[28px] bg-white text-ink shadow-2xl">
      <div className="flex flex-wrap gap-1 border-b border-slate-100 p-2" role="tablist">
        {ROUTES.map((x, i) => (
          <button key={x.cap} role="tab" aria-selected={i === cap} onClick={() => setCap(i)}
            className={`rounded-xl px-3.5 py-2 text-[14px] font-medium transition ${i === cap ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{x.cap}</button>
        ))}
      </div>
      <div className="p-6">
        <div className="text-[13px] text-slate-400">request</div>
        <div className="mt-1 text-[18px] font-bold">{r.cap.toLowerCase()} · {r.ask}</div>
        <div className="mt-5 space-y-2">
          {r.hops.map((h, i) => {
            const tried = i <= step
            const hit = i === r.found && step >= r.found
            const skipped = tried && !hit
            return (
              <div key={h.name} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 transition-all duration-500 ${hit ? 'border-brand-500 bg-brand-50' : skipped ? 'border-slate-100 bg-slate-50' : 'border-slate-100'}`}>
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold transition ${hit ? 'bg-brand-600 text-white' : skipped ? 'bg-slate-200 text-slate-500' : 'bg-slate-100 text-slate-400'}`}>{hit ? '✓' : skipped ? '–' : i + 1}</span>
                <span className={`font-medium ${skipped ? 'text-slate-400' : ''}`}>{h.name}</span>
                {h.note && <span className="text-[13px] text-slate-400">{h.note}</span>}
                <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[12px] font-medium ${h.kind === 'free' ? 'bg-emerald-50 text-emerald-700' : h.kind === 'key' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>{h.kind === 'free' ? 'free' : h.kind === 'key' ? 'free key' : 'needs --spend'}</span>
              </div>
            )
          })}
        </div>
        <div className={`mt-5 rounded-2xl bg-night px-4 py-3 text-[14px] text-chalk transition-all duration-500 ${step >= r.found ? 'opacity-100' : 'opacity-0'}`}>
          <span className="text-teal">credits.json</span> · {r.result}
        </div>
      </div>
    </div>
  )
}
