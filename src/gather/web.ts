import { chromium, type Browser, type Page } from "playwright-core"
import { say } from "../shared/run"

export type Rect = { x: number; y: number; width: number; height: number }

export type PageCapture = {
  url: string
  image: string
  width: number
  height: number
  highlight: Rect[]
  title: string
}

const CSS_WIDTH = 540
const SCALE = 2

let browser: Browser | undefined

const adHosts = /doubleclick|googlesyndication|googleadservices|adnxs|amazon-adsystem|taboola|outbrain|criteo|adsafeprotected|moatads|pubmatic|rubiconproject|openx|teads|scorecardresearch|adservice|ads\.|\/ads\//i

async function open(): Promise<Browser> {
  if (!browser) {
    browser = await chromium.launch({ channel: "chrome", headless: true })
  }
  return browser
}

async function blockAds(page: Page): Promise<void> {
  await page.route("**/*", (route) => (adHosts.test(route.request().url()) ? route.abort() : route.continue()))
}

export async function closeBrowser(): Promise<void> {
  await browser?.close()
  browser = undefined
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
  await page.keyboard.press("Escape").catch(() => undefined)
  await page
    .evaluate(() => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
        const s = getComputedStyle(el)
        const big = el.offsetHeight > window.innerHeight * 0.25 || el.offsetWidth > window.innerWidth * 0.8
        const cookie = /cookie|consent|gdpr|subscribe|newsletter|paywall/i.test(el.id + " " + el.className)
        if ((s.position === "fixed" || s.position === "sticky") && (cookie || big)) el.remove()
      }
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], dialog, iframe, #centralNotice, #siteNotice, .cn-fundraising, .frb, [class*="banner" i][class*="fundrais" i], .mw-dismissable-notice, [id*="google_ads" i], [class*="ad-unit" i], [class*="adunit" i], [class*="ad-slot" i], [data-ad], ins.adsbygoogle'))) el.remove()
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('[class*="modal" i], [class*="overlay" i], [id*="modal" i], [class*="popup" i], [class*="interstitial" i]'))) {
        const st = getComputedStyle(el)
        if ((st.position === "fixed" || st.position === "absolute") && Number(st.zIndex || 0) >= 10 && !el.querySelector("h1")) el.remove()
      }
      document.documentElement.style.overflow = "auto"
      document.body.style.overflow = "auto"
    })
    .catch(() => undefined)
}

export async function capturePage(url: string, imagePath: string, highlight?: string, cssHeight = 1500): Promise<PageCapture> {
  const b = await open()
  const page = await b.newPage({ viewport: { width: CSS_WIDTH, height: cssHeight }, deviceScaleFactor: SCALE })
  say(`opening ${url}`)
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 })
  await settle(page)
  const title = await page.title()
  let rects: Rect[] = []
  if (highlight) {
    rects = await page.evaluate((needle: string) => {
      const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ")
      const want = norm(needle).trim()
      const blocks = Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, p, li, td, figcaption, blockquote"))
        .filter((b) => b.offsetParent !== null && norm(b.textContent ?? "").includes(want))
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      const block = blocks.find((b) => !b.closest("ol.references, .reflist, .references, footer, nav")) ?? blocks[0]
      if (!block) return []
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
      const pieces: { node: Text; start: number }[] = []
      let joined = ""
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        pieces.push({ node, start: joined.length })
        joined += norm(node.textContent ?? "")
      }
      const at = joined.indexOf(want)
      if (at < 0) return []
      const locate = (offset: number) => {
        const piece = [...pieces].reverse().find((p) => p.start <= offset)!
        return { node: piece.node, offset: Math.min(offset - piece.start, piece.node.length) }
      }
      const a = locate(at)
      const z = locate(at + want.length)
      const range = document.createRange()
      range.setStart(a.node, a.offset)
      range.setEnd(z.node, z.offset)
      return Array.from(range.getClientRects()).filter((r) => r.width > 2).map((r) => ({ x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }))
    }, highlight)
    if (!rects.length) say(`highlight not found on the page: "${highlight}"`)
  }
  const top = rects.length ? Math.max(0, rects[0]!.y - cssHeight * 0.3) : 0
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight)
  const clipTop = Math.max(0, Math.min(top, docHeight - cssHeight))
  await page.waitForTimeout(400)
  await page.screenshot({ path: imagePath, fullPage: true, clip: { x: 0, y: clipTop, width: CSS_WIDTH, height: cssHeight } })
  await page.close()
  return {
    url,
    image: imagePath,
    width: CSS_WIDTH * SCALE,
    height: cssHeight * SCALE,
    highlight: rects.map((r) => ({ x: r.x * SCALE, y: (r.y - clipTop) * SCALE, width: r.width * SCALE, height: r.height * SCALE })),
    title,
  }
}

export async function captureElement(url: string, imagePath: string, selector?: string): Promise<{ image: string; width: number; height: number }> {
  const b = await open()
  const page = await b.newPage({ viewport: { width: 900, height: 1400 }, deviceScaleFactor: SCALE })
  say(`opening ${url} for a photo`)
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 })
  await settle(page)
  const handle = selector
    ? await page.$(selector)
    : await page.evaluateHandle(() => {
        const imgs = Array.from(document.images).filter((i) => i.offsetParent !== null && i.naturalWidth > 200)
        imgs.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
        return imgs[0] ?? document.body
      })
  const el = handle?.asElement()
  if (!el) throw new Error(`no element for ${selector ?? "largest image"} on ${url}`)
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  const box = await el.boundingBox()
  await el.screenshot({ path: imagePath })
  await page.close()
  return { image: imagePath, width: Math.round((box?.width ?? 0) * SCALE), height: Math.round((box?.height ?? 0) * SCALE) }
}

