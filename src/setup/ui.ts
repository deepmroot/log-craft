// The installer's screen: the log-craft mark, one line per part with a spinner, a progress bar for downloads, the
// latest output line dimmed under it, and a welcome card at the end. Everything that scrolls past in a plain install
// goes to tools/setup.log instead, so a failure can still show its last lines. Used only in a real terminal; agents,
// --json and CI get the plain output.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { sink } from "../shared/run"
import { repoRoot } from "../shared/paths"
import { effectcraftHasBuild, fxHasBuild, type SetupEvents } from "./index"

const tty = process.stderr
const rgb = (r: number, g: number, b: number) => (s: string) => `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m`
export const c = {
  blue: rgb(59, 130, 246),
  teal: rgb(95, 192, 192),
  burn: rgb(255, 138, 61),
  chalk: rgb(242, 241, 234),
  dim: rgb(120, 128, 140),
  red: rgb(248, 113, 113),
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
}
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "")

export const pretty = () => process.env.LOGCRAFT_PRETTY === "1" || (!!tty.isTTY && !process.env.NO_COLOR && !process.env.CI)

/** What each part is called on screen, and roughly how big it is. */
const names: Record<string, [string, string]> = {
  system: ["System libraries", ""],
  node: ["Node.js", "30 MB"],
  hyperframes: ["Renderer and its browser", "150 MB"],
  ffmpeg: ["ffmpeg", "200 MB"],
  python: ["Python, OpenCV, Whisper and friends", "1 GB"],
  models: ["Depth and face models", "100 MB"],
  voice: ["Kokoro narrator voice", "205 MB"],
  blender: ["Blender", "400 MB"],
  effectcraft: effectcraftHasBuild() ? ["EffectCraft", "50 MB"] : ["EffectCraft (building from source, 10 to 20 min)", "2 GB"],
  templates: ["EffectCraft templates", "300 MB"],
  fx: fxHasBuild() ? ["log-craft effects", "1 MB"] : ["log-craft effects (building from source, a few min)", "20 MB"],
  library: ["Starter library", "200 MB"],
  logCli: ["log-cli", ""],
}
const nameOf = (id: string, label: string) => names[id]?.[0] ?? label.split(" (")[0]!

const side = () => [
  "",
  "",
  "",
  `${c.bold(c.chalk("log-craft"))}`,
  c.teal("you direct. your agent makes the film."),
  "",
  c.dim("free, open source, runs on your machine"),
]

type Grid = { size: number; grid: number[][]; order: [number, number][] }
const BLUE: [number, number, number] = [37, 99, 235]
const CHALK: [number, number, number] = [243, 234, 216]
const TIP: [number, number, number] = [255, 138, 61]

