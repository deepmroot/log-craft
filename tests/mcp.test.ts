import { afterAll, beforeAll, expect, test } from "bun:test"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { repoRoot } from "../src/shared/paths"

let client: Client

beforeAll(async () => {
  client = new Client({ name: "test", version: "0" })
  await client.connect(new StdioClientTransport({ command: process.execPath,args: [join(repoRoot, "bin", "logCraftMcp.ts")], cwd: repoRoot }))
})

afterAll(async () => {
  await client.close()
})

const body = (r: Awaited<ReturnType<Client["callTool"]>>) => JSON.parse((r.content as { text: string }[])[0]!.text)

test("lists the tools", async () => {
  const names = (await client.listTools()).tools.map((t) => t.name)
  for (const n of ["styles", "platforms", "channels", "channel", "verdict", "field", "study", "remix", "film", "make", "render", "footage", "ingest", "bankList", "bankSearch", "rough", "scout", "scoutReport", "job", "jobs", "look", "reverse", "compare", "rate", "providers", "generate"]) expect(names).toContain(n)
})

test("reads channels and platforms", async () => {
  const channels = body(await client.callTool({ name: "channels", arguments: {} }))
  expect(channels.map((c: { name: string }) => c.name)).toContain("example")
  expect(body(await client.callTool({ name: "platforms", arguments: {} })).tiktok.height).toBe(1920)
})

test("errors come back as tool errors, not crashes", async () => {
  const r = await client.callTool({ name: "channel", arguments: { name: "nope" } })
  expect(r.isError).toBe(true)
  expect((await client.callTool({ name: "look", arguments: { path: "C:/Windows/win.ini" } })).isError).toBe(true)
  expect((await client.callTool({ name: "job", arguments: { id: "missing" } })).isError).toBe(true)
})

test("a job runs to the end and reports its result", async () => {
  const { job } = body(await client.callTool({ name: "render", arguments: { project: "work/projects/doesNotExist", quality: "draft" } }))
  expect(job).toStartWith("render-")
  let status = "running"
  for (let i = 0; i < 120 && status === "running"; i++) {
    await Bun.sleep(500)
    status = body(await client.callTool({ name: "job", arguments: { id: job } })).status
  }
  expect(status).toBe("failed")
}, 90000)

test("serves the viral-story and viral-post skills as prompts, and checks a film's story", async () => {
  const prompts = (await client.listPrompts()).prompts.map((p) => p.name)
  expect(prompts).toEqual(expect.arrayContaining(["viralStory", "viralPost"]))
  const story = await client.getPrompt({ name: "viralStory", arguments: { script: "a test idea" } })
  const said = (story.messages[0]!.content as { text: string }).text
  expect(said).toContain("Gate 1. Stop")
  expect(said).toEndWith("a test idea")
  expect(body(await client.callTool({ name: "story", arguments: { film: "demo/film.json" } })).verdicts).toHaveLength(5)
})
