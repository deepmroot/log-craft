import { marked } from 'marked'
import { useEffect, useMemo } from 'react'
import { Link } from '../router'

/** Docs are markdown files in src/docs, ordered by the number in their name: 01-start.md is /docs. */
const files = import.meta.glob('../docs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const PAGES = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([file, text], i) => {
    const slug = file.replace(/^.*\/\d+-/, '').replace(/\.md$/, '')
    return { slug: i === 0 ? '' : slug, title: text.match(/^#\s+(.+)$/m)?.[1] ?? slug, text }
  })

export default function Docs({ path }: { path: string }) {
  const slug = path.replace(/^\/docs\/?/, '').replace(/\/$/, '')
  const page = PAGES.find((p) => p.slug === slug) ?? PAGES[0]
  const html = useMemo(() => marked.parse(page.text, { async: false }) as string, [page])
  const at = PAGES.indexOf(page)
  useEffect(() => { document.title = `${page.title} · log-craft docs` }, [page])
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-6 py-12 lg:grid-cols-[230px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="mb-3 text-[12px] font-bold uppercase tracking-wider text-slate-400">Docs</div>
        <nav className="flex flex-wrap gap-1 lg:flex-col">
          {PAGES.map((p) => (
            <Link key={p.slug} href={`/docs${p.slug ? '/' + p.slug : ''}`}
              className={`rounded-lg px-3 py-2 text-[14px] font-medium ${p === page ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
              {p.title}
            </Link>
          ))}
        </nav>
      </aside>
      <article className="min-w-0 max-w-3xl">
        <div className="prose-lc" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="mt-16 flex justify-between gap-4 border-t border-slate-100 pt-6 text-[15px] font-bold">
          {at > 0 ? <Link className="dash" href={`/docs${PAGES[at - 1].slug ? '/' + PAGES[at - 1].slug : ''}`}>← {PAGES[at - 1].title}</Link> : <span />}
          {at < PAGES.length - 1 && <Link className="dash" href={`/docs/${PAGES[at + 1].slug}`}>{PAGES[at + 1].title} →</Link>}
        </div>
      </article>
    </div>
  )
}
