import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '../router'

export function Button({ href, children, variant = 'blue', className = '' }: { href: string; children: ReactNode; variant?: 'blue' | 'white' | 'ghost'; className?: string }) {
  const look = {
    blue: 'btn-blue bg-brand-600 text-white hover:bg-brand-500',
    white: 'bg-white text-brand-700 hover:bg-brand-50',
    ghost: 'bg-ink/80 text-white hover:bg-ink backdrop-blur',
  }[variant]
  const external = !href.startsWith('/')
  return (
    <Link
      href={href}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      className={`shadow-hard inline-flex items-center gap-2 rounded-xl px-5 py-3 text-[15px] font-bold transition ${look} ${className}`}
    >
      {children}
    </Link>
  )
}

export function Mark({ size = 36 }: { size?: number }) {
  return <img src="/icon-512.png" width={size} height={size} alt="" className="rounded-[28%] shadow-sm" />
}

export function Sticker({ colour, className = '', rotate = 0 }: { colour: 'orange' | 'blue' | 'green' | 'pink'; className?: string; rotate?: number }) {
  return (
    <img
      src={`/stickers/mark-${colour}.png`}
      alt=""
      aria-hidden
      draggable={false}
      style={{ ['--r' as string]: `${rotate}deg`, transform: `rotate(${rotate}deg)` }}
      className={`pointer-events-none select-none drop-shadow-[0_10px_18px_rgba(30,58,138,0.25)] bob ${className}`}
    />
  )
}

/** Muted looping clip that only loads and plays while on screen. */
export function Loop({ name, className = '', label }: { name: string; className?: string; label?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [seen, setSeen] = useState(false)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const io = new IntersectionObserver(([e]) => {
      setShown(e.isIntersecting)
      if (e.isIntersecting) setSeen(true)
    }, { rootMargin: '200px' })
    io.observe(v)
    return () => io.disconnect()
  }, [])
  // Play once the file is set: setting it resets the video, which would cancel an earlier play.
  useEffect(() => { if (seen && shown) ref.current?.play().catch(() => {}); else ref.current?.pause() }, [seen, shown])
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-slate-900 ${className}`}>
      <video ref={ref} className="block h-full w-full object-cover" muted loop playsInline onClick={(e) => { e.currentTarget.play().catch(() => {}) }} preload="none" poster={`/media/${name}.jpg`} src={seen ? `/media/${name}.mp4` : undefined} />
      {label && <span className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">{label}</span>}
    </div>
  )
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[13px] font-medium text-ink shadow-sm">{children}</span>
}

export function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return <div className={`mb-3 inline-block rounded-full px-3 py-1 text-[12px] font-bold uppercase tracking-wider ${dark ? 'bg-white/10 text-teal' : 'bg-brand-50 text-brand-700'}`}>{children}</div>
}
