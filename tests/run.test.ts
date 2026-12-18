import { expect, test } from "bun:test"
import { existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { direct, run } from "../src/shared/run"

const show = "console.log(JSON.stringify(process.argv.slice(1)))"

test("text in an argument never runs as a command", async () => {
  const proof = join(tmpdir(), "logCraftInjected.txt")
  rmSync(proof, { force: true })
  const nasty = [`am_michael&echo x>${proof}&rem`, `a"&echo x>${proof}&"`, `$(touch ${proof})`, `;touch ${proof}`, `|echo x>${proof}`, "%PATH%"]
  const r = await run(process.execPath, ["-e", show, ...nasty], { quiet: true })
  expect(r.code).toBe(0)
  expect(JSON.parse(r.stdout).slice(-nasty.length)).toEqual(nasty)
  expect(existsSync(proof)).toBe(false)
})

test("quotes a caller puts around a path come off, and spaces survive", async () => {
  const r = await run(`"${process.execPath}"`, ["-e", show, '"C:/a folder/b.mp4"'], { quiet: true })
  expect(JSON.parse(r.stdout).at(-1)).toBe("C:/a folder/b.mp4")
})

test("npx runs without a shell", async () => {
  expect(direct("npx", ["--version"])[0]).not.toMatch(/\.(cmd|bat)$/i)
  expect((await run("npx", ["--version"], { quiet: true })).code).toBe(0)
})

test("a missing program is 127, not a crash", async () => {
  expect((await run("noSuchProgramHere", [], { quiet: true })).code).toBe(127)
})