export type ArticleCapture = PageCapture & { hero?: Rect }

export async function captureArticle(url: string, imagePath: string, highlight?: string): Promise<ArticleCapture> {
  const cssWidth = 1000
  const cssHeight = 1700
  const b = await open()
  const page = await b.newPage({ viewport: { width: cssWidth, height: 1200 }, deviceScaleFactor: SCALE })
  await blockAds(page)
  say(`opening ${url}`)
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 })
  await settle(page)
  await page.evaluate(async () => {
    for (let y = 0; y < 2600; y += 400) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 120))
    }
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(600)
  await settle(page)
  const found = await page.evaluate((needle: string | null) => {
    const norm = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ")
    const h1 = document.querySelector("h1")
    const h1Top = h1 ? h1.getBoundingClientRect().top + scrollY : 0
    let rects: { x: number; y: number; width: number; height: number }[] = []
    if (needle) {
      const want = norm(needle).trim()
      const blocks = Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, p, li, figcaption, blockquote"))
        .filter((b) => b.offsetParent !== null && norm(b.textContent ?? "").includes(want))
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      const block = blocks[0]
      if (block) {
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
        const pieces: { node: Text; start: number }[] = []
        let joined = ""
        while (walker.nextNode()) {
          const node = walker.currentNode as Text
          pieces.push({ node, start: joined.length })
          joined += norm(node.textContent ?? "")
        }
        const at = joined.indexOf(want)
        if (at >= 0) {
          const locate = (offset: number) => {
            const piece = [...pieces].reverse().find((p) => p.start <= offset)!
            return { node: piece.node, offset: Math.min(offset - piece.start, piece.node.length) }
          }
          const a = locate(at)
          const z = locate(at + want.length)
          const range = document.createRange()
          range.setStart(a.node, a.offset)
          range.setEnd(z.node, z.offset)
          rects = Array.from(range.getClientRects()).filter((r) => r.width > 2).map((r) => ({ x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }))
        }
      }
    }
    const imgs = Array.from(document.images).filter((i) => i.offsetParent !== null && i.clientWidth > 280 && i.clientHeight > 160)
    const heroImg = imgs.map((i) => ({ i, r: i.getBoundingClientRect() })).filter(({ r }) => r.top + scrollY > h1Top - 50).sort((a, b) => a.r.top - b.r.top)[0]
    const hero = heroImg ? { x: heroImg.r.x + scrollX, y: heroImg.r.y + scrollY, width: heroImg.r.width, height: heroImg.r.height } : undefined
    return { rects, h1Top, hero, docHeight: document.documentElement.scrollHeight }
  }, highlight ?? null)
  if (highlight && !found.rects.length) say(`highlight not found on the page: "${highlight}"`)
  const anchor = found.rects[0]?.y ?? found.h1Top
  const top = Math.max(0, Math.min(Math.min(found.h1Top, anchor) - 700, found.docHeight - cssHeight))
  await page.screenshot({ path: imagePath, fullPage: true, timeout: 90000, animations: "disabled", clip: { x: 0, y: top, width: cssWidth, height: cssHeight } })
  const title = await page.title()
  await page.close()
  const scale = (r: Rect) => ({ x: r.x * SCALE, y: (r.y - top) * SCALE, width: r.width * SCALE, height: r.height * SCALE })
  const hero = found.hero && found.hero.y - top < cssHeight ? scale(found.hero) : undefined
  return { url, image: imagePath, width: cssWidth * SCALE, height: cssHeight * SCALE, highlight: found.rects.map(scale), title, hero }
}

export type SearchHome = { image: string; width: number; height: number; box: Rect; fontPx: number; stops: number[] }

/** Google's home page in light mode, where its search field is, and each character's x from the field's left edge. */
export async function captureSearchHome(imagePath: string, query: string): Promise<SearchHome> {
  const b = await open()
  const context = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: SCALE, colorScheme: "light", locale: "en-US", extraHTTPHeaders: { "Sec-CH-Prefers-Color-Scheme": "light" } })
  const page = await context.newPage()
  say("opening google.com for the search screen")
  await page.goto("https://www.google.com/?hl=en&gl=us", { waitUntil: "domcontentloaded", timeout: 45000 })
  await settle(page)
  await page.waitForTimeout(800)
  const found = await page.evaluate((text: string) => {
    const field = document.querySelector<HTMLElement>('textarea[name="q"], input[name="q"]')
    if (!field) return undefined
    const r = field.getBoundingClientRect()
    const style = getComputedStyle(field)
    // A seasonal doodle would date the shot and pull the eye from the question.
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("img, svg, canvas, iframe"))) {
      const b = el.getBoundingClientRect()
      if (b.bottom < r.y && b.height > 100) el.style.visibility = "hidden"
    }
    const pen = document.createElement("canvas").getContext("2d")!
    pen.font = `${style.fontSize} Arial`
    return {
      box: { x: r.x + parseFloat(style.paddingLeft), y: r.y, width: r.width, height: r.height },
      fontPx: parseFloat(style.fontSize),
      stops: Array.from({ length: text.length + 1 }, (_, n) => pen.measureText(text.slice(0, n)).width),
    }
  }, query)
  if (!found) throw new Error("no search field on google.com (a consent or captcha page?)")
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.screenshot({ path: imagePath })
  await context.close()
  const s = (n: number) => n * SCALE
  return { image: imagePath, width: s(1920), height: s(1080), box: { x: s(found.box.x), y: s(found.box.y), width: s(found.box.width), height: s(found.box.height) }, fontPx: s(found.fontPx), stops: found.stops.map(s) }
}
