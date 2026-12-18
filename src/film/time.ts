import type { Timeline } from "../score/plan"
import type { When } from "./types"

export function clock(t: Timeline): (w: When) => number {
  const point = (p: string): number => {
    if (p === "F") return t.finalAt
    if (p === "T") return t.seconds
    const line = /^L(\d+)$/.exec(p)
    const placed = line && t.place[Number(line[1])]
    if (!placed) throw new Error(`unknown time "${p}"`)
    return placed.start
  }
  return (w) => {
    if (typeof w === "number") return w
    const part = /^(\w+)>(\w+)@([\d.]+)$/.exec(w)
    if (part) return point(part[1]!) + (point(part[2]!) - point(part[1]!)) * Number(part[3])
    const m = /^([LFT]\d*)([+-][\d.]+)?$/.exec(w)
    if (!m) throw new Error(`can't read the time "${w}"`)
    return point(m[1]!) + Number(m[2] ?? 0)
  }
}
