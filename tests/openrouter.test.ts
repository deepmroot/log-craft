import { expect, test } from "bun:test"
import { fromImage, fromVideo, toProvider, videoPrice } from "../src/router/providers/openrouter"

test("reads per-second video prices from OpenRouter's pricing_skus", () => {
  expect(videoPrice({ duration_seconds_with_audio: "0.40", duration_seconds_without_audio: "0.20" }, "1080p")!.usd).toBe(0.2)
  expect(videoPrice({ duration_seconds_480p: "0.05", duration_seconds_1080p: "0.2" }, "1080p")!.usd).toBe(0.2)
  expect(videoPrice({ cents_per_video_output_second_1080p: "14" }, "1080p")!.usd).toBe(0.14)
  const runway = videoPrice({ cents_per_second_output: "28", minimum_cents_per_generation: "56" }, "1080p")!
  expect(runway.usd).toBe(0.28)
  expect(runway.note).toContain("at least $0.56")
  expect(videoPrice({ video_tokens: "0.000007" }, "1080p")!.note).toContain("estimated")
  expect(videoPrice({}, "1080p")).toBeNull()
})

test("skips models that need audio or video in, and picks 1080p when offered", () => {
  expect(fromVideo({ id: "heygen/a", name: "A", required_input_modalities: ["audio"] })).toBeNull()
  const m = fromVideo({ id: "x/v", name: "X: V", supported_resolutions: ["480p", "1080p", "4K"], supported_durations: [-1, 4, 8], pricing_skus: { duration_seconds_1080p: "0.3" }, generate_audio: true })!
  expect(m.resolution).toBe("1080p")
  expect(m.durations).toEqual([4, 8])
  expect(m.name).toBe("V")
  expect(toProvider(m).price).toEqual({ usd: 0.3, per: "second", note: "1080p" })
})

test("image prices: per image, or per megapixel at about 2 a frame", () => {
  expect(fromImage({ id: "a/b", name: "B" }, { endpoints: [{ pricing: [{ billable: "output_image", unit: "image", cost_usd: 0.04 }] }] })!.usd).toBe(0.04)
  expect(fromImage({ id: "a/c", name: "C" }, { endpoints: [{ pricing: [{ billable: "output_image", unit: "megapixel", cost_usd: 0.03 }] }] })!.usd).toBe(0.06)
  expect(fromImage({ id: "a/d", name: "D" }, null)!.usd).toBeNull()
})
