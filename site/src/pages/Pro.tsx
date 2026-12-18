import { useState, type ReactNode } from 'react'
import { Link } from '../router'
import { Button, Eyebrow, Sticker } from '../components/ui'
import { Projector, Reveal, useInView } from '../components/fx'
import { ASSETS } from '../components/LibraryGrid'
import Waitlist from '../components/Waitlist'

/** log-craft Pro: the same open-source tool, with our keys, credits and the full library. No feature is Pro-only. */

const REPO = 'https://github.com/deepmroot/log-craft'
const MARGIN = 1.3

const gets: [string, string, ReactNode][] = [
  ['01', 'One key for every paid model', <>Veo, Seedance, Wan, FLUX, Seedream, ElevenLabs voice, music and sound effects, Stable Audio. No accounts at each studio, no keys to manage: log-craft routes every paid request through Pro.</>],
  ['02', 'The full library', <>Footage, film textures, light leaks, burns, transitions, LUTs, music and sound in 4K and HD, made by us or licensed for members, each one cleared for your films and credited automatically.</>],
  ['03', 'Credits, not a subscription', <>Top up when you need to. Each asset is billed at the provider's real cost, taken from your balance, and refunded if the job fails.</>],
  ['04', 'Every cent on the record', <>A ledger of every job: what was made, by which model, what it cost. <code>providers</code> shows your balance, the router logs each spend.</>],
]

const steps: [string, string, ReactNode][] = [
  ['1', 'Get a key', <>Sign up, and you get one log-craft Pro API key.</>],
  ['2', 'Add it to log-craft', <>Put it in <code>.env</code>: <code>LOGCRAFT_API_KEY</code> and <code>LOGCRAFT_API_URL</code>. Run <code>doctor</code> to check the connection.</>],
  ['3', 'Top up credits', <>Pay with card through Stripe, any amount from $5 to $500. Credits land as soon as the payment clears.</>],
  ['4', 'Ask your agent', <>Nothing else changes. When a film needs a paid shot, voice or track, it runs through Pro and you see the cost first.</>],
]

// Provider list prices (US$) we've measured or that providers publish, and what they cost through Pro.
const prices: [string, string, number, string][] = [
  ['AI image', 'FLUX schnell', 0.003, 'per image'],
  ['AI image', 'Seedream 4.5', 0.04, 'per image'],
  ['AI video', 'Wan 2.2', 0.4, 'per clip'],
  ['AI video', 'Veo 3.1, 1080p', 0.2, 'per second'],
  ['Voice', 'ElevenLabs', 0.3, 'per 1,000 characters'],
  ['Music', 'ElevenLabs', 0.5, 'per track'],
  ['Sound effect', 'ElevenLabs or Stable Audio', 0.05, 'per sound'],
]

const usd = (n: number) => (n < 0.1 ? `$${n.toFixed(3).replace(/0$/, '')}` : `$${n.toFixed(2)}`)

const compare: [string, string, string][] = [
  ['Every command, MCP tool, effect and REA', 'Yes', 'Yes'],
  ['Free footage, photos, music, Kokoro voice', 'Yes', 'Yes'],
  ['Starter library (grain, leaks, burns, chalk, LUTs, sounds)', 'Yes', 'Yes'],
  ['Paid models (Veo, Seedance, FLUX, ElevenLabs…)', 'With your own keys', 'One key, our credits'],
  ['Full library: 4K footage, packs, music and sound', 'No', 'Yes'],
  ['Billing', 'Each provider bills you', 'One balance, one ledger'],
  ['Runs on your machine', 'Yes', 'Yes, only paid generations use the gateway'],
]

const qa: [string, ReactNode][] = [
  ['Is anything locked without Pro?', <>No, never. Every feature is in the MIT repo. Pro saves you the keys, the accounts and the hunting for assets.</>],
  ['What does it cost?', <>Nothing to join, no monthly fee. You pay for what you make: the provider's cost plus {Math.round((MARGIN - 1) * 100)}% to run the service. Free sources stay free.</>],
  ['How is a job charged?', <>Before a job runs, its estimated price is held on your balance. When it finishes, you pay the provider's real cost (plus our share) and the rest of the hold comes back. A failed job is refunded in full.</>],
  ['Can I still use my own keys?', <>Yes. A provider you have a key for always runs directly on your key; Pro only steps in for the ones you don't.</>],
  ['Where do my files go?', <>Your edit, your footage and your renders stay on your machine. Only the paid generations pass through the gateway, and the files they make are served to you alone.</>],
  ['Will my agent spend credits without asking?', <>No. Paid providers run only with <b>--spend</b> (MCP <b>spend</b>), which your agent asks you for first, and the price is shown before it runs.</>],
  ['When does it open?', <>Soon. Join the waitlist and we'll email you once, when it does.</>],
]

export default function Pro() {
  return (
    <div>
      <section className="sky relative -mt-[68px] overflow-hidden pb-40 pt-36 text-white">
        <div className="halftone absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-40 bg-gradient-to-b from-transparent via-[#16264a]/60 to-night" />
        <Sticker colour="orange" rotate={-14} className="absolute left-[3%] top-36 hidden w-20 xl:block" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <div className="mb-4 inline-block rounded-full bg-white/20 px-3 py-1 text-[12px] font-bold uppercase tracking-wider">log-craft Pro · coming soon</div>
            <h1 className="text-[48px] font-black leading-[1.02] tracking-tight sm:text-[72px]">
              Same tool. <span className="sketch-word">Our keys.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[19px] text-white/90">Every paid model behind one key, the full library of footage, textures and sound, and credits you top up when you need them. Nothing in log-craft is locked; Pro just means no setup.</p>
            <div className="mt-9 max-w-md"><Waitlist /></div>
            <p className="mt-3 text-[13px] text-white/75">No card to join. One email when Pro opens.</p>
          </div>
          <KeyStack />
        </div>
      </section>

      <Receipts />
      <Calculator />

      <section className="bg-white py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <Eyebrow>What Pro holds</Eyebrow>
            <h2 className="text-[40px] font-black tracking-tight sm:text-[52px]">Everything you'd have to <span className="sketch-word-light">set up</span> yourself</h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {gets.map(([icon, t, body], i) => (
              <Reveal key={t} delay={i * 80}>
                <div className="h-full rounded-3xl bg-brand-50/70 p-7 ring-1 ring-brand-100">
                  <div className="chalk text-[34px] leading-none text-brand-600">{icon}</div>
                  <h3 className="mt-3 text-[22px] font-black">{t}</h3>
                  <p className="mt-2 leading-relaxed text-slate-600">{body}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <LibraryStrip />
        </div>
      </section>

      <section className="relative overflow-hidden bg-brand-50/60 py-24">
        <div className="grid-lines absolute inset-0 opacity-50" />
        <div className="relative mx-auto max-w-6xl px-6">
          <Eyebrow>How to use it</Eyebrow>
          <h2 className="text-[40px] font-black tracking-tight sm:text-[52px]">Four steps, then <span className="chalk font-normal text-brand-600">forget it</span></h2>
          <div className="mt-12 grid gap-4 md:grid-cols-4">
            {steps.map(([n, t, body]) => (
              <div key={n} className="btn-blue shadow-hard rounded-2xl bg-gradient-to-b from-brand-500 to-brand-700 p-6 text-white">
                <div className="chalk text-[36px] leading-none">Step {n}</div>
                <div className="mt-2 text-[18px] font-black">{t}</div>
                <p className="mt-2 text-[14px] leading-relaxed text-white/85 [&_code]:rounded [&_code]:bg-white/15 [&_code]:px-1">{body}</p>
              </div>
            ))}
          </div>
          <pre className="mt-8 overflow-x-auto rounded-2xl bg-ink p-5 text-[14px] leading-relaxed text-slate-200"><span className="text-slate-500"># .env</span>{'\n'}LOGCRAFT_API_KEY=lc_live_…{'\n'}LOGCRAFT_API_URL=&lt;from your account page&gt;{'\n\n'}<span className="text-slate-500">$ bun bin/logCraft.ts providers</span>{'\n'}video  veo-3.1        via log-craft Pro   $0.26/s{'\n'}voice  elevenlabs     via log-craft Pro   $0.39/1k chars{'\n'}balance $24.61</pre>
        </div>
      </section>

      <UnderTheHood />

      <section id="pro-pricing" className="bg-white py-24">
        <div className="mx-auto max-w-5xl px-6">
          <div className="text-center">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="text-[40px] font-black tracking-tight sm:text-[52px]">Pay for what you <span className="sketch-word-light">make</span></h2>
            <p className="mx-auto mt-4 max-w-2xl text-[17px] text-slate-500">No plans, no monthly fee. Top up from $5 to $500 by card. Each job costs the provider's price plus {Math.round((MARGIN - 1) * 100)}%, settled on the real cost after it runs.</p>
          </div>
          <div className="mt-12 overflow-hidden rounded-3xl ring-1 ring-slate-200">
            <table className="w-full text-left text-[15px]">
              <thead className="bg-slate-50 text-[13px] uppercase tracking-wider text-slate-500">
                <tr><th className="px-5 py-3">What</th><th className="px-5 py-3">Model</th><th className="px-5 py-3 text-right">Provider</th><th className="px-5 py-3 text-right">Through Pro</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prices.map(([what, model, p, per]) => (
                  <tr key={model + what}>
                    <td className="px-5 py-3 font-bold">{what}</td>
                    <td className="px-5 py-3 text-slate-600">{model}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-500">{usd(p)}</td>
                    <td className="px-5 py-3 text-right tabular-nums font-bold text-brand-700">{usd(p * MARGIN)} <span className="font-normal text-slate-400">{per}</span></td>
                  </tr>
                ))}
                <tr className="bg-brand-50/60"><td className="px-5 py-3 font-bold">Free sources</td><td className="px-5 py-3 text-slate-600">Archives, Openverse, Kokoro voice, starter library</td><td className="px-5 py-3 text-right">$0</td><td className="px-5 py-3 text-right font-bold text-brand-700">$0</td></tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-center text-[13px] text-slate-400">Provider prices change; Pro reads OpenRouter's live prices daily and bills the real cost. Example: a 4-second Veo 3.1 shot at 1080p cost us $0.80, so $1.04 through Pro.</p>

          <div className="mt-16 overflow-hidden rounded-3xl ring-1 ring-slate-200">
            <table className="w-full text-left text-[15px]">
              <thead className="bg-slate-50 text-[13px] uppercase tracking-wider text-slate-500">
                <tr><th className="px-5 py-3"></th><th className="px-5 py-3">Open source · $0</th><th className="px-5 py-3 text-brand-700">Pro · credits</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {compare.map(([row, free, pro]) => (
                  <tr key={row}><td className="px-5 py-3 font-bold">{row}</td><td className="px-5 py-3 text-slate-600">{free}</td><td className="px-5 py-3 text-slate-800">{pro}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-brand-50/60 py-24">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-center text-[40px] font-black tracking-tight">Pro questions</h2>
          <div className="mt-10 divide-y divide-slate-100 rounded-3xl bg-white px-6 ring-1 ring-slate-100">
            {qa.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-[17px] font-bold">
                  {q}<span className="text-brand-600 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-gradient-to-br from-brand-500 to-brand-800 py-24 text-center text-white">
        <div className="relative mx-auto max-w-2xl px-6">
          <div className="chalk text-[44px] leading-none sm:text-[60px]">be first in</div>
          <p className="mt-4 text-white/85">Or start now for free with your own keys.</p>
          <div className="mx-auto mt-8 max-w-md"><Waitlist /></div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button href={REPO} variant="white">Star it on GitHub</Button>
            <Link href="/library" className="rounded-xl px-5 py-3 text-[15px] font-bold text-white underline decoration-dashed underline-offset-4">See the library →</Link>
          </div>
        </div>
      </section>
    </div>
  )
}

/** Without Pro: six accounts, six keys. With Pro: one. The rows strike through in chalk as it comes into view. */
function KeyStack() {
  const [ref, on] = useInView<HTMLDivElement>(0.4)
  const keys = ['OPENROUTER_API_KEY', 'ELEVENLABS_API_KEY', 'FAL_KEY', 'PIXABAY_KEY', 'COVERR_API_KEY', 'STRIPE / BILLING x 5']
  return (
    <div ref={ref} className="relative">
      <div className="shadow-hard rounded-[26px] bg-ink p-6 font-mono text-[14px] text-slate-300">
        <div className="mb-4 flex items-center gap-2 text-[12px] text-slate-500"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-yellow-400" /><span className="h-2.5 w-2.5 rounded-full bg-green-400" /><span className="ml-2">.env</span></div>
        {keys.map((k, i) => (
          <div key={k} className="relative py-1.5">
            <span className={`transition-opacity duration-500 ${on ? 'opacity-60' : ''}`} style={{ transitionDelay: `${300 + i * 140}ms` }}>{k}=<span className="text-slate-500">••••••••••</span></span>
            <span className="absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-burn/80 transition-[width] duration-500 ease-out" style={{ width: on ? '100%' : '0%', transitionDelay: `${300 + i * 140}ms` }} />
          </div>
        ))}
        <div className={`mt-4 rounded-xl bg-brand-600/20 px-3 py-3 text-white ring-1 ring-brand-400/40 transition-all duration-700 ${on ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`} style={{ transitionDelay: '1300ms' }}>
          LOGCRAFT_API_KEY=<span className="text-teal">lc_live_••••</span>
        </div>
      </div>
      <span className={`chalk absolute -bottom-10 right-4 rotate-[-4deg] text-[34px] text-white transition-opacity duration-700 ${on ? 'opacity-100' : 'opacity-0'}`} style={{ transitionDelay: '1700ms' }}>that's the whole setup</span>
    </div>
  )
}

/** Real assets made through log-craft's router, with what they really cost. */
function Receipts() {
  const items = [
    { kind: 'AI video', model: 'Veo 3.1 · 4 s · 1080p', prompt: 'Extreme close-up, slow dolly push-in across a 1950s mainframe control panel: amber indicator lamps, worn toggle switches, tape reels out of focus. Warm tungsten light, 35mm grain.', cost: 0.8, video: '/pro/veo.mp4', poster: '/pro/veo.jpg' },
    { kind: 'AI image', model: 'Seedream 4.5 · 1 image', prompt: 'A 1950s computer room, warm tungsten light, film grain, wide shot.', cost: 0.04, image: '/pro/seedream.jpg' },
  ]
  return (
    <section className="grain relative -mt-px overflow-hidden bg-night pb-28 pt-16">
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="max-w-2xl">
          <Eyebrow dark>Receipts</Eyebrow>
          <h2 className="text-[40px] font-black leading-tight tracking-tight text-chalk sm:text-[52px]">One sentence in, a shot out, <span className="chalk font-normal text-burn">and the bill</span></h2>
          <p className="mt-4 text-[17px] text-chalk/70">Both made by log-craft's router for a documentary about early computers, logged with their real cost, credited and marked as AI.</p>
        </div>
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {items.map((it, i) => (
            <Reveal key={it.kind} delay={i * 120}>
              <div className="rounded-[22px] bg-white/[0.04] p-3 ring-1 ring-white/10">
                {it.video ? <Projector src={it.video} poster={it.poster!} /> : <img src={it.image} alt={it.prompt} className="aspect-video w-full rounded-xl object-cover" loading="lazy" />}
                <div className="p-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="text-[13px] font-bold uppercase tracking-wider text-teal">{it.kind} · {it.model}</div>
                    <div className="text-right tabular-nums"><span className="text-[13px] text-chalk/50 line-through decoration-chalk/30">{usd(it.cost)}</span> <span className="text-[22px] font-black text-chalk">{usd(it.cost * MARGIN)}</span> <span className="text-[12px] text-chalk/50">with Pro</span></div>
                  </div>
                  <p className="mt-2 font-mono text-[13px] leading-relaxed text-chalk/65">"{it.prompt}"</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/** What a film costs: pick a kind of film or set the parts yourself. */
function Calculator() {
  const parts = [
    { id: 'video', label: 'AI video', unit: 'seconds', price: 0.2, max: 60, note: 'Veo 3.1, 1080p' },
    { id: 'image', label: 'AI images', unit: 'images', price: 0.04, max: 40, note: 'Seedream 4.5' },
    { id: 'voice', label: 'Narration', unit: 'words', price: 0.3 / 1000 * 6, max: 600, note: 'ElevenLabs, about 6 characters a word' },
    { id: 'music', label: 'Music', unit: 'tracks', price: 0.5, max: 4, note: 'ElevenLabs' },
    { id: 'sfx', label: 'Sound effects', unit: 'sounds', price: 0.05, max: 30, note: 'ElevenLabs or Stable Audio' },
  ] as const
  type Mix = Record<(typeof parts)[number]['id'], number>
  const presets: [string, Mix][] = [
    ['Free film', { video: 0, image: 0, voice: 0, music: 0, sfx: 0 }],
    ['30 s launch trailer', { video: 16, image: 4, voice: 60, music: 1, sfx: 8 }],
    ['60 s documentary', { video: 24, image: 10, voice: 150, music: 1, sfx: 6 }],
    ['3 min AI short', { video: 60, image: 20, voice: 400, music: 2, sfx: 20 }],
  ]
  const [mix, setMix] = useState<Mix>(presets[1]![1])
  const [preset, setPreset] = useState(presets[1]![0])
  const total = parts.reduce((t, p) => t + mix[p.id] * p.price, 0)
  return (
    <section className="relative overflow-hidden bg-brand-50/60 py-24">
      <div className="grid-lines absolute inset-0 opacity-50" />
      <div className="relative mx-auto max-w-6xl px-6">
        <Eyebrow>What a film costs</Eyebrow>
        <h2 className="text-[40px] font-black tracking-tight sm:text-[52px]">Price your <span className="sketch-word-light">next film</span></h2>
        <p className="mt-3 max-w-2xl text-[17px] text-slate-500">Archive footage, Openverse music, the Kokoro voice and the starter library are free. You only pay for what a model makes.</p>
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-3xl bg-white p-7 shadow-xl ring-1 ring-slate-100">
            <div className="flex flex-wrap gap-2">
              {presets.map(([n, m]) => (
                <button key={n} onClick={() => { setMix(m); setPreset(n) }} className={`rounded-full px-4 py-2 text-[14px] font-bold transition ${preset === n ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'}`}>{n}</button>
              ))}
            </div>
            <div className="mt-7 space-y-6">
              {parts.map((p) => (
                <div key={p.id}>
                  <div className="flex items-baseline justify-between text-[15px]">
                    <span className="font-bold">{p.label} <span className="font-normal text-slate-400">· {p.note}</span></span>
                    <span className="tabular-nums text-slate-600">{mix[p.id]} {mix[p.id] === 1 ? p.unit.replace(/s$/, '') : p.unit}</span>
                  </div>
                  <input type="range" min={0} max={p.max} value={mix[p.id]} onChange={(e) => { setMix({ ...mix, [p.id]: Number(e.target.value) }); setPreset('') }} className="mt-2 w-full accent-brand-600" aria-label={p.label} />
                </div>
              ))}
            </div>
          </div>
          <div className="btn-blue shadow-hard relative flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-800 p-8 text-white">
            <div>
              <div className="text-[13px] font-bold uppercase tracking-wider text-white/70">This film through Pro</div>
              <div className="mt-3 text-[72px] font-black leading-none tabular-nums">{usd2(total * MARGIN)}</div>
              <div className="mt-2 text-[15px] text-white/75">{usd2(total)} at provider prices, plus {Math.round((MARGIN - 1) * 100)}%</div>
            </div>
            <div className="mt-8 space-y-1.5 text-[14px] text-white/80">
              {parts.filter((p) => mix[p.id]).map((p) => (
                <div key={p.id} className="flex justify-between tabular-nums"><span>{p.label}</span><span>{usd2(mix[p.id] * p.price * MARGIN)}</span></div>
              ))}
              {!parts.some((p) => mix[p.id]) && <div className="chalk text-[26px] text-white">free, start to finish</div>}
            </div>
            <p className="mt-6 text-[12px] text-white/60">Estimates from today's provider prices. You're billed each job's real cost.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

/** A row of real library assets, so "the library" is something you can see. */
function LibraryStrip() {
  const picks = ASSETS.filter((a) => a.preview).slice(0, 8)
  return (
    <div className="mt-12 rounded-3xl bg-ink p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="text-white"><div className="text-[13px] font-bold uppercase tracking-wider text-teal">From the library</div><div className="mt-1 text-[15px] text-white/70">{ASSETS.length} assets free today. Pro adds 4K footage, packs, music and sound.</div></div>
        <Link href="/library" className="text-[14px] font-bold text-teal hover:text-white">Browse the library →</Link>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {picks.map((a) => (
          <div key={a.id} className="group">
            <img src={a.preview} alt={a.name} loading="lazy" className="aspect-square w-full rounded-xl object-cover ring-1 ring-white/10 transition group-hover:ring-teal" />
            <div className="mt-1.5 truncate text-[12px] text-white/60">{a.name}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

const usd2 = (n: number) => `$${n.toFixed(2)}`

/** How a request actually runs, free and through Pro: the same router, a different key. */
function UnderTheHood() {
  const router: [string, ReactNode][] = [
    ['Lists every provider', <>that can make it: footage, photo, music, voice, sound, AI image or video.</>],
    ['Orders them', <>free first by default, or by quality, speed, your own order or a price cap.</>],
    ['Tries them in turn', <>and falls back to the next one if a provider fails.</>],
    ['Asks before it spends', <>paid providers run only with <code>--spend</code>, which your agent asks you for.</>],
    ['Logs every asset', <>with its author, licence and real cost. The film's credits are written from that log.</>],
  ]
  const free: [string, ReactNode][] = [
    ['Free sources need no key', <>Internet Archive, Wikimedia Commons, NASA, Openverse music, the Kokoro voice, the starter library.</>],
    ['Free keys open more', <>Pixabay and Coverr footage.</>],
    ['Paid models use your keys', <>Veo, Seedance and FLUX through OpenRouter, fal, ElevenLabs: put each key in <code>.env</code>.</>],
    ['Straight to the provider', <>from your machine. Each provider bills you on its own account.</>],
  ]
  const pro: [string, ReactNode][] = [
    ['Your keys still win', <>a provider you have a key for runs directly on it. Pro fills in the rest.</>],
    ['Sent to the gateway', <>the job goes to log-craft Pro, which checks your key and holds the estimate on your balance.</>],
    ['Made on our keys', <>log-craft polls until it's done and downloads the file, served to your account only.</>],
    ['Billed on the real cost', <>the provider's real cost plus {Math.round((MARGIN - 1) * 100)}%. The rest of the hold comes back; a failed job is refunded in full.</>],
  ]
  const Path = ({ title, tag, rows, dark }: { title: string; tag: string; rows: [string, ReactNode][]; dark?: boolean }) => (
    <div className={`rounded-3xl p-7 ${dark ? 'btn-blue shadow-hard bg-gradient-to-br from-brand-500 to-brand-800 text-white' : 'bg-white ring-1 ring-slate-200'}`}>
      <div className={`text-[13px] font-bold uppercase tracking-wider ${dark ? 'text-white/70' : 'text-slate-400'}`}>{tag}</div>
      <div className="chalk mt-1 text-[36px] leading-none">{title}</div>
      <ol className="mt-6 space-y-4">
        {rows.map(([t, body], i) => (
          <li key={t} className="flex gap-3">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-black ${dark ? 'bg-white text-brand-700' : 'bg-brand-50 text-brand-700'}`}>{i + 1}</span>
            <div className={`text-[15px] leading-relaxed ${dark ? 'text-white/85 [&_code]:bg-white/15' : 'text-slate-600 [&_code]:bg-slate-100'} [&_code]:rounded [&_code]:px-1`}><b className={dark ? 'text-white' : 'text-ink'}>{t}</b>: {body}</div>
          </li>
        ))}
      </ol>
    </div>
  )
  return (
    <section id="under-the-hood" className="bg-white py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-3xl">
          <Eyebrow>Under the hood</Eyebrow>
          <h2 className="text-[40px] font-black tracking-tight sm:text-[52px]">Same router, <span className="sketch-word-light">a different key</span></h2>
          <p className="mt-4 text-[17px] text-slate-500">Free and Pro run the same code on your machine. The only difference is who holds the key when a paid model is needed.</p>
        </div>

        <div className="mt-12 rounded-3xl bg-ink p-7 text-slate-300">
          <div className="text-[13px] font-bold uppercase tracking-wider text-teal">Every request, free or Pro</div>
          <div className="mt-5 grid gap-4 md:grid-cols-5">
            {router.map(([t, body], i) => (
              <div key={t} className="relative rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <div className="chalk text-[28px] leading-none text-burn">{i + 1}</div>
                <div className="mt-2 text-[15px] font-bold text-white">{t}</div>
                <div className="mt-1 text-[13px] leading-relaxed text-slate-400 [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1 [&_code]:text-teal">{body}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Path tag="Open source · $0" title="your keys" rows={free} />
          <Path tag="log-craft Pro · credits" title="our keys" rows={pro} dark />
        </div>

        <div className="mt-6 grid gap-4 rounded-3xl bg-brand-50/70 p-7 ring-1 ring-brand-100 md:grid-cols-[1fr_2fr] md:items-center">
          <div className="chalk text-[34px] leading-none text-brand-600">stays on your machine</div>
          <p className="text-[15px] leading-relaxed text-slate-600">In both, the edit, the render, the effects, REA and your footage never leave your computer. Pro only sees the prompt of a paid generation and the file it makes. Credits come from Stripe top-ups ($5 to $500), every charge goes in your ledger, and <code className="rounded bg-white px-1">providers</code> shows your balance.</p>
        </div>
      </div>
    </section>
  )
}
