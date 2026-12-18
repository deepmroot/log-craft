// Frame-by-frame render of a page whose picture is a pure function of time. The page sets `window.ready` (a promise
// that resolves when its assets are loaded), `window.DURATION` (seconds) and `window.render(t)`, which draws time t
// from nothing but t: no clock, no unseeded random. three.js scenes work the same way, with preserveDrawingBuffer on
// so the screenshot sees the canvas. Each frame is a PNG piped into ffmpeg (tools/ffmpeg must be on PATH).
//
// WebGL runs on the GPU when there is one (`gl: "auto"`, the default, or LOGCRAFT_GL=auto|gpu|cpu). "cpu" is ANGLE on
// SwiftShader: slower, but the same pixels on every machine, so tests and CI use it. Auto falls back to it when
// Chrome only finds a software renderer. On Windows Chrome picks the integrated chip by default, so the GPU path
// reads chrome://gpu, picks the dedicated card and passes its LUID (LOGCRAFT_GPU=<name part> picks another).
//
// `workers` (or LOGCRAFT_WORKERS) Chromes draw frames at the same time. One ffmpeg still encodes them all, in order,
// so the video has no joins. This is why render(t) must not depend on which frame was drawn before it.
import { chromium, type Browser, type Page } from "playwright-core"
import { mkdirSync } from "node:fs"
import { availableParallelism, freemem } from "node:os"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

export type FrameOptions = {
  width?: number
  height?: number
  fps?: number
  crf?: number
  /** Times in seconds: write PNG stills into this folder instead of a video. */
  stills?: { times: number[]; dir: string }
  log?: (line: string) => void
  /** Where WebGL runs: the GPU, SwiftShader on the CPU, or the GPU when Chrome finds one (default). */
  gl?: GlMode
  /** How many Chromes draw frames at once. Default: by threads and free memory, up to 8. */
  workers?: number
}

export type GlMode = "auto" | "gpu" | "cpu"

// One Chrome for every 4 threads and every GB of free memory, up to 8: on a 32-thread 9950X3D with an RX 580, a 20 s
// three.js reel took 201 s with 1, 48 s with 4, 32 s with 8 and 40 s with 12.
const defaultWorkers = () => Math.max(1, Math.min(8, Math.floor(availableParallelism() / 4), Math.floor(freemem() / 2 ** 30)))

const CPU_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
const GPU_ARGS = ["--ignore-gpu-blocklist", "--enable-gpu-rasterization",
  `--use-angle=${process.platform === "win32" ? "d3d11" : process.platform === "darwin" ? "metal" : "vulkan"}`]
const SOFTWARE = /swiftshader|llvmpipe|softpipe|microsoft basic render/i

// Integrated and virtual adapters, by the names Chrome lists them under.
const INTEGRATED = /Radeon\(TM\) Graphics|Radeon Graphics|Intel\(R\) (UHD|HD|Iris)|Microsoft Basic|Idd Device|Vega \d+ Graphics/i

type Adapter = { luid: string; name: string }

/** The GPU to use, on Windows: LOGCRAFT_GPU's match, else the first dedicated card. Null when there is none; throws
 *  when Chrome's list can't be read, so a failed read never passes for "no dedicated card". */
async function pickAdapter(base: string[]): Promise<Adapter | null> {
  if (process.platform !== "win32") return null
  const want = process.env.LOGCRAFT_GPU?.toLowerCase()
  const browser = await chromium.launch({ executablePath: chrome, args: [...base, ...GPU_ARGS] })
  try {
    const page = await browser.newPage()
    await page.goto("chrome://gpu")
    let gpus: Adapter[] = []
    // The page fills in as Chrome learns about the cards, so look again before deciding there is no dedicated one.
    for (let i = 0; i < 10; i++) {
      const text: string = await page.evaluate(() => (document.querySelector("info-view") as any)?.shadowRoot?.textContent ?? "")
      gpus = [...text.matchAll(/GPU\d+\s*:\s*VENDOR=[^\[]*\[([^\]]+)\][^]*?LUID=\{(-?\d+),(-?\d+)\}/g)].map((m) => ({ name: m[1], luid: `${m[2]},${m[3]}` }))
      const found = gpus.find((g) => want ? g.name.toLowerCase().includes(want) : !INTEGRATED.test(g.name))
      if (found) return found
      await page.waitForTimeout(300)
    }
    if (!gpus.length) throw new Error("couldn't read the graphics cards from chrome://gpu")
    if (want) throw new Error(`no graphics card matches LOGCRAFT_GPU=${want}: ${gpus.map((g) => g.name).join(", ")}`)
    return null
  } finally {
    await browser.close()
  }
}

type Launched = { browser: Browser; args: string[]; renderer: string }

/** A Chrome whose WebGL is checked to run on `adapter`, when one was picked. */
async function launchOn(args: string[], adapter: Adapter | null): Promise<Launched> {
  const browser = await chromium.launch({ executablePath: chrome, args })
  try {
    const renderer = (await glRenderer(browser)) ?? "none"
    if (adapter && !renderer.includes(adapter.name)) throw new Error(`Chrome used "${renderer}" instead of ${adapter.name}`)
    return { browser, args, renderer }
  } catch (e) {
    await browser.close()
    throw e
  }
}

