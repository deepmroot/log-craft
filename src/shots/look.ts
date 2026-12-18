export type Look = {
  ground: string
  ink: string
  marker: string
  serif: string
  sans: string
  tiltX: number
  tiltZ: number
  push: number
}

export const investigationLook: Look = {
  ground: "#ecebe6",
  ink: "#141414",
  marker: "#ffe14d",
  serif: "EB Garamond",
  sans: "Inter",
  tiltX: 20,
  tiltZ: -6,
  push: 1.7,
}

export function scene(id: string, w: number, h: number, style: string, body: string, script: string): string {
  return `<template>
  <style>
    #root { position: absolute; inset: 0; overflow: hidden; }
${style}
  </style>
  <div id="root" data-composition-id="${id}" data-width="${w}" data-height="${h}">
${body}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${script}
    window.__timelines["${id}"] = tl;
  </script>
</template>
`
}

export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function whipIn(target: string, from: "up" | "down" | "left" | "right", at = 0): string {
  const axis = from === "left" || from === "right" ? "x" : "y"
  const sign = from === "down" || from === "right" ? 1 : -1
  return `    tl.fromTo("${target}", { ${axis}: ${sign * 900}, opacity: 0.2 }, { ${axis}: 0, opacity: 1, duration: 0.22, ease: "power4.out" }, ${at});`
}

export function whipOut(target: string, to: "up" | "down" | "left" | "right", end: number): string {
  const axis = to === "left" || to === "right" ? "x" : "y"
  const sign = to === "down" || to === "right" ? 1 : -1
  return `    tl.to("${target}", { ${axis}: ${sign * 1100}, opacity: 0.3, duration: 0.16, ease: "power3.in" }, ${(end - 0.18).toFixed(3)});`
}
