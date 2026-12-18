import { useEffect, useState, type AnchorHTMLAttributes } from 'react'

/** A tiny pushState router: the site has three kinds of page, so no router library. */
export function usePath() {
  const [path, setPath] = useState(location.pathname)
  useEffect(() => {
    const on = () => setPath(location.pathname)
    addEventListener('popstate', on)
    return () => removeEventListener('popstate', on)
  }, [])
  return path
}

export function go(href: string) {
  const [p, hash] = href.split('#')
  if (p && p !== location.pathname) {
    history.pushState(null, '', href)
    dispatchEvent(new PopStateEvent('popstate'))
    if (!hash) { const l = (window as unknown as { lenis?: { scrollTo: (t: number, o?: object) => void } }).lenis; if (l) l.scrollTo(0, { immediate: true }); else scrollTo(0, 0) }
  }
  if (hash) setTimeout(() => {
    const el = document.getElementById(hash)
    const l = (window as unknown as { lenis?: { scrollTo: (t: Element, o?: object) => void } }).lenis
    if (el && l) l.scrollTo(el, { offset: -80 }); else el?.scrollIntoView({ behavior: 'smooth' })
  }, 30)
}

export function Link({ href = '/', onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const internal = href.startsWith('/')
  return (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (!internal || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        go(href)
      }}
    />
  )
}
