import { useEffect, useRef, useState, type ReactNode } from 'react'

/** The SVG filter that turns type and strokes into chalk (rough edges, paper tooth). Mounted once in App. */
export function ChalkDefs() {
  return (
    <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
      <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.8" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="9" result="t" />
        <feColorMatrix in="t" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.55" result="tooth" />
        <feComposite in="d" in2="tooth" operator="in" />
      </filter>
    </svg>
  )
}

/** Adds `in` to the element the first time it scrolls into view. */
export function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null)
  const [inView, setIn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect() } }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, inView] as const
}

export function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15)
  return <div ref={ref} className={`reveal ${inView ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>
}

/** A deterministic hand-drawn path through points (a little wobble, an overshoot at the end). */
function wobble(points: [number, number][], seed: number, j = 2.2): string {
  let s = seed
  const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5 }
  const pts: [number, number][] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]]
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18))
    for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n + r() * j, a[1] + ((b[1] - a[1]) * k) / n + r() * j])
  }
  pts.push(points[points.length - 1])
  return 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L')
}

const SHAPES = {
  underline: { vb: '0 0 300 30', pts: [[4, 18], [90, 14], [180, 19], [296, 12]] as [number, number][], second: [[30, 24], [160, 21], [270, 23]] as [number, number][] },
  circle: { vb: '0 0 300 120', pts: Array.from({ length: 34 }, (_, i) => { const a = -0.4 + (i / 33) * Math.PI * 2.15; return [150 + 142 * Math.cos(a), 60 + 52 * Math.sin(a)] as [number, number] }), second: null },
  arrow: { vb: '0 0 200 80', pts: [[6, 60], [60, 40], [130, 30], [186, 22]] as [number, number][], second: [[160, 8], [188, 22], [162, 40]] as [number, number][] },
  box: { vb: '0 0 400 260', pts: [[8, 10], [392, 6], [394, 252], [6, 254], [4, 4]] as [number, number][], second: null },
}

/** A chalk stroke that draws itself when scrolled into view. */
export function Scribble({ kind, className = '', color = 'currentColor', width = 4, seed = 1 }: { kind: keyof typeof SHAPES; className?: string; color?: string; width?: number; seed?: number }) {
  const [ref, inView] = useInView<SVGSVGElement>(0.4)
  const s = SHAPES[kind]
  return (
    <svg ref={ref} viewBox={s.vb} preserveAspectRatio="none" className={`draw pointer-events-none ${inView ? 'in' : ''} ${className}`} aria-hidden style={{ filter: 'url(#chalk)', overflow: 'visible' }}>
      <path d={wobble(s.pts, seed)} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      {s.second && <path d={wobble(s.second, seed + 7)} fill="none" stroke={color} strokeWidth={width * 0.8} strokeLinecap="round" strokeLinejoin="round" style={{ transitionDelay: '0.6s' }} />}
    </svg>
  )
}

/** A video in a projected frame: loads and plays only on screen, fades in from blur like a warming projector. */
export function Projector({ src, poster, className = '', label, controls = false, ratio = 'aspect-video' }: { src: string; poster?: string; className?: string; label?: string; controls?: boolean; ratio?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const vid = useRef<HTMLVideoElement>(null)
  const [seen, setSeen] = useState(false)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      setShown(e.isIntersecting)
      if (e.isIntersecting) setSeen(true)
    }, { rootMargin: '150px', threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  // Play once the file is set: setting it resets the video, which would cancel an earlier play.
  useEffect(() => {
    if (controls) return
    if (seen && shown) vid.current?.play().catch(() => {})
    else vid.current?.pause()
  }, [seen, shown, controls])
  return (
    <div ref={box} className={`reveal ${seen ? 'in' : ''} ${className}`}>
      <div className={`projector rounded-[20px] ${ratio}`}>
        <video ref={vid} className="relative z-[1] block h-full w-full object-cover" muted={!controls} loop={!controls} playsInline controls={controls} preload={controls ? 'metadata' : 'none'} poster={poster} src={seen ? src : undefined} />
        {label && <span className="absolute bottom-3 left-3 z-[4] rounded-full bg-black/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-chalk backdrop-blur">{label}</span>}
      </div>
    </div>
  )
}
