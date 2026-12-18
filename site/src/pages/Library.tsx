import { useEffect, useState } from 'react'
import { ASSETS, AssetCard, KINDS } from '../components/LibraryGrid'
import { Eyebrow } from '../components/ui'

/** The library: what ships free with log-craft, and what Pro adds. */
export default function Library() {
  const [kind, setKind] = useState('all')
  useEffect(() => { document.title = 'Library · log-craft' }, [])
  const shown = kind === 'all' ? ASSETS : ASSETS.filter((a) => a.kind === kind)
  return (
    <section className="room grain relative -mt-[68px] overflow-hidden pb-28 pt-32">
      <div className="beam" />
      <div className="relative mx-auto max-w-6xl px-6">
        <Eyebrow dark>Library</Eyebrow>
        <h1 className="max-w-3xl text-[48px] font-black leading-[1.02] tracking-tight text-chalk sm:text-[64px]">The material a real edit is <span className="chalk font-normal text-teal">made of</span></h1>
        <p className="mt-5 max-w-2xl text-[18px] leading-relaxed text-chalk/70">Film grain, dust, light leaks, burns, VHS, looks, chalk and sound. The starter library is free and ships with log-craft; <code className="rounded bg-white/10 px-1.5 text-teal">log-craft setup library</code> builds it on your machine. Every asset says where it came from and how you may use it.</p>
        <div className="mt-10 flex flex-wrap gap-2">
          {KINDS.map(([k, label]) => {
            const count = k === 'all' ? ASSETS.length : ASSETS.filter((a) => a.kind === k).length
            return (
              <button key={k} onClick={() => setKind(k)}
                className={`rounded-full px-4 py-2 text-[14px] font-medium transition ${kind === k ? 'bg-chalk text-ink' : 'bg-white/5 text-chalk/75 ring-1 ring-white/10 hover:bg-white/10'}`}>
                {label} <span className="opacity-50">{count}</span>
              </button>
            )
          })}
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((a) => <AssetCard key={a.id} a={a} />)}
        </div>
        <div className="mt-20 grid gap-8 rounded-[28px] bg-gradient-to-br from-brand-600 to-brand-800 p-10 text-white lg:grid-cols-[1.2fr_1fr]">
          <div>
            <div className="text-[14px] font-medium text-white/70">log-craft Pro</div>
            <h2 className="mt-2 text-[36px] font-black leading-tight tracking-tight">The full library, <span className="chalk font-normal">ready to cut</span></h2>
            <p className="mt-3 text-white/80">Curated 4K and HD footage, film textures, light leaks, transitions, looks, music and sound, made by us or licensed for our members, plus voices, music and shots made with ElevenLabs and other studios on our keys. Everything in it is cleared for your films.</p>
          </div>
          <ul className="space-y-3 self-center text-[15px]">
            {['4K and HD, graded and trimmed to loop', 'New packs as we make or license them', 'AI assets on tap, labelled as AI', 'Your own keys and free sources still work'].map((x) => <li key={x} className="flex gap-3"><span className="text-white/60">—</span>{x}</li>)}
          </ul>
        </div>
      </div>
    </section>
  )
}
