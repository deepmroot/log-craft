// `log-craft doctor` says what's installed and which features are ready; `log-craft setup [part...]` installs the free
// parts into tools/ (downloads are listed with their size before they start). Nothing is installed system-wide, and
// nothing paid is bought: keys for paid services go in .env by hand.
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { hyperframesVersion, repoRoot, workDir } from "../shared/paths"
import { run, say, sink } from "../shared/run"
import { gatewayBalance, gatewayReady } from "../router/gateway"
import { blenderPath, effectcraftPath, tools, toolsDir, useTools, windows } from "./tools"

export const pins = {
  python: "3.12",
  pythonPackages: ["numpy", "opencv-contrib-python", "pillow", "librosa", "soundfile", "faster-whisper", "av<19", "onnxruntime", "mediapipe", "rembg", "yt-dlp"],
  blender: "5.3.0",
  effectcraftRepo: "https://github.com/matthewdonsemail-lab/effectcraft.git",
  effectcraftCommit: "57ae4b0a34107f61cfe768ab02475a8f30851836",
  // Ready-built EffectCraft CLIs (scripts/packEffectcraft.ts) are release assets here, checked against
  // src/setup/effectcraftBuilds.json; setup builds from source when there's none for this platform.
  effectcraftBuilds: "https://github.com/deepmroot/log-craft/releases/download/effectcraft-57ae4b0",
  // Ready-built log-craft effects (scripts/packFx.ts): a release per version of the source, fx-<hash>, checked against
  // src/setup/fxBuilds.json.
  fxBuilds: "https://github.com/deepmroot/log-craft/releases/download",
  templatesRepo: "https://github.com/matthewdonsemail-lab/listeningkit-templates.git",
  templatesCommit: "3d1bc7984b79619a37759ee5d164636af6787b0c",
  ntscRsRepo: "https://github.com/ntsc-rs/ntsc-rs.git",
  ntscRsCommit: "54c6e8e07226ea8c9560698cfa81039c5728d3bb",
  logCliRepo: "https://github.com/matthewdonsemail-lab/log-cli.git",
  depthModel: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx",
  faceModel: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task",
  kokoroPackage: "kokoro-onnx==0.6.1",
  kokoroModel: "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.fp16.onnx",
  kokoroVoices: "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
}

const templatesRoot = join(repoRoot, "templates")
const fxRoot = join(repoRoot, "fx")
const fxPlugins = ["vhs", "film", "crt", "transitions", "stylize", "camera"]
/** log-craft's own effects as a command-line ffmpeg filter (fx/cli). */
export const fxBin = join(fxRoot, "cli", "target", "release", windows ? "logcraft-fx.exe" : "logcraft-fx")

/** EffectCraft's settings folder, where it loads effect plug-ins from `Plug-ins` at start-up. */
function effectcraftPluginsDir(): string | null {
  if (windows) return process.env.APPDATA ? join(process.env.APPDATA, "EffectCraft", "Plug-ins") : null
  const home = process.env.HOME
  if (!home) return null
  if (process.platform === "darwin") return join(home, "Library", "Application Support", "EffectCraft", "Plug-ins")
  return join(process.env.XDG_CONFIG_HOME ?? join(home, ".config"), "effectcraft", "Plug-ins")
}

/** The templates repo hard-codes Matt's EffectCraft CLI path (C:/Users/0/...); point every script at ours. */
function pointTemplatesAtEffectcraft(): number {
  const cli = effectcraftPath().replaceAll("\\", "/")
  const old = /(?:[A-Za-z]:|\/[a-z])\/Users\/0\/effectcraft\/target\/release\/effectcraft-cli\.exe/g
  let count = 0
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules" || e.name === "target") continue
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(py|sh|mjs|js|ts)$/.test(e.name)) {
        const text = readFileSync(p, "utf8")
        if (!old.test(text)) continue
        old.lastIndex = 0
        writeFileSync(p, text.replace(old, cli))
        count++
      }
    }
  }
  walk(templatesRoot)
  return count
}

const arm = process.arch === "arm64"
const os = windows ? "windows" : process.platform === "darwin" ? "mac" : "linux"

/** This machine's name in ready-built archives: windows-x64, mac-arm64, linux-x64... */
export const effectcraftPlatform = () => `${os}-${arm ? "arm64" : "x64"}`

/** Whether a ready-built EffectCraft exists for this platform (else setup builds it from source). */
export function effectcraftHasBuild(): boolean {
  const index = join(repoRoot, "src", "setup", "effectcraftBuilds.json")
  if (!existsSync(index) || process.env.LOGCRAFT_BUILD_EFFECTCRAFT) return false
  const builds = JSON.parse(readFileSync(index, "utf8")) as { commit: string; platforms?: Record<string, unknown> }
  return builds.commit === pins.effectcraftCommit && !!builds.platforms?.[effectcraftPlatform()]
}

