import { Projector, Reveal, Scribble } from '../components/fx'
import { FILMS } from '../films'

/** Every film, in the screening room. */
export default function Showcase() {
  return (
    <section className="room grain relative -mt-[68px] overflow-hidden pb-24 pt-32">
      <div className="beam" />
      <div className="relative mx-auto max-w-6xl px-6">
        <div className="mb-3 inline-block rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-teal">Showcase</div>
        <h1 className="text-[44px] font-black tracking-tight sm:text-[64px]">
          Made with <span className="relative inline-block"><span className="chalk font-normal">log-craft</span><Scribble kind="underline" color="#ff8a3d" width={5} seed={21} className="absolute -bottom-2 left-0 h-6 w-full" /></span>
        </h1>
        <p className="mt-4 max-w-2xl text-[18px] text-chalk/70">Every film, trailer and vertical edit here was made headlessly with log-craft, HyperFrames, EffectCraft and its templates. Credits are listed with each one.</p>
        <div className="mt-16 space-y-24">
          {FILMS.map((f, i) => {
            const isVert = f.aspect === 'vertical'
            const isSq = f.aspect === 'square'
            const ratio = isVert ? 'aspect-[9/16]' : isSq ? 'aspect-square' : 'aspect-video'
            const width = isVert ? 'mx-auto max-w-[320px]' : isSq ? 'mx-auto max-w-[480px]' : ''
            return (
              <article key={f.key} id={f.key} className={`grid scroll-mt-24 items-center gap-10 lg:grid-cols-[1.4fr_1fr] ${i % 2 ? 'lg:[&>*:first-child]:order-2' : ''}`}>
                <div className={width}>
                  {f.video ? (
                    <Projector src={f.video} poster={f.poster} ratio={ratio} controls />
                  ) : (
                    <Reveal>
                      <a href={f.href} target="_blank" rel="noreferrer" className="projector group relative block aspect-video rounded-[20px]">
                        <img src={f.poster} alt={f.title} className="relative z-[1] h-full w-full object-cover" />
                        <span className="absolute inset-0 z-[4] grid place-items-center bg-black/25 transition group-hover:bg-black/40">
                          <span className="rounded-full bg-white px-5 py-3 font-bold text-ink shadow-lg">▶ Watch on YouTube</span>
                        </span>
                      </a>
                    </Reveal>
                  )}
                </div>
                <Reveal delay={120}>
                  <div className="flex items-baseline gap-3">
                    <span className="chalk-soft text-[26px] text-burn">{String(i + 1).padStart(2, '0')}</span>
                    <span className="text-[13px] font-bold uppercase tracking-wider text-teal">{f.kind} · {f.length}</span>
                  </div>
                  <h2 className="mt-2 text-[32px] font-black leading-tight tracking-tight">{f.title}</h2>
                  <p className="mt-3 text-[17px] leading-relaxed text-chalk/75">{f.blurb}</p>
                  {f.ai && <p className="mt-3 inline-block rounded-lg bg-burn/15 px-3 py-1.5 text-[13px] font-medium text-burn">{f.ai}</p>}
                  <p className="mt-4 text-[13px] leading-relaxed text-chalk/45">{f.credit}</p>
                </Reveal>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
