// Unified interface to the installed listeningkit-templates frameworks (netflixTrailer, streamerVertical, streamerIrl),
// EffectCraft textAnimations (.ectemplate) and production skills in .claude/skills/.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { repoRoot } from "../shared/paths"
import { run, say } from "../shared/run"
import { effectcraftPath, tools } from "../setup/tools"

export type VideoFramework = "netflixTrailer" | "streamerVertical" | "streamerIrl"

export type FrameworkInfo = {
  id: VideoFramework
  label: string
  aspect: string
  builder: string
  validator: string
  renderer: string
  ready: boolean
}

export type TemplateCatalog = {
  frameworks: FrameworkInfo[]
  motionTemplates: { name: string; file: string; hasEffectJson: boolean }[]
  skills: string[]
}

export type TemplateBuildResult = {
  kind: VideoFramework
  config: string
  project: string
  validated: boolean
  video?: string
}

export type TemplateValidateResult = {
  kind: "netflixTrailer" | "streamerVertical"
  project: string
  video?: string
  ok: boolean
  output: string
}

export const templatesDir = join(repoRoot, "templates")

const frameworkDefs: Record<VideoFramework, { label: string; aspect: string; builder: string; validator: string }> = {
  netflixTrailer: {
    label: "Netflix-trailer launch video (1:1, word-by-word bloom, cream flashes, exposure ramps)",
    aspect: "1:1 (1080x1080)",
    builder: join(templatesDir, "video", "netflixTrailer", "build.py"),
    validator: join(templatesDir, "video", "netflixTrailer", "validate.py"),
  },
  streamerVertical: {
    label: "Streamer gaming clip to 9:16 vertical (whip pans, split/face/game cuts, PiP, SFC Signsmith captions)",
    aspect: "9:16 (1080x1920)",
    builder: join(templatesDir, "video", "streamerVertical", "build.py"),
    validator: join(templatesDir, "video", "streamerVertical", "validate.py"),
  },
  streamerIrl: {
    label: "IRL multi-speaker clip to 9:16 vertical (MediaPipe lip-gap + CLIP speaker tracking, whip pans)",
    aspect: "9:16 (1080x1920)",
    builder: join(templatesDir, "video", "streamerVertical", "scripts", "irl_build.py"),
    validator: join(templatesDir, "video", "streamerVertical", "validate.py"),
  },
}

const chunkRenderer = join(templatesDir, "video", "streamerVertical", "scripts", "render_chunks.py")

export function isVideoFramework(value: string): value is VideoFramework {
  return value in frameworkDefs
}

export function listTemplates(): TemplateCatalog {
  const frameworks: FrameworkInfo[] = (Object.keys(frameworkDefs) as VideoFramework[]).map((id) => {
    const d = frameworkDefs[id]
    return {
      id,
      label: d.label,
      aspect: d.aspect,
      builder: d.builder,
      validator: d.validator,
      renderer: chunkRenderer,
      ready: existsSync(d.builder) && existsSync(d.validator),
    }
  })

  const effectsRoot = join(templatesDir, "textAnimations", "effects")
  const motionTemplates: TemplateCatalog["motionTemplates"] = []
  if (existsSync(effectsRoot)) {
    for (const name of readdirSync(effectsRoot).sort()) {
      const dir = join(effectsRoot, name)
      const ect = join(dir, `${name}.ectemplate`)
      const ej = join(dir, "effect.json")
      if (existsSync(ect) || existsSync(ej)) {
        motionTemplates.push({ name, file: existsSync(ect) ? ect : ej, hasEffectJson: existsSync(ej) })
      }
    }
  }

  const skillsRoot = join(repoRoot, ".claude", "skills")
  const skills = existsSync(skillsRoot)
    ? readdirSync(skillsRoot)
        .filter((d) => existsSync(join(skillsRoot, d, "SKILL.md")))
        .sort()
    : []

  return { frameworks, motionTemplates, skills }
}

function pythonBin(): string {
  return existsSync(tools.python) ? tools.python : "python"
}

