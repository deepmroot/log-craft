import { useRef, useState } from 'react'
import lib from '../library.json'

export type Asset = { id: string; name: string; kind: string; use: string; licence: string; author: string; source: string; format?: string; blend?: string | null; preview?: string; previewVideo?: string; previewAudio?: string; tier: string }
export const ASSETS = (lib as { assets: Asset[] }).assets
export const KINDS: [string, string][] = [['all', 'Everything'], ['texture', 'Textures'], ['overlay', 'Overlays'], ['transition', 'Transitions'], ['lut', 'Looks (LUTs)'], ['scribble', 'Chalk'], ['sfx', 'Sound']]

export function AssetCard({ a }: { a: Asset }) {
  const v = useRef<HTMLVideoElement>(null)
  const au = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  return (
    <div className="group overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:ring-white/20"
      onMouseEnter={() => v.current?.play().catch(() => {})} onMouseLeave={() => { v.current?.pause() }}>
      <div className="relative aspect-video overflow-hidden bg-black">
        {a.previewVideo ? (
          <video ref={v} className="h-full w-full object-cover" muted loop playsInline preload="none" poster={a.preview} src={a.previewVideo} />
        ) : a.preview ? (
          <img src={a.preview} alt="" loading="lazy" className={`h-full w-full ${a.kind === 'sfx' ? 'object-contain p-6' : 'object-cover'}`} />
        ) : null}
        {a.previewAudio && (
          <>
            <audio ref={au} src={a.previewAudio} preload="none" onEnded={() => setPlaying(false)} />
            <button onClick={() => { const x = au.current; if (!x) return; if (playing) { x.pause(); setPlaying(false) } else { x.currentTime = 0; x.play(); setPlaying(true) } }}
              className="absolute bottom-3 left-3 grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-lg transition hover:scale-105" aria-label={playing ? 'Stop' : 'Play'}>
              {playing ? '■' : '▶'}
            </button>
          </>
        )}
        <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-chalk backdrop-blur">{a.tier === 'free' ? 'Free' : 'Pro'}</span>
      </div>
      <div className="p-4">
        <div className="font-bold text-chalk">{a.name}</div>
        <div className="mt-1 text-[13px] leading-snug text-chalk/60">{a.use}</div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-chalk/45">
          {a.format && <span>{a.format}</span>}
          <span>{a.licence}</span>
        </div>
      </div>
    </div>
  )
}
