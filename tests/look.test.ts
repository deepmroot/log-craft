import { expect, test } from "bun:test"
import { defaultLook, resolveLook } from "../src/look"

test("no patches gives The Question's look", () => {
  expect(resolveLook()).toEqual(defaultLook)
})

test("patches lay over in order and keep what they don't name", () => {
  const look = resolveLook({ ink: "#fff", sizes: { small: { size: 50, top: -30 } } }, { ink: "#eee", typing: { perChar: 0.03 } })
  expect(look.ink).toBe("#eee")
  expect(look.sizes.small).toEqual({ size: 50, top: -30 })
  expect(look.sizes.big).toEqual(defaultLook.sizes.big)
  expect(look.typing.perChar).toBe(0.03)
  expect(look.typing.max).toBe(defaultLook.typing.max)
  expect(defaultLook.ink).toBe("#e9e4da")
})

test("arrays are replaced, not merged", () => {
  expect(resolveLook({ camera: { archive: [1.2, 1.3] } }).camera).toEqual({ archive: [1.2, 1.3], photo: [1, 1.1] })
})
