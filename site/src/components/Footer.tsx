import { Link } from '../router'
import { LISTENINGKIT, LOG, REPO } from '../site'
import { Mark } from './ui'

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-night text-chalk">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2"><Mark size={30} /><span className="text-lg font-black">log-craft</span><span className="chalk-soft ml-1 text-[18px] text-teal">made by you</span></div>
          <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-chalk/60">You direct. Your agent makes the film. Open source under MIT, by <a className="dash" href={LISTENINGKIT}>ListeningKit</a>.</p>
        </div>
        <Col title="Product" links={[['/#features', 'Features'], ['/showcase', 'Showcase'], ['/#pricing', 'Pricing'], ['/#waitlist', 'Pro waitlist']]} />
        <Col title="Docs" links={[['/docs', 'Get started'], ['/docs/agent', 'Use it with an agent'], ['/docs/commands', 'Commands'], ['/docs/plan', 'The plan format']]} />
        <Col title="More" links={[[REPO, 'GitHub'], [LOG, 'log by ListeningKit'], [`${REPO}/blob/main/LICENSE`, 'MIT licence'], ['/docs/credits', 'Credits']]} />
      </div>
      <div className="border-t border-white/10 py-5 text-center text-[12px] text-chalk/40">
        Footage and music keep their own licences; see each film's credits. Clouds: Twemoji, CC BY 4.0. AI-generated shots are labelled.
      </div>
    </footer>
  )
}

function Col({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="mb-3 text-[12px] font-bold uppercase tracking-wider text-teal">{title}</div>
      <ul className="space-y-2">
        {links.map(([href, label]) => (
          <li key={href}><Link href={href} className="text-[14px] font-medium text-chalk/70 hover:text-white">{label}</Link></li>
        ))}
      </ul>
    </div>
  )
}