/** Downloads the ready-built EffectCraft CLI for this platform and checks its SHA-256. False when there isn't one. */
async function effectcraftPrebuilt(): Promise<boolean> {
  const index = join(repoRoot, "src", "setup", "effectcraftBuilds.json")
  if (!existsSync(index) || process.env.LOGCRAFT_BUILD_EFFECTCRAFT) return false
  const builds = JSON.parse(readFileSync(index, "utf8")) as { commit: string; platforms: Record<string, { file: string; sha256: string }> }
  const build = builds.platforms?.[effectcraftPlatform()]
  if (!build || builds.commit !== pins.effectcraftCommit) return false
  const into = join(tools.effectcraftCli, "..")
  if (!(await fetchBuild("EffectCraft", process.env.LOGCRAFT_EFFECTCRAFT_URL ?? pins.effectcraftBuilds, build, into))) return false
  if (!windows) await run("chmod", ["+x", `"${tools.effectcraftCli}"`], { quiet: true })
  return existsSync(tools.effectcraftCli)
}

/** Downloads a ready-built archive, checks its SHA-256 and unpacks it into `into`. False when it can't be downloaded;
 *  throws when the checksum is wrong. */
async function fetchBuild(name: string, url: string, build: { file: string; sha256: string }, into: string): Promise<boolean> {
  mkdirSync(toolsDir, { recursive: true })
  const archive = join(toolsDir, build.file)
  try {
    await download(`${url}/${build.file}`, archive)
  } catch (e) {
    say(`no ready-built ${name} (${(e as Error).message}); building from source instead`)
    return false
  }
  const sha = createHash("sha256").update(readFileSync(archive)).digest("hex")
  if (sha !== build.sha256) {
    rmSync(archive, { force: true })
    throw new Error(`the ${name} download doesn't match its checksum (got ${sha.slice(0, 12)}); not using it`)
  }
  mkdirSync(into, { recursive: true })
  const tar = windows ? "C:\\Windows\\System32\\tar.exe" : "tar"
  const r = await run(tar, ["-xf", `"${archive}"`, "-C", `"${into}"`], { quiet: true })
  rmSync(archive, { force: true })
  if (r.code !== 0) throw new Error(`could not unpack ${name}: ${r.stderr.slice(-300)}`)
  return true
}