/** Resolves the expected .ecproj output path from a netflixTrailer or streamerVertical config JSON. */
export function resolveProjectPath(kind: VideoFramework, configPath: string): string {
  const abs = resolve(configPath)
  if (!existsSync(abs)) throw new Error(`template config not found: ${abs}`)
  const cfg = JSON.parse(readFileSync(abs, "utf8")) as Record<string, unknown>
  if (typeof cfg.out === "string" && cfg.out.trim()) {
    return resolve(dirname(abs), cfg.out)
  }
  if (typeof cfg.project === "string" && cfg.project.trim()) {
    return resolve(dirname(abs), cfg.project)
  }
  const stem = basename(abs, ".json")
  if (kind === "netflixTrailer") return join(dirname(abs), `${stem}.ecproj`)
  return join(repoRoot, "work", "templates", `${stem}.ecproj`)
}

/** Runs a Python builder/validator with EFFECTCRAFT_CLI pinned to log-craft's bundled binary. */
async function runPy(script: string, args: string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  process.env.EFFECTCRAFT_CLI = effectcraftPath()
  const py = pythonBin()
  return run(`"${py}"`, ["-X", "utf8", `"${script}"`, ...args.map((a) => (a.startsWith("--") ? a : `"${a}"`))], { cwd })
}

export async function validateTemplate(kind: "netflixTrailer" | "streamerVertical", projectPath: string, videoPath?: string): Promise<TemplateValidateResult> {
  const def = frameworkDefs[kind]
  const proj = resolve(projectPath)
  if (!existsSync(proj)) throw new Error(`EffectCraft project not found: ${proj}`)
  if (!existsSync(def.validator)) throw new Error(`validator not installed: ${def.validator}`)
  const args = [proj, ...(videoPath ? ["--video", resolve(videoPath)] : [])]
  say(`validating ${kind}: ${basename(proj)}`)
  const res = await runPy(def.validator, args, dirname(def.validator))
  const output = (res.stdout + "\n" + res.stderr).trim()
  return { kind, project: proj, video: videoPath ? resolve(videoPath) : undefined, ok: res.code === 0, output }
}

export async function runTemplate(
  kind: VideoFramework,
  configPath: string,
  options: { render?: boolean; out?: string; skipValidate?: boolean } = {},
): Promise<TemplateBuildResult> {
  if (!isVideoFramework(kind)) throw new Error(`unknown template framework: ${kind} (use netflixTrailer, streamerVertical, or streamerIrl)`)
  const def = frameworkDefs[kind]
  if (!existsSync(def.builder)) throw new Error(`builder not installed at ${def.builder}`)
  const absConfig = resolve(configPath)
  if (!existsSync(absConfig)) throw new Error(`config not found: ${absConfig}`)

  say(`building ${kind} from ${absConfig}`)
  const built = await runPy(def.builder, [absConfig], dirname(def.builder))
  if (built.code !== 0) {
    throw new Error(`${kind} build failed (exit ${built.code}): ${(built.stderr || built.stdout).trim().slice(-600)}`)
  }

  const project = resolveProjectPath(kind, absConfig)
  const valKind = kind === "netflixTrailer" ? "netflixTrailer" : "streamerVertical"
  let validated = false

  if (!options.skipValidate && existsSync(project)) {
    const check = await validateTemplate(valKind, project)
    validated = check.ok
    if (!check.ok) throw new Error(`${kind} validation failed:\n${check.output.slice(-800)}`)
  }

  let video: string | undefined
  if (options.render) {
    if (!existsSync(project)) throw new Error(`cannot render: built project not found at ${project}`)
    const outFile = resolve(options.out ?? join(repoRoot, "out", `${basename(project, ".ecproj")}.mp4`))
    mkdirSync(dirname(outFile), { recursive: true })
    say(`rendering ${basename(project)} -> ${outFile}`)
    const rendered = await runPy(chunkRenderer, [project, outFile], dirname(chunkRenderer))
    if (rendered.code !== 0) {
      throw new Error(`chunk render failed (exit ${rendered.code}): ${(rendered.stderr || rendered.stdout).trim().slice(-600)}`)
    }
    video = outFile
    if (!options.skipValidate) {
      const check = await validateTemplate(valKind, project, outFile)
      validated = check.ok
      if (!check.ok) throw new Error(`${kind} video validation failed:\n${check.output.slice(-800)}`)
    }
  }

  return { kind, config: absConfig, project, validated, video }
}
