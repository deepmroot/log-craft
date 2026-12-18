import { useState, type ReactNode } from 'react'
import Clouds from '../components/Clouds'
import Waitlist from '../components/Waitlist'
import { Button, Eyebrow, Loop, Pill, Sticker } from '../components/ui'
import { Projector, Reveal, Scribble, useInView } from '../components/fx'
import Switchboard from '../components/Switchboard'
import { ASSETS, AssetCard } from '../components/LibraryGrid'
import { useEffect, useRef } from 'react'
import { FILMS } from '../films'
import { Link } from '../router'
import { REPO } from '../site'

export default function Home() {
  return (
    <>
      <Hero />
      <FilmStrip />
      <How />
      <Features />
      <Rea />
      <Effects />
      <LibrarySection />
      <TemplatesShowcase />
      <Router />
      <Pricing />
      <Faq />
      <Closing />
    </>
  )
}

function Hero() {
  const [copied, setCopied] = useState(false)
  const install = 'git clone https://github.com/deepmroot/log-craft && cd log-craft && bun install && bun bin/logCraft.ts setup'
  return (
    <>
      <section className="sky relative -mt-[68px] overflow-hidden pb-60 pt-32">
        <div className="halftone absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-40 bg-gradient-to-b from-transparent via-[#16264a]/60 to-night" />
        <Clouds at={46} />
        <Sticker colour="orange" rotate={-12} className="absolute left-[4%] top-[34%] hidden w-40 lg:block" />
        <Sticker colour="pink" rotate={14} className="absolute right-[5%] top-[26%] hidden w-32 lg:block" />
        <Sticker colour="green" rotate={-4} className="absolute right-[12%] top-[62%] hidden w-24 xl:block" />
        <div className="relative mx-auto max-w-5xl px-6 text-center">
          <Link href="#film" className="inline-flex items-center gap-2 rounded-full bg-white px-2 py-1 pr-3 text-[13px] font-medium text-ink shadow">
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">NEW</span>
            Watch <span className="font-bold">Made by you</span>, the launch film
            <span aria-hidden>→</span>
          </Link>
          <h1 className="mt-8 text-[44px] font-black leading-[1.02] tracking-tight text-white drop-shadow-[0_2px_12px_rgba(30,58,138,0.35)] sm:text-[76px]">
            You direct.<br />
            <span className="relative inline-block">
              <span className="chalk text-[52px] font-normal sm:text-[92px]">your agent</span>
              <Scribble kind="underline" color="#ffffff" width={5} seed={3} className="absolute -bottom-3 left-0 h-6 w-full" />
            </span>{' '}makes the film.
          </h1>
          <p className="mx-auto mt-8 max-w-2xl text-[18px] font-medium leading-relaxed text-white drop-shadow-[0_1px_6px_rgba(30,58,138,0.45)]">
            Open-source video making for AI agents. log-craft finds real footage, makes what's missing, cuts on the beat, adds voice, music and sound, reverse-engineers any video with REA, and finishes it with its own film, VHS and CRT effects.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button href="/docs" variant="white">Get started, free</Button>
            <Button href="#film" variant="ghost">▶ Watch the film</Button>
          </div>
          <button
            onClick={() => { navigator.clipboard?.writeText(install); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
            className="mx-auto mt-6 flex max-w-full items-center gap-3 overflow-hidden rounded-xl bg-white/95 px-4 py-2.5 text-left text-[13px] text-slate-700 shadow"
            title="Copy"
          >
            <span className="text-brand-600">$</span>
            <span className="truncate">{install}</span>
            <span className="shrink-0 rounded-md bg-brand-50 px-2 py-0.5 text-[12px] font-bold text-brand-700">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </section>
      <CinemaBanner />
    </>
  )
}

/** The film, feathered into the room: plays muted on a loop, settles in as you scroll, one click plays it with sound. */
function CinemaBanner() {
  const wrap = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const vid = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const w = wrap.current, f = frame.current
      if (w && f) {
        const r = w.getBoundingClientRect()
        const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.9)))
        const e = 1 - Math.pow(1 - p, 3)
        // leaving: from when its middle passes the top third, it shrinks toward the strip's first card and fades
        const q = Math.min(1, Math.max(0, (innerHeight * 0.25 - (r.top + r.height / 2)) / (innerHeight * 0.8)))
        const out = q * q * (3 - 2 * q)
        const wide = innerWidth >= 768
        f.style.width = wide ? `${(80 + 20 * e) * (1 - 0.3 * out)}vw` : '100vw'
        f.style.transform = wide ? `translate3d(${-out * 8}vw, ${out * 6}vh, 0)` : ''
        f.style.opacity = String((0.6 + 0.4 * e) * (1 - 0.55 * out))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  useEffect(() => {
    const v = vid.current
    if (!v) return
    const io = new IntersectionObserver(([e]) => { if (playing) return; if (e.isIntersecting) v.play().catch(() => {}); else v.pause() }, { threshold: 0.15 })
    io.observe(v)
    return () => io.disconnect()
  }, [playing])
  const watch = () => {
    const v = vid.current
    if (!v) return
    v.currentTime = 0
    v.muted = false
    v.loop = false
    v.controls = true
    v.play().catch(() => {})
    setPlaying(true)
  }
  const fade = 'linear-gradient(to bottom, #07090c 0%, rgba(7,9,12,0) 16%, rgba(7,9,12,0) 70%, #07090c 100%), linear-gradient(to right, rgba(7,9,12,0.6) 0%, rgba(7,9,12,0) 5%, rgba(7,9,12,0) 95%, rgba(7,9,12,0.6) 100%)'
  return (
    <section id="film" ref={wrap} className="grain relative -mt-px scroll-mt-0 bg-night pb-10 text-chalk">
      <div className="beam" />
      <div ref={frame} className="relative mx-auto will-change-[width]" style={{ width: '80vw' }}>
        <div className="relative aspect-video w-full overflow-hidden">
          <video ref={vid} className="block h-full w-full object-cover" muted loop playsInline preload="auto" poster="/media/madeByYouWide.jpg" src="/media/madeByYouWide.mp4" onEnded={() => { const v = vid.current; if (v) { v.muted = true; v.loop = true; v.controls = false; v.play().catch(() => {}) } setPlaying(false) }} />
          <div className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${playing ? 'opacity-0' : 'opacity-100'}`} style={{ background: fade }} />
          <div className={`absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 px-6 pb-10 transition-all duration-700 sm:px-16 sm:pb-16 ${playing ? 'pointer-events-none translate-y-4 opacity-0' : 'opacity-100'}`}>
            <div>
              <div className="chalk text-[44px] leading-none text-chalk sm:text-[76px]">Made by you</div>
              <div className="mt-3 max-w-md text-[13px] text-chalk/70">Made with log-craft and its own film, VHS and CRT effects. Archive: Prelinger Archives and Wikimedia Commons (public domain); city footage: Pixabay. Voice and music: ElevenLabs (AI).</div>
            </div>
            <button onClick={watch} className="shadow-hard group flex items-center gap-3 rounded-full bg-white px-6 py-3.5 text-[15px] font-bold text-ink transition hover:scale-[1.03]">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-600 text-white transition group-hover:bg-burn">▶</span>
              Watch with sound
            </button>
          </div>
          <span className={`chalk absolute right-8 top-12 hidden rotate-3 text-[28px] text-burn transition-opacity duration-700 sm:block ${playing ? 'opacity-0' : ''}`}>made by an agent</span>
        </div>
      </div>
    </section>
  )
}

/** Made with log-craft: the films as a strip that slides sideways while you scroll down (pinned on wide screens). */
function FilmStrip() {
  const wrap = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const w = wrap.current, t = track.current
      if (w && t && innerWidth >= 1024) {
        const r = w.getBoundingClientRect()
        const span = w.offsetHeight - innerHeight
        const p = Math.min(1, Math.max(0, -r.top / Math.max(1, span)))
        t.style.transform = `translate3d(${-p * Math.max(0, t.scrollWidth - innerWidth + 96)}px,0,0)`
      } else if (t) t.style.transform = ''
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  const films = FILMS.filter((f) => f.video)
  return (
    <section ref={wrap} className="grain relative bg-night text-chalk lg:h-[320vh]">
      <div className="lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-center lg:overflow-hidden">
        <div className="mx-auto w-full max-w-6xl px-6 pt-20 lg:pt-0">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="relative">
              <span className="chalk text-[54px] font-normal leading-none text-chalk sm:text-[76px]">made with log-craft</span>
              <Scribble kind="underline" color="#ff8a3d" width={4} seed={11} className="absolute -bottom-4 left-0 h-6 w-[70%]" />
            </h2>
            <div className="pb-2 text-right text-[14px] leading-relaxed text-chalk/55">
              <span className="text-chalk/80">{FILMS.filter((f) => f.video).length} films</span>, each one made by an agent<br />
              <Link href="/showcase" className="font-bold text-teal hover:text-chalk">See them all, with credits →</Link>
            </div>
          </div>
        </div>
        <div className="mt-10 overflow-x-auto pb-6 lg:overflow-visible lg:pb-0">
          <div ref={track} className="flex w-max gap-6 px-6 will-change-transform lg:pl-[max(24px,calc((100vw-1152px)/2))]">
            {films.map((f, i) => {
              const tall = f.aspect === 'vertical', sq = f.aspect === 'square'
              const w = tall ? 'w-[230px]' : sq ? 'w-[340px]' : 'w-[520px]'
              return (
                <Link key={f.key} href={`/showcase#${f.key}`} className={`group block shrink-0 ${w}`}>
                  <Projector src={f.video!} poster={f.poster} ratio={tall ? 'aspect-[9/16]' : sq ? 'aspect-square' : 'aspect-video'} className="transition duration-500 group-hover:-translate-y-1" />
                  <div className="mt-3 flex items-baseline gap-3">
                    <span className="chalk-soft text-[22px] text-burn">{String(i + 1).padStart(2, '0')}</span>
                    <span className="text-[12px] font-bold uppercase tracking-wider text-teal">{f.kind} · {f.length}</span>
                  </div>
                  <div className="text-[17px] font-bold text-chalk group-hover:text-white">{f.title}</div>
                </Link>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}

/** REA: any video, understood frame by frame, then rebuilt and rated. A real run, by Codex (gpt-6.3-astra). */
function Rea() {
  const scores: [string, number][] = [['Pacing', 100], ['Colour', 90], ['Type', 70], ['Sound', 66], ['Motion', 61], ['Picture', 53]]
  const found = [['30', 'pictures'], ['29', 'cuts, each on a chord'], ['F major', 'one chord, slowing'], ['1.13 s', 'end hold on black']]
  const [ref, inView] = useInView<HTMLDivElement>(0.25)
  return (
    <section id="rea" className="room grain relative scroll-mt-20 overflow-hidden py-28">
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="max-w-3xl">
          <Eyebrow dark>REA · reverse engineering</Eyebrow>
          <h2 className="text-[40px] font-black leading-tight tracking-tight sm:text-[52px]">
            Show it a video. It works out <span className="chalk font-normal text-burn">how it was made</span>, then makes yours.
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-chalk/75">A real run, start to finish, by Codex on gpt-6.3-astra with log-craft. It took a 7-second brand film apart frame by frame, rebuilt its form for log-craft with nothing from the original, then rated its own work.</p>
        </div>

        <div className="mt-14 grid items-stretch gap-5 lg:grid-cols-[1fr_1fr_1.35fr]">
          <Reveal className="flex">
            <a href="https://x.com/0xBenniee/status/2133019320791998469" target="_blank" rel="noreferrer" className="group flex w-full flex-col rounded-[22px] bg-white/[0.04] p-6 ring-1 ring-white/10 transition hover:bg-white/[0.07]">
              <div className="text-[13px] font-bold uppercase tracking-wider text-teal">1 · The target</div>
              <div className="chalk mt-4 text-[34px] leading-none text-chalk">a brand film on X</div>
              <p className="mt-3 text-[14px] text-chalk/60">7 seconds, 60 fps: one symbol pinned at the centre through thirty designed pictures, cut to a chord that keeps slowing down.</p>
              <span className="mt-auto pt-6 text-[14px] font-bold text-teal group-hover:text-chalk">Watch the original on X →</span>
            </a>
          </Reveal>
          <Reveal className="flex" delay={120}>
            <div className="flex w-full flex-col rounded-[22px] bg-white/[0.04] p-6 ring-1 ring-white/10">
              <div className="text-[13px] font-bold uppercase tracking-wider text-teal">2 · What REA found</div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {found.map(([n, t]) => (
                  <div key={t} className="rounded-xl bg-white/5 p-3">
                    <div className="chalk text-[30px] leading-none text-chalk">{n}</div>
                    <div className="mt-1 text-[12px] text-chalk/60">{t}</div>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[13px] text-chalk/55">Every shot labelled (graphics, product render, live action, still) and checked by eye; eight labels corrected.</p>
            </div>
          </Reveal>
          <Reveal delay={240}>
            <div className="rounded-[22px] bg-white/[0.04] p-3 ring-1 ring-white/10">
              <div className="px-3 pb-3 pt-2 text-[13px] font-bold uppercase tracking-wider text-teal">3 · The remake, for log-craft</div>
              <Projector src="/media/reaRemake.mp4" poster="/media/reaRemake.jpg" />
              <p className="px-3 pt-3 text-[13px] text-chalk/55">Same 422 frames, every cut on the same frame, our mark, our drawings, public-domain archive, a synthesised chord. Nothing from the original.</p>
            </div>
          </Reveal>
        </div>

        <div ref={ref} className="mt-10 grid items-center gap-10 rounded-[26px] bg-white/[0.03] p-8 ring-1 ring-white/10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <div className="text-[13px] font-bold uppercase tracking-wider text-teal">4 · It rates itself</div>
            <div className="mt-4 flex items-end gap-4">
              <span className="text-[72px] font-black leading-none tabular-nums text-chalk">68</span>
              <span className="pb-2 text-[15px] text-chalk/60">/ 100 measured<br />structure 100 / 100</span>
            </div>
            <p className="mt-4 text-[14px] leading-relaxed text-chalk/65"><code className="rounded bg-white/10 px-1.5 text-teal">log-craft rate</code> scores the remake against the target on every layer, and the agent adds its own honest review. Pacing and colour land; the pictures differ on purpose, because they are ours.</p>
          </div>
          <div className="space-y-3">
            {scores.map(([k, v], i) => (
              <div key={k} className="grid grid-cols-[72px_1fr_36px] items-center gap-3">
                <span className="text-[14px] text-chalk/70">{k}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-teal to-burn transition-[width] duration-[1400ms] ease-out" style={{ width: inView ? `${v}%` : '0%', transitionDelay: `${i * 90}ms` }} />
                </div>
                <span className="text-right text-[14px] font-bold tabular-nums text-chalk">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

/** log-craft's own effects: the same Rust in EffectCraft and in the pipe. */
function Effects() {
  const fx = [
    ['Film', 'Five motion-picture stocks, halation, grain, gate weave, flicker'],
    ['VHS', 'A real analog signal: bleed, tracking, head switching, snow'],
    ['CRT', 'Curved glass, RGB mask, scan lines, glow, rolling bar'],
    ['Stylize · 16', 'Halftone, dither, risograph, comic ink, bloom, ASCII, kaleidoscope, tilt-shift'],
    ['Camera · 7', 'Handheld, crash zoom, whip pan, rolling shutter, push-in, earthquake'],
    ['Transitions · 19', 'Film burn, light leak, flash, glitch, datamosh, iris, pixel sort, light rays'],
  ]
  return (
    <section className="room grain relative overflow-hidden border-t border-white/5 py-28">
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-3xl text-center">
          <Eyebrow dark>Effects</Eyebrow>
          <h2 className="text-[40px] font-black leading-tight tracking-tight sm:text-[52px]">Forty-five effects, <span className="chalk font-normal text-teal">no plug-ins to buy</span></h2>
          <p className="mt-4 text-[17px] text-chalk/70">Written in Rust for log-craft. They run as EffectCraft plug-ins and inside every log-craft render, so the picture is the same in both.</p>
        </div>
        <div className="mt-14 grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
          <Projector src="/media/fxBeforeAfter.mp4" poster="/media/fxBeforeAfter.jpg" label="Before · after" />
          <div className="grid gap-3 sm:grid-cols-2">
            {fx.map(([k, v], i) => (
              <Reveal key={k} delay={i * 80}>
                <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10 transition hover:bg-white/10">
                  <div className="text-[19px] font-bold text-chalk">{k}</div>
                  <div className="mt-2 text-[14px] text-chalk/65">{v}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <Reveal className="mt-14">
          <img src="/media/effects.jpg" alt="The effects on one frame: original, Film, VHS, CRT, Film Burn, Exposure Flash, Glitch Blocks, Thermal" className="w-full rounded-[20px] ring-1 ring-white/10" loading="lazy" />
        </Reveal>
      </div>
    </section>
  )
}

function How() {
  const steps = [
    { n: 'Step 1', t: 'Ask your agent', d: 'Say it the way you would say it to an editor, in Claude Code, Codex or Cursor. Paste a reference if you have one.' },
    { n: 'Step 2', t: 'log-craft runs the play', d: 'Story gates, a beat-fitted plan, footage with licences, voice and music, a render. Free sources first; it asks before it spends.' },
    { n: 'Step 3', t: 'It checks its own work', d: 'The agent reads its contact sheet and measures the sound in the file before it shows you anything. You say yes or no.' },
  ]
  return (
    <section id="how" className="relative scroll-mt-24 overflow-hidden bg-white py-24">
      <div className="grid-lines absolute inset-0 opacity-40" />
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-3xl text-center">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="text-[40px] font-black leading-tight tracking-tight sm:text-[52px]">From one sentence to a <span className="relative inline-block"><span className="chalk font-normal text-brand-600">finished</span><Scribble kind="underline" color="#2563eb" width={4} seed={7} className="absolute -bottom-2 left-0 h-5 w-full" /></span> film</h2>
        </div>
        <div className="mt-10 grid gap-3 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.n} className="rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white shadow-lg">
              <div className="chalk text-[30px] font-normal leading-none">{s.n}</div>
              <div className="font-bold">{s.t}</div>
              <p className="mt-1 text-[14px] text-white/85">{s.d}</p>
            </div>
          ))}
        </div>
        <Loop name="install" className="mt-10 aspect-video shadow-2xl ring-1 ring-slate-200" />
      </div>
    </section>
  )
}

type Feature = { tag: string; title: ReactNode; body: ReactNode; media: ReactNode; sticker: 'orange' | 'blue' | 'green' | 'pink' }

const FEATURES: Feature[] = [
  {
    tag: 'Finds real footage', sticker: 'orange',
    title: <>Real footage, <span className="chalk font-normal text-brand-600">with the licence</span> attached</>,
    body: <>One search across the Internet Archive, Wikimedia Commons, NASA, Openverse, Pixabay and Coverr. Every clip is stored with its author, licence and page, and the credits write themselves.</>,
    media: <Loop name="footage" className="aspect-video" label="Prelinger archive · public domain" />,
  },
  {
    tag: "Makes what's missing", sticker: 'blue',
    title: <>No shot? It <span className="chalk font-normal text-brand-600">makes</span> one</>,
    body: <>Every OpenRouter image and video model (Veo 3.1, Seedance, FLUX, Seedream and more) plus fal, behind one call. Paid models run only with <code className="rounded bg-brand-50 px-1 text-brand-700">--spend</code>, and every AI shot is labelled in the credits.</>,
    media: <Loop name="ai" className="aspect-video" label="AI-generated · Veo 3.1" />,
  },
  {
    tag: 'Cuts on the beat', sticker: 'pink',
    title: <>Every cut <span className="chalk font-normal text-brand-600">lands</span> on the music</>,
    body: <>log-craft finds the beats and the drop, fits your shots in whole beats and lands the drop shot on it. Flash, smear and glitch transitions, half-beat cuts when the edit wants them.</>,
    media: <Loop name="beat" className="aspect-video" label="The launch film · cut on the music" />,
  },
  {
    tag: 'Voice, music, sound', sticker: 'green',
    title: <>A narrator, a score and <span className="chalk font-normal text-brand-600">the room tone</span></>,
    body: <>Kokoro narrates for free on your machine; ElevenLabs when you want Steven's voice, in one take with word timings. Openverse music, sound effects, a static-gain mix, and a sound check in the file.</>,
    media: <Loop name="dots" className="aspect-video" label="The Question · the dots scene" />,
  },
  {
    tag: 'Remakes any style', sticker: 'orange',
    title: <>Show it a reference, get <span className="chalk font-normal text-brand-600">the grammar</span></>,
    body: <><code className="rounded bg-brand-50 px-1 text-brand-700">log-craft reverse &lt;link&gt;</code> takes a video apart: every shot, its beat, its transition, the light and colour. Then it scores your remake 0 to 100 against it. One plan, any look: cinema, glitch, mono or quiet.</>,
    media: <img src="/media/looks.jpg" alt="The same plan in four looks: cinema, glitch, mono and quiet" className="w-full rounded-2xl" loading="lazy" />,
  },
  {
    tag: 'Lives in your agent', sticker: 'blue',
    title: <>An MCP server, <span className="chalk font-normal text-brand-600">not an app</span></>,
    body: <>Open the folder in Claude Code, Cursor or AGY and the log-craft MCP server loads itself: 34 tools covering story gates, plans, EffectCraft templates, multi-platform <code className="rounded bg-brand-50 px-1 text-brand-700">cut</code>, reverse-engineering and visual frame checks.</>,
    media: (
      <div className="rounded-2xl bg-slate-900 p-6 text-[14px] leading-7 text-slate-200">
        <div className="text-slate-400"># any MCP client</div>
        <div><span className="text-brand-300">$</span> bun bin/logCraftMcp.ts</div>
        <div className="mt-3 text-slate-400"># or just ask</div>
        <div>"build a Netflix-style 1:1 launch trailer and cut a 9:16 vertical for Reels"</div>
        <div className="mt-3 text-slate-400"># 34 tools</div>
        <div className="text-green-300">story · plan · film · templates · templateBuild · cut · reverse · compare · look · job …</div>
      </div>
    ),
  },
]

function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-gradient-to-b from-white via-brand-50/50 to-white py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-3xl text-center">
          <Eyebrow>Features</Eyebrow>
          <h2 className="text-[40px] font-black leading-tight tracking-tight sm:text-[56px]">The whole edit, <span className="sketch-word-light">one tool</span></h2>
          <p className="mt-4 text-[18px] text-slate-500">Six jobs an editor does by hand. Each one is a command, an MCP tool and a file you can read.</p>
        </div>
        <div className="mt-20 space-y-28">
          {FEATURES.map((f, i) => (
            <div key={f.tag} className={`grid items-center gap-10 lg:grid-cols-2 ${i % 2 ? 'lg:[&>*:first-child]:order-2' : ''}`}>
              <div>
                <div className="mb-3 text-[13px] font-bold uppercase tracking-wider text-brand-600">0{i + 1} · {f.tag}</div>
                <h3 className="text-[32px] font-black leading-tight tracking-tight sm:text-[40px]">{f.title}</h3>
                <p className="mt-4 text-[17px] leading-relaxed text-slate-600">{f.body}</p>
              </div>
              <Reveal className="relative">
                <div className="rounded-[26px] bg-white p-2 shadow-xl ring-1 ring-slate-100">{f.media}</div>
                <Sticker colour={f.sticker} rotate={i % 2 ? 10 : -10} className={`absolute -top-16 w-24 sm:w-28 ${i % 2 ? '-left-16' : '-right-16'}`} />
              </Reveal>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function TemplatesShowcase() {
  const highlights = [
    { key: 'logCyberpsycho', tag: 'CRT & Cyberpsycho', title: 'Log Launch Drop', ratio: 'aspect-video', cmd: 'cyberpsycho-cut + crt-vhs-look' },
    { key: 'logHermes', tag: 'Anime Noir', title: 'Genre-Swap Match Cuts', ratio: 'aspect-video', cmd: 'locked-image-generations + crt-negative-space-type' },
    { key: 'netflixTrailer', tag: '1:1 Launch Trailer', title: 'Netflix Trailer Framework', ratio: 'aspect-video', cmd: 'log-craft template netflixTrailer trailer.json' },
    { key: 'streamerGaming', tag: '9:16 Gaming Vertical', title: 'Whip-Pan Streamer Cuts', ratio: 'aspect-video', cmd: 'log-craft template streamerVertical clip.json' },
    { key: 'streamerIrl', tag: '9:16 IRL Multi-Speaker', title: 'Lip-Tracked Face Whip Pans', ratio: 'aspect-video', cmd: 'log-craft template streamerIrl clip.json' },
    { key: 'reaLooksmax', tag: 'Halftone & Type', title: 'Kinetic Sticker Cut-Ups', ratio: 'aspect-video', cmd: 'cvBluekey + ditherGradientBackground' },
  ]
  return (
    <section className="bg-slate-50/70 py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <Eyebrow>EffectCraft + Templates</Eyebrow>
            <h2 className="text-[40px] font-black leading-tight tracking-tight sm:text-[52px]">
              Studio edits you can <span className="chalk font-normal text-brand-600">rebuild from JSON</span>
            </h2>
            <p className="mt-3 text-[17px] text-slate-600">
              Every style below is reproducible from code and JSON — validated automatically for timing, flash frames, captions and broadcast loudness.
            </p>
          </div>
          <Link href="/showcase" className="dash text-[15px] font-bold">Watch all 10 films →</Link>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {highlights.map((h) => (
            <Link key={h.key} href={`/showcase#${h.key}`} className="group block overflow-hidden rounded-[24px] bg-white p-2.5 shadow-lg ring-1 ring-slate-100 transition hover:-translate-y-1 hover:shadow-xl">
              <div className="overflow-hidden rounded-[18px] bg-slate-950">
                <Loop name={h.key} className={h.ratio} label={h.tag} />
              </div>
              <div className="px-2 pb-2 pt-3.5">
                <div className="text-[18px] font-black tracking-tight text-ink group-hover:text-brand-600">{h.title}</div>
                <div className="mt-1 truncate text-[12px] font-medium text-slate-500">{h.cmd}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

function Router() {
  return (
    <section className="sky relative overflow-hidden py-28 text-white">
      <div className="halftone absolute inset-0 opacity-50" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <div className="mb-3 inline-block rounded-full bg-white/20 px-3 py-1 text-[12px] font-bold uppercase tracking-wider">The router</div>
          <h2 className="text-[42px] font-black leading-[1.04] tracking-tight sm:text-[54px]">One request, <span className="sketch-word">every source</span></h2>
          <p className="mt-5 text-[17px] leading-relaxed text-white/90">Ask for footage, a photo, music, a voice or a shot. The router tries the free sources first, falls back down the list when one comes up empty, and only reaches a paid model when you pass <b>--spend</b>. Every asset is logged with its licence, its credit and what it cost.</p>
          <p className="mt-4 text-[17px] text-white/90">A provider is one file. Add it once and every film can use it.</p>
        </div>
        <Switchboard />
      </div>
    </section>
  )
}

/** A taste of the library on the home page. */
function LibrarySection() {
  const pick = ['grain-16mm', 'leak-warm', 'burn-01', 'lut-vision3-500t', 'scribble-circle', 'sfx-projector']
  const items = pick.map((id) => ASSETS.find((a) => a.id === id)).filter(Boolean) as typeof ASSETS
  return (
    <section className="room grain relative overflow-hidden border-t border-white/5 py-28">
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <Eyebrow dark>Library</Eyebrow>
            <h2 className="text-[40px] font-black leading-[1.04] tracking-tight text-chalk sm:text-[52px]">The texture of a real edit, <span className="chalk font-normal text-teal">included</span></h2>
            <p className="mt-4 text-[17px] text-chalk/70">Grain, dust, leaks, burns, VHS, film stocks, chalk and sound: {ASSETS.length} assets free with log-craft, each with its source and licence. Pro adds the full 4K library.</p>
          </div>
          <Link href="/library" className="text-[15px] font-bold text-teal underline decoration-dashed underline-offset-4">Browse the library →</Link>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((a, i) => <Reveal key={a.id} delay={i * 70}><AssetCard a={a} /></Reveal>)}
        </div>
      </div>
    </section>
  )
}

function Pricing() {
  return (
    <section id="pricing" className="relative scroll-mt-20 overflow-hidden bg-brand-50/60 py-24">
      <div className="grid-lines absolute inset-0 opacity-50" />
      <div className="relative mx-auto max-w-5xl px-6">
        <div className="text-center">
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="text-[40px] font-black tracking-tight sm:text-[56px]">Every feature is <span className="sketch-word-light">free</span></h2>
          <p className="mx-auto mt-4 max-w-2xl text-[18px] text-slate-500">log-craft is MIT and nothing is locked. Pro doesn't add features; it adds keys and the library. Pay for what the models and assets cost, not for the tool.</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <div className="rounded-3xl bg-white p-8 shadow-xl ring-1 ring-slate-100">
            <div className="text-[14px] font-bold uppercase tracking-wider text-slate-400">Open source</div>
            <div className="mt-2 text-[48px] font-black">$0</div>
            <p className="text-slate-500">Bring your own keys, or use only the free sources.</p>
            <ul className="mt-6 space-y-2.5 text-[15px]">
              {['Every command and MCP tool', 'Free footage, photos, music and the Kokoro voice', 'A free starter library of textures, transitions and sounds', 'Your own OpenRouter, fal and ElevenLabs keys', 'Runs on your machine; your media stays there', 'MIT licence: fork it, ship it'].map((x) => <li key={x} className="flex gap-2"><span className="text-brand-600">✓</span>{x}</li>)}
            </ul>
            <Button href={REPO} className="mt-8 w-full justify-center">Star it on GitHub</Button>
          </div>
          <div id="waitlist" className="relative scroll-mt-24 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-800 p-8 text-white shadow-xl">
            <Sticker colour="orange" rotate={12} className="absolute -right-8 -top-8 w-20" />
            <div className="text-[14px] font-bold uppercase tracking-wider text-white/70">log-craft Pro</div>
            <div className="mt-2 text-[48px] font-black leading-none">Credits</div>
            <div className="chalk-soft mt-1 text-[30px] text-white/90">and the whole library</div>
            <p className="text-white/85">We bring the keys and the assets. Same tool, no setup, nothing to hunt for.</p>
            <ul className="mt-6 space-y-2.5 text-[15px]">
              {['The Pro library: curated 4K and HD footage, film textures, light leaks, transitions, LUTs, music and sound, licensed for your films', 'AI assets on tap: voices, music and shots from ElevenLabs and other studios, made with our keys', 'One key for every paid model: Veo, Seedance, FLUX, ElevenLabs…', 'Billed on the real provider cost, from your credits', 'Your own keys still win, and no feature is Pro-only, ever'].map((x) => <li key={x} className="flex gap-2"><span>✓</span>{x}</li>)}
            </ul>
            <div className="mt-6 rounded-2xl bg-white/10 p-4 text-[14px] text-white/90">No monthly fee: top up $5 to $500, pay the provider's cost plus 30%. <Link href="/pro" className="font-bold text-white underline decoration-dashed underline-offset-4">Everything in Pro →</Link></div>
            <div className="mt-6"><Waitlist /></div>
            <p className="mt-3 text-[12px] text-white/70">Pro isn't open yet. Join the list and we'll email you once, when it is.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

const QA: [string, ReactNode][] = [
  ['Is it really free?', <>Yes. Every feature is in the MIT repo. Free sources (archives, Openverse, Kokoro) cost nothing; paid models cost what their providers charge, with your keys or with Pro credits.</>],
  ['What is in the library?', <>Footage, film textures, light leaks, transitions, LUTs, music and sound that look and sound like a real edit, in 4K and HD. The free starter library ships with log-craft. Pro adds the full library: assets we make ourselves and packs we license for our members, plus AI-made voices, music and shots. Everything in it is cleared for use in your films.</>],
  ['Do I need an AI agent?', <>No, every step is also a terminal command. But it is built for agents: the MCP server, background jobs, and the agent looking at its own contact sheets.</>],
  ['Will it spend my money?', <>Not without asking. Paid providers run only with <b>--spend</b>, and the router logs the cost of every asset it makes.</>],
  ['What about licences and AI labels?', <>Every asset is stored with its author, licence and page, and the credits are written from that. AI-generated shots are marked in the credits so you can label them.</>],
  ['What does it run on?', <>Windows, macOS and Linux with Bun, Git and Chrome. <b>setup</b> installs everything else (FFmpeg, Python, HyperFrames, Blender, the models) into the repo's own tools folder.</>],
]

function Faq() {
  return (
    <section className="bg-white py-24">
      <div className="mx-auto max-w-3xl px-6">
        <h2 className="text-center text-[40px] font-black tracking-tight">Questions</h2>
        <div className="mt-10 divide-y divide-slate-100 rounded-3xl bg-slate-50 px-6">
          {QA.map(([q, a]) => (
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
  )
}

function Closing() {
  return (
    <section className="room grain relative overflow-hidden py-32 text-center">
      <div className="beam" />
      <div className="relative mx-auto max-w-3xl px-6">
        <Reveal>
          <img src="/brand/markChalk.png" alt="" className="mx-auto mb-6 w-28 opacity-90" />
          <div className="chalk text-[40px] leading-none text-chalk/80 sm:text-[52px]">made by</div>
          <div className="relative mx-auto mt-2 inline-block">
            <span className="chalk text-[88px] leading-none text-chalk sm:text-[130px]">YOU</span>
            <Scribble kind="underline" color="#ff8a3d" width={6} seed={13} className="absolute -bottom-2 left-0 h-8 w-full" />
          </div>
        </Reveal>
        <p className="mt-8 text-[18px] text-chalk/75">Clone it, run the demo, ask your agent for the rest.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button href="/docs" variant="white">Get started</Button>
          <Button href={REPO} variant="blue">Star it on GitHub</Button>
        </div>
      </div>
    </section>
  )
}