/** A hash of everything the effects are built from, so a ready-built copy is only used for the source it came from. */
export function fxSource(): string {
  const files: string[] = []
  const walk = (rel: string) => {
    for (const e of readdirSync(join(fxRoot, rel), { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${rel}/${e.name}`)
      else files.push(`${rel}/${e.name}`)
    }
  }
  for (const d of ["common", "cli", ...fxPlugins]) {
    files.push(`${d}/Cargo.toml`)
    if (d !== "common") files.push(`${d}/Cargo.lock`)
    walk(`${d}/src`)
  }
  const hash = createHash("sha256").update(pins.ntscRsCommit)
  // Git may check files out with CRLF on Windows: hash them as LF.
  for (const f of files.sort()) hash.update(`\n${f}\n`).update(readFileSync(join(fxRoot, f), "utf8").replaceAll("\r\n", "\n"))
  return hash.digest("hex").slice(0, 12)
}

function fxBuild(): { file: string; sha256: string; source: string } | null {
  const index = join(repoRoot, "src", "setup", "fxBuilds.json")
  if (!existsSync(index) || process.env.LOGCRAFT_BUILD_FX) return null
  const builds = JSON.parse(readFileSync(index, "utf8")) as { source: string; platforms?: Record<string, { file: string; sha256: string }> }
  const build = builds.platforms?.[effectcraftPlatform()]
  return build && builds.source === fxSource() ? { ...build, source: builds.source } : null
}

/** Whether ready-built effects exist for this platform and this source (else setup builds them). */
export const fxHasBuild = () => !!fxBuild()

/** Downloads log-craft's effects ready-built. False when there are none for this platform or this source. */
async function fxPrebuilt(): Promise<boolean> {
  const build = fxBuild()
  if (!build) return false
  const into = join(toolsDir, "fx", "ready")
  rmSync(into, { recursive: true, force: true })
  if (!(await fetchBuild("log-craft effects", process.env.LOGCRAFT_FX_URL ?? `${pins.fxBuilds}/fx-${build.source}`, build, into))) return false
  cpSync(join(into, "dist"), join(fxRoot, "dist"), { recursive: true })
  mkdirSync(join(fxBin, ".."), { recursive: true })
  cpSync(join(into, "bin", fxBin.split(/[\\/]/).pop()!), fxBin)
  rmSync(into, { recursive: true, force: true })
  if (!windows) await run("chmod", ["+x", `"${fxBin}"`], { quiet: true })
  return true
}

/** Builds the effects from source into fx/dist and fx/cli/target (a few minutes the first time). */
export async function buildFx(): Promise<void> {
  await needRust()
  const ntsc = join(toolsDir, "fx", "ntsc-rs")
  if (!existsSync(join(ntsc, ".git"))) {
    const r = await run("git", ["clone", "--filter=blob:none", pins.ntscRsRepo, `"${ntsc}"`])
    if (r.code !== 0) throw new Error("could not clone ntsc-rs")
  }
  await run("git", ["-C", `"${ntsc}"`, "fetch", "--quiet", "origin", pins.ntscRsCommit], { quiet: true })
  const co = await run("git", ["-C", `"${ntsc}"`, "checkout", "--quiet", pins.ntscRsCommit])
  if (co.code !== 0) throw new Error(`could not check out ntsc-rs ${pins.ntscRsCommit}`)
  const wasm = await run("rustup", ["target", "add", "wasm32-unknown-unknown"], { quiet: true })
  if (wasm.code !== 0) say("couldn't add Rust's WebAssembly target with rustup; trying the build anyway")
  const dist = join(fxRoot, "dist")
  mkdirSync(dist, { recursive: true })
  for (const n of fxPlugins) {
    say(`building the ${n} plug-in`)
    const b = await run("cargo", ["build", "--release", "--target", "wasm32-unknown-unknown"], { cwd: join(fxRoot, n) })
    if (b.code !== 0) throw new Error(`the ${n} plug-in build failed; read the cargo output above`)
    cpSync(join(fxRoot, n, "target", "wasm32-unknown-unknown", "release", `logcraft_${n}.wasm`), join(dist, `logcraft_${n}.wasm`))
  }
  say("building the logcraft-fx command")
  const c = await run("cargo", ["build", "--release"], { cwd: join(fxRoot, "cli") })
  if (c.code !== 0) throw new Error("the logcraft-fx build failed; read the cargo output above")
}

/** Uses the machine's Rust, or installs a private one into tools/rust. */
async function needRust(): Promise<void> {
  if (await ok("cargo", ["--version"])) return
  say("no Rust: installing a private toolchain into tools/rust")
  const init = join(toolsDir, windows ? "rustup-init.exe" : "rustup-init")
  await download(`https://static.rust-lang.org/rustup/dist/${rustTriple()}/${windows ? "rustup-init.exe" : "rustup-init"}`, init)
  if (!windows) await run("chmod", ["+x", `"${init}"`], { quiet: true })
  process.env.CARGO_HOME = join(tools.rust, "cargo")
  process.env.RUSTUP_HOME = join(tools.rust, "rustup")
  const r = await run(`"${init}"`, ["-y", "--no-modify-path", "--profile", "minimal"])
  rmSync(init, { force: true })
  if (r.code !== 0) throw new Error(`rustup failed${windows ? "; Windows also needs the Visual Studio C++ Build Tools" : ""}`)
  useTools()
}

type Part = { id: string; label: string; optional?: boolean; check: () => Promise<string | null>; install?: () => Promise<void>; manual?: string }

const ok = async (cmd: string, args: string[]) => (await run(cmd, args, { quiet: true })).code === 0
const firstLine = async (cmd: string, args: string[]) => {
  const r = await run(cmd, args, { quiet: true })
  return r.code === 0 ? (r.stdout || r.stderr).trim().split(/\r?\n/)[0]! : null
}

async function download(url: string, dest: string): Promise<void> {
  const head = await fetch(url, { method: "HEAD", redirect: "follow" })
  const size = Number(head.headers.get("content-length") ?? 0)
  say(`downloading ${url.split("/").pop()} (${size ? `${Math.round(size / 1048576)} MB` : "size unknown"})`)
  const res = await fetch(url, { redirect: "follow" })
  if (!res.ok) throw new Error(`download failed (${res.status}): ${url}`)
  if (!sink.progress || !res.body) return void (await Bun.write(dest, res))
  // Stream it so the installer can draw a progress bar.
  const name = url.split("/").pop() ?? "download"
  const out = Bun.file(dest).writer()
  let done = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done: end, value } = await reader.read()
    if (end) break
    out.write(value)
    done += value.length
    sink.progress(done, size, name)
  }
  await out.end()
}

/** Extracts an archive into `into`, then lifts its single top folder so `into` holds the contents directly. */
async function unpack(archive: string, into: string): Promise<void> {
  const tmp = `${into}.unpack`
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const tar = windows ? "C:\\Windows\\System32\\tar.exe" : "tar"
  const r = await run(tar, ["-xf", `"${archive}"`, "-C", `"${tmp}"`], { quiet: true })
  if (r.code !== 0) throw new Error(`could not unpack ${archive}: ${r.stderr.slice(-300)}`)
  const top = readdirSync(tmp)
  rmSync(into, { recursive: true, force: true })
  if (top.length === 1) renameSync(join(tmp, top[0]!), into)
  else renameSync(tmp, into)
  rmSync(tmp, { recursive: true, force: true })
  rmSync(archive, { force: true })
}

const uvAsset = () => (windows ? "uv-x86_64-pc-windows-msvc.zip" : os === "mac" ? `uv-${arm ? "aarch64" : "x86_64"}-apple-darwin.tar.gz` : `uv-${arm ? "aarch64" : "x86_64"}-unknown-linux-gnu.tar.gz`)
const rustTriple = () => (windows ? "x86_64-pc-windows-msvc" : os === "mac" ? `${arm ? "aarch64" : "x86_64"}-apple-darwin` : `${arm ? "aarch64" : "x86_64"}-unknown-linux-gnu`)

// Libraries the downloaded tools need that a minimal Linux (a fresh WSL or server) doesn't have, with the
// Debian/Ubuntu package for each. Installing them needs sudo, so setup asks the user to run one apt command.
const systemNeeds: { lib?: string; bin?: string; pkg: string; for: string }[] = [
  { lib: "libatomic.so.1", pkg: "libatomic1", for: "Node" },
  { lib: "libnss3.so", pkg: "libnss3", for: "Chrome" },
  { lib: "libasound.so.2", pkg: "libasound2t64", for: "Chrome" },
  { lib: "libSM.so.6", pkg: "libsm6", for: "Blender" },
  { lib: "libICE.so.6", pkg: "libice6", for: "Blender" },
  { bin: "cc", pkg: "build-essential", for: "EffectCraft" },
  { bin: "xz", pkg: "xz-utils", for: "unpacking downloads" },
  { bin: "git", pkg: "git", for: "EffectCraft" },
]

async function missingSystem(): Promise<typeof systemNeeds> {
  if (os !== "linux") return []
  const ldconfig = existsSync("/sbin/ldconfig") ? "/sbin/ldconfig" : "ldconfig"
  const libs = (await run(ldconfig, ["-p"], { quiet: true })).stdout
  const out: typeof systemNeeds = []
  for (const n of systemNeeds) if (n.lib ? !libs.includes(n.lib) : !(await ok("sh", ["-c", `command -v ${n.bin}`]))) out.push(n)
  return out
}

const aptLine = (needs: typeof systemNeeds) => `sudo apt-get install -y ${[...new Set(needs.map((n) => n.pkg))].join(" ")}`

export const parts: Part[] = [
  {
    id: "system",
    label: "System libraries (Linux: Node, Chrome, Blender and the EffectCraft build need them)",
    check: async () => {
      const m = await missingSystem()
      return m.length ? `missing ${m.map((n) => `${n.pkg} (${n.for})`).join(", ")}: run  ${aptLine(m)}  (on Ubuntu before 24.04, libasound2 instead of libasound2t64)` : null
    },
    manual: "install the packages named above with your package manager (needs sudo), then run setup again",
  },
  {
    id: "node",
    label: "Node.js (runs HyperFrames)",
    check: async () => {
      const v = await firstLine("node", ["--version"])
      return v && Number(v.replace("v", "").split(".")[0]) >= 18 ? null : "Node 18 or newer not found"
    },
    install: async () => {
      const index = (await (await fetch("https://nodejs.org/dist/index.json")).json()) as { version: string; lts: string | false }[]
      const v = index.find((r) => r.lts)!.version
      const name = windows ? `node-${v}-win-x64.zip` : `node-${v}-${os === "mac" ? "darwin" : "linux"}-${arm ? "arm64" : "x64"}.tar.${os === "mac" ? "gz" : "xz"}`
      const file = join(toolsDir, name)
      await download(`https://nodejs.org/dist/${v}/${name}`, file)
      await unpack(file, join(toolsDir, "node"))
    },
  },
  {
    id: "hyperframes",
    label: `HyperFrames ${hyperframesVersion} and its browser`,
    // Only the browser: `hyperframes doctor` also fails on optional extras log-craft doesn't use (Docker, MusicGen).
    check: async () => {
      const r = await run("npx", ["--yes", `hyperframes@${hyperframesVersion}`, "browser", "path"], { quiet: true })
      const path = (r.stdout.trim().split(/\r?\n/).pop() ?? "").trim()
      return r.code === 0 && path && existsSync(path) ? null : `HyperFrames' Chrome not found: ${(r.stdout + r.stderr).trim().split(/\r?\n/).slice(-2).join(" / ")}`
    },
    install: async () => {
      await run("npx", ["--yes", `hyperframes@${hyperframesVersion}`, "browser", "ensure"])
    },
  },
  {
    id: "ffmpeg",
    label: "ffmpeg and ffprobe",
    check: async () => ((await ok("ffmpeg", ["-version"])) && (await ok("ffprobe", ["-version"])) ? null : "ffmpeg not found"),
    install: async () => {
      if (os === "mac") throw new Error("on a Mac, run: brew install ffmpeg")
      const name = windows ? "ffmpeg-master-latest-win64-gpl.zip" : `ffmpeg-master-latest-linux${arm ? "arm64" : "64"}-gpl.tar.xz`
      const file = join(toolsDir, name)
      await download(`https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/${name}`, file)
      await unpack(file, join(toolsDir, "ffmpeg"))
    },
  },
  {
    id: "python",
    label: `Python ${pins.python} with OpenCV, librosa, faster-whisper, onnxruntime, MediaPipe, rembg, yt-dlp`,
    check: async () => {
      if (!existsSync(tools.python)) return "the bundled Python isn't set up"
      const r = await run(`"${tools.python}"`, ["-c", '"import cv2, numpy, librosa, faster_whisper, onnxruntime, mediapipe, rembg, PIL, soundfile; cv2.CascadeClassifier"'], { quiet: true })
      return r.code === 0 ? null : `a package is missing: ${r.stderr.trim().split(/\r?\n/).pop()}`
    },
    install: async () => {
      if (!existsSync(tools.uv)) {
        const file = join(toolsDir, uvAsset())
        await download(`https://github.com/astral-sh/uv/releases/latest/download/${uvAsset()}`, file)
        await unpack(file, join(toolsDir, "uv"))
      }
      const env = { UV_PYTHON_INSTALL_DIR: join(toolsDir, "uv", "pythons"), UV_CACHE_DIR: join(toolsDir, "uv", "cache") }
      Object.assign(process.env, env)
      if (!existsSync(tools.python)) {
        const r = await run(`"${tools.uv}"`, ["venv", `"${join(toolsDir, "python")}"`, "--python", pins.python])
        if (r.code !== 0) throw new Error("uv could not make the Python environment")
      }
      say("installing Python packages (a few hundred MB)")
      const r = await run(`"${tools.uv}"`, ["pip", "install", "--python", `"${tools.python}"`, ...pins.pythonPackages])
      if (r.code !== 0) throw new Error("uv could not install the Python packages")
      // opencv-python and opencv-contrib-python (MediaPipe's) share one cv2 folder, and whichever installs last wins;
      // the plain one has no face detector. Keep only the contrib build.
      const plain = await run(`"${tools.uv}"`, ["pip", "uninstall", "--python", `"${tools.python}"`, "opencv-python", "opencv-python-headless"], { quiet: true })
      if (plain.code === 0 && /Uninstalled/.test(plain.stderr + plain.stdout)) await run(`"${tools.uv}"`, ["pip", "install", "--python", `"${tools.python}"`, "--reinstall-package", "opencv-contrib-python", "opencv-contrib-python"])
    },
  },
  {
    id: "models",
    label: "Depth Anything V2 small and the MediaPipe face landmarker",
    check: async () => (existsSync(tools.depthModel) && existsSync(tools.faceModel) ? null : "models not downloaded"),
    install: async () => {
      mkdirSync(tools.models, { recursive: true })
      const old = join(workDir, "tools", "models")
      for (const [file, url] of [[tools.depthModel, pins.depthModel], [tools.faceModel, pins.faceModel]] as const) {
        if (existsSync(file)) continue
        const name = file.split(/[\\/]/).pop()!
        if (existsSync(join(old, name))) cpSync(join(old, name), file)
        else await download(url, file)
      }
    },
  },
  {
    id: "voice",
    label: "Kokoro: a free local narrator voice (Apache-2.0, about 205 MB)",
    check: async () => {
      if (!existsSync(tools.kokoroModel) || !existsSync(tools.kokoroVoices)) return "the Kokoro model isn't downloaded"
      const r = await run(`"${tools.python}"`, ["-c", '"import kokoro_onnx"'], { quiet: true })
      return r.code === 0 ? null : "kokoro-onnx isn't installed in the bundled Python"
    },
    install: async () => {
      if (!existsSync(tools.python)) throw new Error("set up python first: log-craft setup python")
      const r = await run(`"${tools.uv}"`, ["pip", "install", "--python", `"${tools.python}"`, `"${pins.kokoroPackage}"`])
      if (r.code !== 0) throw new Error("uv could not install kokoro-onnx")
      mkdirSync(tools.models, { recursive: true })
      for (const [file, url] of [[tools.kokoroModel, pins.kokoroModel], [tools.kokoroVoices, pins.kokoroVoices]] as const) if (!existsSync(file)) await download(url, file)
    },
  },
  {
    id: "blender",
    label: `Blender ${pins.blender} (3D busts)`,
    check: async () => ((await firstLine(`"${blenderPath()}"`, ["--version"]))?.startsWith("Blender") ? null : "Blender not found"),
    install: async () => {
      if (os === "mac") throw new Error("on a Mac, install Blender from blender.org and set BLENDER to its binary")
      const minor = pins.blender.split(".").slice(0, 2).join(".")
      const name = windows ? `blender-${pins.blender}-windows-x64.zip` : `blender-${pins.blender}-linux-x64.tar.xz`
      const file = join(toolsDir, name)
      await download(`https://download.blender.org/release/Blender${minor}/${name}`, file)
      await unpack(file, tools.blenderDir)
    },
  },
  {
    id: "effectcraft",
    label: "EffectCraft CLI (red edits): ready-built, or built from source",
    check: async () => (existsSync(effectcraftPath()) ? null : "EffectCraft CLI not built"),
    install: async () => {
      // Matt's live-reload build, ready-made for this platform: a download instead of a 10 to 20 minute build.
      if (await effectcraftPrebuilt()) return
      await needRust()
      if (!existsSync(join(tools.effectcraftRepo, ".git"))) {
        const r = await run("git", ["clone", "--filter=blob:none", pins.effectcraftRepo, `"${tools.effectcraftRepo}"`])
        if (r.code !== 0) throw new Error("could not clone EffectCraft")
      }
      await run("git", ["-C", `"${tools.effectcraftRepo}"`, "fetch", "--quiet", "origin", pins.effectcraftCommit], { quiet: true })
      const co = await run("git", ["-C", `"${tools.effectcraftRepo}"`, "checkout", "--quiet", pins.effectcraftCommit])
      if (co.code !== 0) throw new Error(`could not check out EffectCraft ${pins.effectcraftCommit}`)
      say("building EffectCraft (10 to 20 minutes the first time)")
      const b = await run("cargo", ["build", "--release", "-p", "effectcraft-cli"], { cwd: tools.effectcraftRepo })
      if (b.code !== 0) throw new Error("the EffectCraft build failed; read the cargo output above")
    },
  },
  {
    id: "templates",
    label: "listeningkit-templates (EffectCraft frameworks, motion templates, rea-video; about 300 MB)",
    optional: true,
    check: async () => (existsSync(join(templatesRoot, "video", "netflixTrailer", "build.py")) ? null : "templates/ not installed"),
    install: async () => {
      if (!existsSync(join(templatesRoot, ".git"))) {
        if (existsSync(templatesRoot)) throw new Error("templates/ exists but isn't a git clone; move it away first")
        say("cloning listeningkit-templates into templates/ (about 300 MB)")
        const r = await run("git", ["clone", "--filter=blob:none", "--no-checkout", pins.templatesRepo, `"${templatesRoot}"`])
        if (r.code !== 0) throw new Error("could not clone listeningkit-templates")
      }
      await run("git", ["-C", `"${templatesRoot}"`, "fetch", "--quiet", "origin", pins.templatesCommit], { quiet: true })
      const co = await run("git", ["-C", `"${templatesRoot}"`, "checkout", "--quiet", "--force", pins.templatesCommit])
      if (co.code !== 0) throw new Error(`could not check out listeningkit-templates ${pins.templatesCommit}`)
      const patched = pointTemplatesAtEffectcraft()
      say(`pointed ${patched} template scripts at ${effectcraftPath()}`)
      const rea = join(templatesRoot, "vendor", "rea-video")
      if (existsSync(tools.uv) && existsSync(tools.python) && existsSync(rea)) {
        await run(`"${tools.uv}"`, ["pip", "install", "--python", `"${tools.python}"`, "PyYAML"])
        await run(`"${tools.uv}"`, ["pip", "install", "--python", `"${tools.python}"`, "--no-deps", "-e", `"${rea}"`])
      } else say("skipped rea-video: run `log-craft setup python` first, then `log-craft setup templates` again")
      const wasm = join(templatesRoot, "plugins", "Shadow-Studio", "src", "target", "wasm32-unknown-unknown", "release", "shadow_studio.wasm")
      if (windows && process.env.APPDATA && existsSync(wasm)) {
        const plugins = join(process.env.APPDATA, "EffectCraft", "Plug-ins")
        mkdirSync(plugins, { recursive: true })
        cpSync(wasm, join(plugins, "shadow_studio.wasm"))
        say(`installed the Shadow Studio plug-in into ${plugins}`)
      }
    },
  },
  {
    id: "fx",
    label: "log-craft effects: VHS, Film, CRT, Transitions (19), Stylize (16 looks) and Camera (7 moves) for EffectCraft, plus the logcraft-fx command",
    optional: true,
    check: async () => (existsSync(fxBin) && fxPlugins.every((n) => existsSync(join(fxRoot, "dist", `logcraft_${n}.wasm`))) ? null : "the effects aren't built"),
    install: async () => {
      if (!(await fxPrebuilt())) await buildFx()
      const plugins = effectcraftPluginsDir()
      if (plugins) {
        mkdirSync(plugins, { recursive: true })
        for (const n of fxPlugins) cpSync(join(fxRoot, "dist", `logcraft_${n}.wasm`), join(plugins, `logcraft_${n}.wasm`))
        say(`installed ${fxPlugins.length} effect plug-ins into ${plugins} (EffectCraft loads them at start-up)`)
      }
    },
  },
  {
    id: "library",
    label: "log-craft's free starter library: grain, dust, leaks, burns, VHS, LUTs, chalk, sounds (about 200 MB)",
    optional: true,
    check: async () => (existsSync(join(repoRoot, "library", "textures", "grain-16mm.mp4")) ? null : "the library isn't built"),
    install: async () => {
      if (!existsSync(tools.python)) throw new Error("needs Python: run `log-craft setup python` first")
      say("building the library (textures, overlays, transitions, LUTs and chalk from code; sounds from Openverse, CC0 only)")
      const r = await run(`"${tools.python}"`, ["-X", "utf8", `"${join(repoRoot, "src", "library", "make.py")}"`, "--local"])
      if (r.code !== 0) throw new Error("the library build failed; read the output above")
    },
  },
  {
    id: "logCli",
    label: "log-cli (posting to X, TikTok, Instagram)",
    optional: true,
    check: async () => (existsSync(join(tools.logCli, "package.json")) ? null : "log-cli not installed (private repo: needs access)"),
    install: async () => {
      const r = await run("git", ["clone", pins.logCliRepo, `"${tools.logCli}"`])
      if (r.code !== 0) throw new Error("could not clone log-cli; it's private, so ask the owner for access")
      await run("bun", ["install", "--ignore-scripts"], { cwd: tools.logCli })
    },
  },
  {
    id: "aside",
    label: "Aside (scout reads X through your signed-in browser)",
    optional: true,
    check: async () => ((await ok("aside", ["--version"])) ? null : "Aside not installed"),
    manual: "install the Aside app, sign in to X in it, and make sure `aside` is on PATH",
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs key (voice, music, sound effects; paid)",
    optional: true,
    check: async () => (process.env.ELEVENLABS_API_KEY ? null : "ELEVENLABS_API_KEY not set"),
    manual: "put ELEVENLABS_API_KEY=... in .env (paid; log-craft asks before spending)",
  },
  {
    id: "pixabay",
    label: "Pixabay key (stock footage search; free)",
    optional: true,
    check: async () => (process.env.PIXABAY_KEY ? null : "PIXABAY_KEY not set (Internet Archive and Commons still work)"),
    manual: "get a free key at pixabay.com/api/docs and put PIXABAY_KEY=... in .env",
  },
  {
    id: "coverr",
    label: "Coverr key (stock footage search; free)",
    optional: true,
    check: async () => (process.env.COVERR_API_KEY ? null : "COVERR_API_KEY not set (NASA, Commons and the Internet Archive still work)"),
    manual: "get a free key at coverr.co/developers and put COVERR_API_KEY=... in .env",
  },
  {
    id: "openrouter",
    label: "OpenRouter key (AI images and video: FLUX.2, Seedream, Veo, Seedance, Wan; paid)",
    optional: true,
    check: async () => (process.env.OPENROUTER_API_KEY ? null : "OPENROUTER_API_KEY not set"),
    manual: "put OPENROUTER_API_KEY=... in .env (openrouter.ai/keys; paid per image or second; log-craft asks before spending)",
  },
  {
    id: "fal",
    label: "fal key (AI images, video, music and sound effects: FLUX schnell, Wan, Stable Audio; paid)",
    optional: true,
    check: async () => (process.env.FAL_KEY ? null : "FAL_KEY not set"),
    manual: "put FAL_KEY=... in .env (fal.ai/dashboard/keys; paid per use; log-craft asks before spending)",
  },
  {
    id: "pro",
    label: "log-craft Pro key (every paid provider without your own keys; billed from your credits)",
    optional: true,
    check: async () => {
      if (gatewayReady()) return gatewayReady()
      const credits = await gatewayBalance()
      return credits !== null && credits <= 0 ? "log-craft Pro: no credit left" : null
    },
    manual: "put LOGCRAFT_API_KEY=... and LOGCRAFT_API_URL=... in .env (optional: your own provider keys work without it)",
  },
]

export const features: { name: string; needs: string[] }[] = [
  { name: "film, make, render", needs: ["system", "node", "hyperframes", "ffmpeg"] },
  { name: "study, ingest, bank", needs: ["python", "ffmpeg"] },
  { name: "3D busts and portraits", needs: ["system", "python", "models", "blender", "hyperframes", "ffmpeg"] },
  { name: "red edits (EffectCraft)", needs: ["system", "effectcraft", "ffmpeg"] },
  { name: "template frameworks: netflixTrailer, streamerVertical, streamerIrl (EffectCraft)", needs: ["effectcraft", "templates", "python"] },
  { name: "log-craft effects: VHS, Film, CRT, Transitions (EffectCraft plug-ins and logcraft-fx)", needs: ["effectcraft", "fx"] },
  { name: "downloading references (yt-dlp)", needs: ["python"] },
  { name: "footage search: NASA, Wikimedia Commons, Internet Archive, Openverse (no key)", needs: ["ffmpeg"] },
  { name: "Pixabay in footage search", needs: ["pixabay"] },
  { name: "Coverr in footage search", needs: ["coverr"] },
  { name: "AI images and video through OpenRouter", needs: ["openrouter"] },
  { name: "AI images, video, music and sound effects through fal", needs: ["fal"] },
  { name: "paid providers with no keys of your own (log-craft Pro)", needs: ["pro"] },
  { name: "trailers and plan (free footage, music, voice)", needs: ["python", "ffmpeg", "voice"] },
  { name: "reverse and compare (remake a reference video's type)", needs: ["python", "ffmpeg"] },
  { name: "ElevenLabs voice, music, sound effects", needs: ["elevenlabs"] },
  { name: "scout", needs: ["aside"] },
  { name: "posting", needs: ["logCli"] },
]

export type DoctorReport = { parts: { id: string; label: string; ok: boolean; problem: string | null; optional: boolean; fix: string }[]; features: { name: string; ready: boolean; missing: string[] }[] }

export async function doctor(): Promise<DoctorReport> {
  useTools()
  const results = await Promise.all(parts.map(async (p) => ({ p, problem: await p.check().catch((e: Error) => e.message) })))
  const bad = new Set(results.filter((r) => r.problem).map((r) => r.p.id))
  return {
    parts: results.map(({ p, problem }) => ({ id: p.id, label: p.label, ok: !problem, problem, optional: !!p.optional, fix: problem ? (p.install ? `log-craft setup ${p.id}` : p.manual ?? "") : "" })),
    features: features.map((f) => ({ name: f.name, ready: f.needs.every((n) => !bad.has(n)), missing: f.needs.filter((n) => bad.has(n)) })),
  }
}

/** Hooks for the installer's screen (src/setup/ui.ts); plain output when none are given. */
export type SetupEvents = {
  plan?: (parts: { id: string; label: string; done: boolean }[]) => void
  start?: (id: string, label: string) => void
  finish?: (id: string, status: "installed" | "failed" | "skipped", detail?: string) => void
}

export async function setup(which: string[], events: SetupEvents = {}): Promise<{ installed: string[]; failed: string[]; skipped: string[] }> {
  useTools()
  mkdirSync(toolsDir, { recursive: true })
  if (!existsSync(join(repoRoot, ".env"))) writeFileSync(join(repoRoot, ".env"), "# Keys for paid or rate-limited services. Never commit this file.\nELEVENLABS_API_KEY=\nPIXABAY_KEY=\nCOVERR_API_KEY=\nOPENROUTER_API_KEY=\nFAL_KEY=\nLOGCRAFT_API_KEY=\nLOGCRAFT_API_URL=\n")
  // "recommended": everything a new user needs, plus log-craft's own effects and library. "all": every part that can
  // install itself (not the private log-cli). Otherwise the named parts, or the required ones when none are named.
  const recommended = ["fx", "library"]
  const chosen = which.includes("all")
    ? parts.filter((p) => p.install && p.id !== "logCli")
    : which.includes("recommended")
      ? parts.filter((p) => p.install && (!p.optional || recommended.includes(p.id)))
      : which.length
        ? parts.filter((p) => which.includes(p.id))
        : parts.filter((p) => p.install && !p.optional)
  const unknown = which.filter((w) => w !== "all" && w !== "recommended" && !parts.some((p) => p.id === w))
  if (unknown.length) throw new Error(`unknown part: ${unknown.join(", ")}; parts: ${parts.map((p) => p.id).join(", ")}`)
  const installed: string[] = []
  const failed: string[] = []
  const skipped: string[] = []
  // Missing system libraries make Node, Chrome, Blender and EffectCraft fail after gigabytes of downloads: stop first.
  const system = await parts[0]!.check()
  if (system) return { installed, failed: [`system: ${system}`], skipped }
  const ready = new Map(await Promise.all(chosen.map(async (p) => [p.id, !(await p.check().catch(() => "x"))] as const)))
  events.plan?.(chosen.map((p) => ({ id: p.id, label: p.label, done: !!ready.get(p.id) })))
  for (const p of chosen) {
    if (ready.get(p.id)) {
      skipped.push(`${p.id} (already there)`)
      events.finish?.(p.id, "skipped", "already there")
      continue
    }
    if (!p.install) {
      skipped.push(`${p.id}: ${p.manual}`)
      events.finish?.(p.id, "skipped", p.manual)
      continue
    }
    if (events.start) events.start(p.id, p.label)
    else say(`setting up ${p.label}`)
    try {
      await p.install()
      useTools()
      const left = await p.check()
      if (left) {
        failed.push(`${p.id}: installed, but still: ${left}`)
        events.finish?.(p.id, "failed", `installed, but still: ${left}`)
      } else {
        installed.push(p.id)
        events.finish?.(p.id, "installed")
      }
    } catch (e) {
      failed.push(`${p.id}: ${(e as Error).message}`)
      events.finish?.(p.id, "failed", (e as Error).message)
    }
  }
  return { installed, failed, skipped }
}