/** Renders the mark: `shown(x, y)` gives each pixel's colour or null. Two pixel rows per text row (half blocks). */
function paint(g: Grid, shown: (x: number, y: number) => [number, number, number] | null): string[] {
  const rows: string[] = []
  for (let y = 0; y < g.size; y += 2) {
    let row = ""
    for (let x = 0; x < g.size; x++) {
      const t = shown(x, y)
      const b = shown(x, y + 1)
      if (t && b) row += `\x1b[38;2;${t.join(";")}m\x1b[48;2;${b.join(";")}m▀\x1b[0m`
      else if (t) row += `\x1b[38;2;${t.join(";")}m▀\x1b[0m`
      else if (b) row += `\x1b[38;2;${b.join(";")}m▄\x1b[0m`
      else row += " "
    }
    rows.push(row)
  }
  return rows
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The opening: the blue badge opens out from its centre, the chalk mark draws itself with an orange tip, the name
 * types in. About two seconds; any key skips it. Plain terminals and LOGCRAFT_NO_INTRO get the still banner. */
export async function banner() {
  const file = join(repoRoot, "assets", "brand", "markGrid.json")
  if (!existsSync(file)) return void tty.write("\n  log-craft\n\n")
  const g = JSON.parse(readFileSync(file, "utf8")) as Grid
  const text = side()
  const h = g.size / 2
  const rows = Math.max(h, text.length)
  const frame = (mark: string[], words: string[]) => {
    let out = ""
    for (let i = 0; i < rows; i++) out += `\x1b[2K  ${mark[i] ?? " ".repeat(g.size)}   ${words[i] ?? ""}\n`
    return out
  }
  const still = () => paint(g, (x, y) => (g.grid[y]?.[x] === 2 ? CHALK : g.grid[y]?.[x] === 1 ? BLUE : null))
  tty.write("\n")
  if (process.env.LOGCRAFT_NO_INTRO || (!tty.isTTY && !process.env.LOGCRAFT_FORCE_INTRO)) return void tty.write(frame(still(), text) + "\n")

  let skip = false
  const stdin = process.stdin
  const onKey = () => (skip = true)
  if (stdin.isTTY) {
    stdin.setRawMode?.(true)
    stdin.resume()
    stdin.once("data", onKey)
  }
  tty.write("\x1b[?25l")
  const show = async (mark: string[], words: string[], ms: number) => {
    tty.write(frame(mark, words) + `\x1b[${rows}A`)
    if (!skip) await sleep(ms)
  }
  const blank = text.map(() => "")
  const mid = (g.size - 1) / 2

  // 1. The badge opens out from the centre, the arrow's lines already faintly in it.
  for (let f = 1; f <= 12 && !skip; f++) {
    const r = (f / 12) * (g.size * 0.75)
    await show(paint(g, (x, y) => (g.grid[y]?.[x] && Math.hypot(x - mid, y - mid) <= r ? BLUE : null)), blank, 28)
  }
  // 2. The chalk draws the mark, a few pixels a frame, the newest one glowing orange.
  const drawn = new Map<string, number>()
  const step = 2
  for (let i = 0; i < g.order.length && !skip; i += step) {
    for (let k = i; k < Math.min(i + step, g.order.length); k++) drawn.set(g.order[k]!.join(","), k)
    const head = Math.min(i + step, g.order.length) - 1
    await show(paint(g, (x, y) => {
      const k = drawn.get(`${x},${y}`)
      if (k !== undefined) return k >= head - 1 ? TIP : CHALK
      return g.grid[y]?.[x] ? BLUE : null
    }), blank, 32)
  }
  // 3. The name types in, then the tagline and the note.
  const name = "log-craft"
  for (let n = 1; n <= name.length && !skip; n++) {
    const words = [...blank]
    words[3] = c.bold(c.chalk(name.slice(0, n))) + c.burn("▌")
    await show(still(), words, 45)
  }
  await show(still(), [...text.slice(0, 5), "", ""], 260)
  tty.write(frame(still(), text) + "\n\x1b[?25h")
  if (stdin.isTTY) {
    stdin.off("data", onKey)
    stdin.setRawMode?.(false)
    stdin.pause()
  }
}

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
const time = (ms: number) => (ms < 60000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`)
const mb = (n: number) => `${Math.round(n / 1048576)} MB`

/** Draws the install. Returns the events for setup() and a close() that restores plain output. */
export function installScreen(): { events: SetupEvents; close: () => void; log: string } {
  const log = join(repoRoot, "tools", "setup.log")
  mkdirSync(join(repoRoot, "tools"), { recursive: true })
  writeFileSync(log, `log-craft setup, ${new Date().toISOString()}\n`)
  const recent: string[] = []
  let current: { id: string; name: string; start: number } | null = null
  let last = ""
  let bar: { done: number; total: number; what: string } | null = null
  let tick = 0
  let drawn = 0
  let total = 0
  let index = 0
  const width = () => Math.max(40, (tty.columns ?? 80) - 4)
  const fit = (s: string, w: number) => (strip(s).length > w ? s.slice(0, w - 1) + "…" : s)

  const clear = () => {
    for (let i = 0; i < drawn; i++) tty.write("\x1b[1A\x1b[2K")
    drawn = 0
  }
  const draw = () => {
    if (!current) return
    clear()
    const w = width()
    const head = `  ${c.blue(frames[tick++ % frames.length]!)} ${c.chalk(current.name)} ${c.dim(`${index}/${total} · ${time(Date.now() - current.start)}`)}`
    const lines = [head]
    if (bar) {
      const cells = Math.min(30, w - 30)
      const f = bar.total ? Math.min(1, bar.done / bar.total) : 0
      const fill = Math.round(f * cells)
      lines.push(`    ${c.blue("━".repeat(fill))}${c.dim("━".repeat(cells - fill))} ${c.dim(bar.total ? `${mb(bar.done)} of ${mb(bar.total)}` : mb(bar.done))}`)
    }
    if (last) lines.push(`    ${c.dim(fit(last, w - 4))}`)
    for (const l of lines) tty.write(l + "\n")
    drawn = lines.length
  }
  const timer = setInterval(draw, 90)

  sink.line = (s) => {
    appendFileSync(log, s + "\n")
    recent.push(s)
    if (recent.length > 14) recent.shift()
    last = s.replace(/^log-craft: /, "").trim()
    // The ready-built download wasn't there: say it's now a long source build.
    if (current?.id === "effectcraft" && /building from source|building EffectCraft/.test(last)) current.name = "EffectCraft (building from source, 10 to 20 min)"
    if (current?.id === "fx" && /building from source|^building the \w+ plug-in/.test(last)) current.name = "log-craft effects (building from source, a few min)"
    if (!/download/i.test(last)) bar = null
  }
  sink.progress = (done, t, what) => {
    bar = { done, total: t, what }
  }

  const events: SetupEvents = {
    plan: (parts) => {
      total = parts.length
      const todo = parts.filter((p) => !p.done)
      const mbs = todo.map((p) => names[p.id]?.[1] ?? "").reduce((t, v) => t + (Number(v.split(" ")[0]) || 0) * (v.endsWith("GB") ? 1024 : 1), 0)
      const size = mbs ? `about ${mbs >= 1024 ? `${(mbs / 1024).toFixed(1)} GB` : `${mbs} MB`}` : ""
      tty.write(`  ${c.bold(c.chalk(todo.length ? `Installing ${todo.length} of ${parts.length} parts` : "Everything is already installed"))}${todo.length && size ? c.dim(`  (${size}, into tools/, nothing system-wide)`) : ""}\n\n`)
    },
    start: (id, label) => {
      index++
      current = { id, name: nameOf(id, label), start: Date.now() }
      last = ""
      bar = null
      recent.length = 0
      appendFileSync(log, `\n== ${id}\n`)
      draw()
    },
    finish: (id, status, detail) => {
      if (status === "skipped") {
        index++
        tty.write(`  ${c.teal("✓")} ${c.chalk(nameOf(id, ""))} ${c.dim(detail === "already there" ? "already installed" : detail ?? "")}\n`)
        return
      }
      const took = current ? time(Date.now() - current.start) : ""
      const name = current?.name ?? nameOf(id, "")
      clear()
      current = null
      bar = null
      if (status === "installed") tty.write(`  ${c.teal("✓")} ${c.chalk(name)} ${c.dim(took)}\n`)
      else {
        appendFileSync(log, `FAILED: ${detail}\n`)
        tty.write(`  ${c.red("✗")} ${c.chalk(name)} ${c.dim(took)}\n`)
        tty.write(`    ${c.red(fit(detail ?? "", width() - 4))}\n`)
        for (const l of recent.slice(-6)) tty.write(`    ${c.dim(fit(l, width() - 4))}\n`)
        tty.write(`    ${c.dim("retry:")} ${c.chalk(`bun bin/logCraft.ts setup ${id}`)}  ${c.dim(`full log: tools/setup.log`)}\n`)
      }
    },
  }
  return {
    events,
    log,
    close: () => {
      clearInterval(timer)
      clear()
      sink.line = undefined
      sink.progress = undefined
    },
  }
}

/** The card at the end of a first install: what's ready, which apps are connected, what to say first. */
export function welcome(r: { failed: string[]; features: { name: string; ready: boolean }[]; connected: { app: string; status: string }[] }) {
  tty.write("\n")
  if (r.failed.length) tty.write(`  ${c.burn(`${r.failed.length} part${r.failed.length > 1 ? "s" : ""} didn't install.`)} ${c.dim("Everything else works; retry with the commands above.")}\n\n`)
  else tty.write(`  ${c.bold(c.chalk("You're set."))} ${c.teal("Time to make something.")}\n\n`)

  const apps = r.connected.filter((a) => a.status === "connected" || a.status === "already")
  tty.write(`  ${c.dim("Connected to")}  ${apps.length ? apps.map((a) => c.chalk(a.app)).join(c.dim(", ")) : c.dim("no AI apps found: run `bun bin/logCraft.ts connect` after installing one")}\n`)
  const ready = r.features.filter((f) => f.ready).length
  tty.write(`  ${c.dim("Ready")}         ${c.chalk(`${ready} of ${r.features.length} features`)} ${c.dim("(bun bin/logCraft.ts doctor lists them)")}\n\n`)

  const w = 58
  const line = (s = "") => `  ${c.dim("│")} ${s}${" ".repeat(Math.max(0, w - strip(s).length))} ${c.dim("│")}\n`
  tty.write(`  ${c.dim("╭" + "─".repeat(w + 2) + "╮")}\n`)
  tty.write(line(c.burn("Open your AI app and say:")))
  tty.write(line())
  tty.write(line(c.chalk('"make a 30 second trailer about the first computer bug"')))
  tty.write(line(c.chalk('"remake this video for my brand: <link>"')))
  tty.write(line())
  tty.write(line(`${c.dim("or see it work offline:")} ${c.teal("bun bin/logCraft.ts demo")}`))
  tty.write(`  ${c.dim("╰" + "─".repeat(w + 2) + "╯")}\n\n`)
}
