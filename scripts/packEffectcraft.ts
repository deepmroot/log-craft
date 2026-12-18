// Packs the EffectCraft CLI that setup built (tools/effectcraft, pinned commit) into a release archive for this
// platform, with its licences, and records the archive's SHA-256 in src/setup/effectcraftBuilds.json so setup can
// download and verify it instead of building from source. Run on each platform (or by .github/workflows/effectcraft.yml).
//   bun scripts/packEffectcraft.ts            -> dist/effectcraft/effectcraft-<commit>-<platform>.(zip|tar.gz)
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { repoRoot } from "../src/shared/paths"
import { mustRun } from "../src/shared/run"
import { effectcraftPlatform, pins } from "../src/setup/index"
import { tools } from "../src/setup/tools"

const platform = effectcraftPlatform()
const short = pins.effectcraftCommit.slice(0, 7)
const head = (await mustRun("git", ["-C", `"${tools.effectcraftRepo}"`, "rev-parse", "HEAD"], { quiet: true })).stdout.trim()
if (head !== pins.effectcraftCommit) throw new Error(`tools/effectcraft is at ${head}, not the pinned ${pins.effectcraftCommit}`)
if (!existsSync(tools.effectcraftCli)) throw new Error("build it first: bun bin/logCraft.ts setup effectcraft")

const out = join(repoRoot, "dist", "effectcraft")
const stage = join(out, `effectcraft-${short}-${platform}`)
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
const exe = tools.effectcraftCli.split(/[\\/]/).pop()!
copyFileSync(tools.effectcraftCli, join(stage, exe))
for (const f of ["LICENSE-MIT", "LICENSE-APACHE", "NOTICE", "ATTRIBUTION.md"]) if (existsSync(join(tools.effectcraftRepo, f))) copyFileSync(join(tools.effectcraftRepo, f), join(stage, f))
writeFileSync(join(stage, "README.txt"), `EffectCraft CLI, built from ${pins.effectcraftRepo} at ${pins.effectcraftCommit} (branch matt/live-reload) for log-craft.\nMIT or Apache-2.0, see the licence files. Source: ${pins.effectcraftRepo.replace(/\.git$/, "")}/tree/${pins.effectcraftCommit}\n`)

const windows = process.platform === "win32"
const archive = join(out, `effectcraft-${short}-${platform}.${windows ? "zip" : "tar.gz"}`)
rmSync(archive, { force: true })
const tar = windows ? "C:\\Windows\\System32\\tar.exe" : "tar"
await mustRun(tar, windows ? ["-a", "-c", "-f", `"${archive}"`, "-C", `"${stage}"`, "."] : ["-czf", `"${archive}"`, "-C", `"${stage}"`, "."], { quiet: true })
rmSync(stage, { recursive: true, force: true })

const sha = createHash("sha256").update(readFileSync(archive)).digest("hex")
const index = join(repoRoot, "src", "setup", "effectcraftBuilds.json")
const builds = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : {}
builds.commit = pins.effectcraftCommit
builds.platforms ??= {}
builds.platforms[platform] = { file: archive.split(/[\\/]/).pop(), sha256: sha }
writeFileSync(index, JSON.stringify(builds, null, 2) + "\n")
console.log(`${archive}\n${(readFileSync(archive).length / 1048576).toFixed(1)} MB, sha256 ${sha}`)
