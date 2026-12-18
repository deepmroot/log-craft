import { useEffect, useRef, useState } from 'react'

/** A post shown through X's own embed: its video plays from the creator's post, so nothing is copied here. It loads when it scrolls near; `reserve` is about how tall the post is on phones and wider screens, so the page doesn't jump. */
export default function XPost({ user, id, title, tall }: { user: string; id: string; title: string; tall: [phone: number, wide: number] }) {
  const reserve = typeof window !== 'undefined' && window.innerWidth < 640 ? tall[0] : tall[1]
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [near, setNear] = useState(false)
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect() } }, { rootMargin: '400px' })
    if (box.current) io.observe(box.current)
    // The embed reports its height once the post has loaded.
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== 'https://platform.twitter.com' || e.source !== frame.current?.contentWindow) return
      const msg = e.data?.['twttr.embed']
      const h = msg?.method === 'twttr.private.resize' ? Number(msg.params?.[0]?.height) : 0
      if (h > 0) setHeight(Math.min(h, 1200))
    }
    window.addEventListener('message', onMessage)
    return () => { io.disconnect(); window.removeEventListener('message', onMessage) }
  }, [])
  return (
    <div ref={box}>
      {!near && <div style={{ height: reserve }} />}
      {near && <iframe ref={frame} title={title} src={`https://platform.twitter.com/embed/Tweet.html?id=${id}&theme=dark&dnt=true&conversation=none`} className="mx-auto block w-full max-w-[550px] border-0" style={{ height: height || reserve }} allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen />}
      <a href={`https://x.com/${user}/status/${id}`} target="_blank" rel="noreferrer" className="mt-3 inline-block px-3 text-[14px] font-bold text-teal hover:text-chalk">Original by @{user} on X →</a>
    </div>
  )
}
