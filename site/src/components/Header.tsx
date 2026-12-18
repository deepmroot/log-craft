import { useEffect, useState } from 'react'
import { Link } from '../router'
import { REPO, REPO_API } from '../site'
import { Mark } from './ui'

const NAV = [
  { href: '/#features', label: 'Features' },
  { href: '/#how', label: 'How it works' },
  { href: '/showcase', label: 'Showcase' },
  { href: '/library', label: 'Library' },
  { href: '/docs', label: 'Docs' },
  { href: '/pro', label: 'Pro' },
  { href: '/#pricing', label: 'Pricing' },
]

export default function Header({ solid }: { solid: boolean }) {
  const [stars, setStars] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    fetch(REPO_API).then((r) => (r.ok ? r.json() : null)).then((j) => j && setStars(j.stargazers_count)).catch(() => {})
  }, [])
  return (
    <header className={`sticky top-0 z-50 ${solid ? 'border-b border-slate-200 bg-white/90 backdrop-blur' : ''}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
        <div className={`flex items-center gap-1 rounded-2xl p-1.5 ${solid ? '' : 'bg-white shadow-md'}`}>
          <Link href="/" className="flex items-center gap-2 pr-2">
            <Mark size={34} />
            <span className="text-[17px] font-black tracking-tight">log-craft</span>
          </Link>
          <nav className="hidden items-center md:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-[14px] font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700">{n.label}</Link>
            ))}
          </nav>
        </div>
        <div className={`flex items-center gap-2 rounded-2xl p-1.5 ${solid ? '' : 'bg-white shadow-md'}`}>
          <a href={REPO} target="_blank" rel="noreferrer" className="hidden items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[13px] font-bold text-slate-700 hover:bg-slate-50 sm:flex">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
            Star
            {stars !== null && <span className="rounded-md bg-brand-600 px-1.5 text-white">★ {stars}</span>}
          </a>
          <Link href="/docs" className="shadow-hard btn-blue rounded-lg bg-brand-600 px-3.5 py-1.5 text-[14px] font-bold text-white hover:bg-brand-500">Get started</Link>
          <button className="rounded-lg px-2 py-1.5 md:hidden" aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
        </div>
      </div>
      {open && (
        <nav className="mx-4 mb-3 flex flex-col rounded-2xl bg-white p-2 shadow-lg md:hidden">
          {NAV.map((n) => <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 font-medium">{n.label}</Link>)}
        </nav>
      )}
    </header>
  )
}
