// A logo lockup (a mark and a wordmark, black on transparent) drawn by Chrome into a large PNG for EffectCraft.
import { readFileSync } from "node:fs"
import { chromium } from "playwright-core"
import { esc } from "./look"

export async function lockup(markSvg: string, word: string, out: string, height = 600): Promise<[number, number]> {
  const svg = readFileSync(markSvg, "utf8").replace(/<title>.*?<\/title>/, "").replace("<svg ", `<svg style="height:${height}px;width:auto;fill:#000" `)
  const html = `<!doctype html><html><body style="margin:0;background:transparent"><div id="l" style="display:inline-flex;align-items:center;gap:${Math.round(height * 0.22)}px;padding:${Math.round(height * 0.08)}px">${svg}${word ? `<span style="font:700 ${Math.round(height * 0.62)}px Arial, Helvetica, sans-serif;letter-spacing:-0.02em;color:#000">${esc(word)}</span>` : ""}</div></body></html>`
  const browser = await chromium.launch({ channel: "chrome", headless: true })
  try {
    const page = await browser.newPage()
    await page.setContent(html)
    const box = await page.locator("#l").boundingBox()
    await page.locator("#l").screenshot({ path: out, omitBackground: true })
    return [Math.round(box!.width), Math.round(box!.height)]
  } finally {
    await browser.close()
  }
}
