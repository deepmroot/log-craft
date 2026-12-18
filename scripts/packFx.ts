// Builds log-craft's effects (fx/) from source and packs them for this platform: the EffectCraft plug-ins, the
// logcraft-fx command and their licences. Records the archive's SHA-256 in src/setup/fxBuilds.json, with the hash of the
// source it came from, so setup can download it instead of needing Rust. Run by .github/workflows/fx.yml.
//   bun scripts/packFx.ts            -> dist/fx/fx-<source>-<platform>.(zip|tar.gz)
import { createHash } from "node:crypto"
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { buildFx, effectcraftPlatform, fxBin, fxSource } from "../src/setup/index"
import { toolsDir, windows } from "../src/setup/tools"
import { repoRoot } from "../src/shared/paths"
import { mustRun } from "../src/shared/run"

await buildFx()
// After the build, as cargo may have touched a lock file: that would make the archive match no committed source.
const source = fxSource()
const platform = effectcraftPlatform()
const out = join(repoRoot, "dist", "fx")
const stage = join(out, `fx-${source}-${platform}`)
rmSync(stage, { recursive: true, force: true })
for (const d of ["bin", "licences"]) mkdirSync(join(stage, d), { recursive: true })
cpSync(join(repoRoot, "fx", "dist"), join(stage, "dist"), { recursive: true })
copyFileSync(fxBin, join(stage, "bin", basename(fxBin)))
copyFileSync(join(repoRoot, "LICENSE"), join(stage, "licences", "LICENSE-log-craft"))
copyFileSync(join(repoRoot, "fx", "ATTRIBUTION.md"), join(stage, "licences", "ATTRIBUTION.md"))
for (const l of ["MIT", "ISC", "APACHE-2.0"]) copyFileSync(join(toolsDir, "fx", "ntsc-rs", `LICENSE-${l}`), join(stage, "licences", `LICENSE-ntsc-rs-${l}`))

const archive = join(out, `fx-${source}-${platform}.${windows ? "zip" : "tar.gz"}`)
rmSync(archive, { force: true })
const tar = windows ? "C:\\Windows\\System32\\tar.exe" : "tar"
await mustRun(tar, windows ? ["-a", "-c", "-f", `"${archive}"`, "-C", `"${stage}"`, "."] : ["-czf", `"${archive}"`, "-C", `"${stage}"`, "."], { quiet: true })
rmSync(stage, { recursive: true, force: true })

const sha = createHash("sha256").update(readFileSync(archive)).digest("hex")
const index = join(repoRoot, "src", "setup", "fxBuilds.json")
const old = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : {}
const platforms = old.source === source ? old.platforms : {}
writeFileSync(index, JSON.stringify({ source, platforms: { ...platforms, [platform]: { file: basename(archive), sha256: sha } } }, null, 2) + "\n")
console.log(`${archive}\n${(readFileSync(archive).length / 1048576).toFixed(1)} MB, sha256 ${sha}`)