async function retry<T>(run: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) try { return await run() } catch (e) { if (i === tries) throw e }
}

async function launch(gl: GlMode, log: (line: string) => void): Promise<Launched & { adapter: Adapter | null }> {
  const base = ["--allow-file-access-from-files", "--font-render-hinting=none"]
  if (gl !== "cpu") {
    try {
      const adapter = await retry(() => pickAdapter(base))
      const args = [...base, ...GPU_ARGS, ...(adapter ? [`--use-adapter-luid=${adapter.luid}`] : [])]
      const on = await retry(() => launchOn(args, adapter))
      if (on.renderer !== "none" && !SOFTWARE.test(on.renderer)) return { ...on, adapter }
      await on.browser.close()
      throw new Error("Chrome found no GPU")
    } catch (e) {
      if (gl === "gpu") throw e
      log(`webgl: GPU not usable, drawing on the CPU (${e instanceof Error ? e.message : e})`)
    }
  }
  return { ...(await launchOn([...base, ...CPU_ARGS], null)), adapter: null }
}

async function glRenderer(browser: Browser): Promise<string | null> {
  const page = await browser.newPage()
  try {
    return await page.evaluate(() => {
      const g = document.createElement("canvas").getContext("webgl2")
      if (!g) return null
      const e = g.getExtension("WEBGL_debug_renderer_info")
      return String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER))
    })
  } finally { await page.close() }
}

const chrome = process.env.CHROME ?? (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome")

export async function renderFrames(html: string, out: string, opts: FrameOptions = {}): Promise<void> {
  const { width = 1920, height = 1080, fps = 30, crf = 16, log = console.log } = opts
  const gl = opts.gl ?? (process.env.LOGCRAFT_GL as GlMode | undefined) ?? "auto"
  const workers = Math.floor(opts.workers ?? Number(process.env.LOGCRAFT_WORKERS || defaultWorkers()))
  if (!(workers >= 1)) throw new Error("workers must be a whole number, 1 or more")
  const { browser, args, renderer, adapter } = await launch(gl, log)
  log(`webgl: ${renderer}`)
  const browsers = [browser]
  const errors: string[] = []
  const open = async (b: Browser) => {
    const page = await b.newPage({ viewport: { width, height } })
    page.on("pageerror", (e) => errors.push(String(e)))
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
    await page.goto(pathToFileURL(html).href)
    await page.waitForFunction(() => (window as any).ready !== undefined, null, { timeout: 30000 }).catch(() => {})
    await page.evaluate(() => (window as any).ready)
    if (errors.length) throw new Error(`page errors:\n${errors.join("\n")}`)
    return page
  }
  const draw = (page: Page, t: number) => page.evaluate((t) => (window as any).render(t), t)
  let ff: ReturnType<typeof encoder> | undefined
  try {
    const first = await open(browser)
    if (opts.stills) {
      mkdirSync(opts.stills.dir, { recursive: true })
      for (const t of opts.stills.times) {
        await draw(first, t)
        await first.screenshot({ path: join(opts.stills.dir, `t${t}.png`) })
      }
      log(`stills in ${opts.stills.dir}`)
      return
    }
    const duration: number = await first.evaluate(() => (window as any).DURATION)
    const frames = Math.round(duration * fps)
    const pages = [first]
    while (pages.length < Math.min(workers, frames)) {
      const { browser: b } = await retry(() => launchOn(args, adapter))
      browsers.push(b)
      pages.push(await open(b))
    }
    mkdirSync(dirname(out), { recursive: true })
    const enc = ff = encoder(out, fps, crf)

    // Each page takes the next undrawn frame. Finished frames wait in `done` until their turn to be encoded; a page
    // that gets too far ahead of the encoder waits, so memory stays bounded.
    const done = new Map<number, Buffer>()
    const ahead = pages.length * 4
    let next = 0, written = 0, writing = false
    let wake: (() => void)[] = []
    const encode = async () => {
      if (writing) return
      writing = true
      while (done.has(written)) {
        enc.stdin.write(done.get(written)!)
        await enc.stdin.flush()
        done.delete(written)
        if (written % 60 === 0) log(`frame ${written}/${frames}`)
        written++
        wake.forEach((w) => w())
        wake = []
      }
      writing = false
    }
    await Promise.all(pages.map(async (page) => {
      while (next < frames) {
        const f = next++
        while (f - written >= ahead) await new Promise<void>((w) => wake.push(w))
        await draw(page, f / fps)
        done.set(f, await page.screenshot({ type: "png" }))
        await encode()
      }
    }))
    enc.stdin.end()
    if ((await enc.exited) !== 0) throw new Error("ffmpeg failed")
    if (errors.length) throw new Error(`page errors:\n${errors.join("\n")}`)
    if (written !== frames) throw new Error(`encoded ${written} of ${frames} frames`)
    log(`wrote ${out} (${frames} frames, ${pages.length} Chromes)`)
  } finally {
    if (ff && ff.exitCode === null) ff.kill()
    await Promise.all(browsers.map((b) => b.close()))
  }
}

function encoder(out: string, fps: number, crf: number) {
  return Bun.spawn(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdin: "pipe", env: process.env })
}
