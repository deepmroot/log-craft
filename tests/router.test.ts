import { expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { plan, route, type Price, type Provider } from "../src/router"
import { providers } from "../src/router/catalog"

const fake = (id: string, price: Price, quality: number, o: { fails?: boolean; ready?: string; speed?: number } = {}): Provider => ({
  id, capability: "image", how: "make", label: id, price, quality, speed: o.speed ?? 3, license: "test", ready: () => o.ready ?? null,
  run: async (req, base) => {
    if (o.fails) throw new Error("down")
    return { file: `${base}.png`, provider: id, title: req.prompt, license: "test", credit: id, ai: true, cost: price === "free" ? 0 : (price.usd ?? 0) }
  },
})
const pool = [fake("fal/cheap", { usd: 0.01, per: "image" }, 3, { speed: 5 }), fake("openrouter/best", { usd: 0.06, per: "image" }, 5), fake("local/free", "free", 1), fake("x/unknown", { usd: null, per: "image" }, 4), fake("x/off", "free", 5, { ready: "no key" })]

test("auto tries free first, then paid by quality; providers that aren't ready are left out with a reason", () => {
  const { tries, out } = plan("image", { prompt: "p" }, {}, pool)
  expect(tries.map((p) => p.id)).toEqual(["local/free", "openrouter/best", "x/unknown", "fal/cheap"])
  expect(out).toContain("x/off: no key")
  expect(plan("image", { prompt: "p" }, { sort: "fast" }, pool).tries[0]!.id).toBe("fal/cheap")
  expect(plan("image", { prompt: "p" }, { order: ["fal/"] }, pool).tries[0]!.id).toBe("fal/cheap")
  expect(plan("image", { prompt: "p" }, { only: ["openrouter"] }, pool).tries.map((p) => p.id)).toEqual(["openrouter/best"])
})

test("maxCost drops what costs more or publishes no price; sort free keeps only free", () => {
  expect(plan("image", { prompt: "p" }, { maxCost: 0.02 }, pool).tries.map((p) => p.id)).toEqual(["local/free", "fal/cheap"])
  expect(plan("image", { prompt: "p" }, { sort: "free" }, pool).tries.map((p) => p.id)).toEqual(["local/free"])
})

test("paid providers need spend; a failure falls back to the next; every call is logged", async () => {
  const paid = pool.filter((p) => p.price !== "free")
  await expect(route("image", { prompt: "p" }, "x", {}, paid)).rejects.toThrow(/--spend/)
  const dir = mkdtempSync(join(tmpdir(), "router-"))
  const usage = join(dir, "usage.jsonl")
  const made = await route("image", { prompt: "p" }, join(dir, "a"), { spend: true, usage }, [fake("a/down", { usd: 0.01, per: "image" }, 9, { fails: true }), ...paid])
  expect(made.provider).toBe("openrouter/best")
  expect(existsSync(usage) && JSON.parse(readFileSync(usage, "utf8").trim()).provider).toBe("openrouter/best")
})

test("the catalog covers every capability, with a free provider for all but AI images and video", () => {
  for (const c of ["footage", "photo", "music", "sfx", "voice"] as const) expect(providers(c).some((p) => p.price === "free")).toBe(true)
  for (const c of ["image", "video"] as const) expect(providers(c).length).toBeGreaterThanOrEqual(2)
  const ids = providers().map((p) => p.id)
  expect(new Set(ids).size).toBe(ids.length)
})

test("Pro wraps only paid, keyed providers, and your own key wins", async () => {
  const { withGateway } = await import("../src/router/gateway")
  const free = fake("local/free", "free", 1)
  expect(withGateway(free)).toBe(free)
  const keyed: Provider = { ...fake("fal/keyed", { usd: 0.01, per: "image" }, 3), key: { name: "LC_TEST_KEY", get: "x" }, ready: () => (process.env.LC_TEST_KEY ? null : "LC_TEST_KEY not set") }
  const saved = { k: process.env.LOGCRAFT_API_KEY, u: process.env.LOGCRAFT_API_URL }
  delete process.env.LOGCRAFT_API_KEY
  expect(withGateway(keyed).ready()).toContain("LOGCRAFT_API_KEY")
  process.env.LOGCRAFT_API_KEY = "lc_test"
  process.env.LOGCRAFT_API_URL = "http://localhost:1"
  expect(withGateway(keyed).ready()).toBeNull()
  process.env.LC_TEST_KEY = "mine"
  expect((await withGateway(keyed).run({ prompt: "p" }, "x")).provider).toBe("fal/keyed")
  delete process.env.LC_TEST_KEY
  if (saved.k) process.env.LOGCRAFT_API_KEY = saved.k; else delete process.env.LOGCRAFT_API_KEY
  if (saved.u) process.env.LOGCRAFT_API_URL = saved.u; else delete process.env.LOGCRAFT_API_URL
})
