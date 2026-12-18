// Where a video goes decides its frame, length, safe zones, captions, loudness and export. Numbers are the platforms'
// published limits and common practice as of 2026-12; `hookBy` is how soon something must happen on screen.

export type Platform = {
  name: string
  width: number
  height: number
  maxSeconds: number
  idealSeconds: [number, number]
  hookBy: number
  /** Fractions of the frame the platform's own buttons and captions cover. Keep text and faces out of them. */
  safe: { top: number; bottom: number; left: number; right: number }
  captions: "burned" | "optional"
  loudness: number
  export: { crf: number; audioKbps: number; note: string }
}

export const platforms: Record<string, Platform> = {
  youtube: { name: "YouTube", width: 1920, height: 1080, maxSeconds: 43200, idealSeconds: [120, 900], hookBy: 15, safe: { top: 0, bottom: 0.1, left: 0, right: 0 }, captions: "optional", loudness: -14, export: { crf: 16, audioKbps: 320, note: "send the master or a 4K upscale, never a share copy" } },
  youtubeShorts: { name: "YouTube Shorts", width: 1080, height: 1920, maxSeconds: 180, idealSeconds: [20, 60], hookBy: 2, safe: { top: 0.1, bottom: 0.25, left: 0.05, right: 0.15 }, captions: "burned", loudness: -14, export: { crf: 17, audioKbps: 256, note: "" } },
  instagramReels: { name: "Instagram Reels", width: 1080, height: 1920, maxSeconds: 180, idealSeconds: [15, 45], hookBy: 1.5, safe: { top: 0.12, bottom: 0.3, left: 0.05, right: 0.15 }, captions: "burned", loudness: -14, export: { crf: 17, audioKbps: 256, note: "" } },
  instagramFeed: { name: "Instagram feed", width: 1080, height: 1350, maxSeconds: 3600, idealSeconds: [15, 60], hookBy: 2, safe: { top: 0.05, bottom: 0.1, left: 0.05, right: 0.05 }, captions: "burned", loudness: -14, export: { crf: 17, audioKbps: 256, note: "" } },
  tiktok: { name: "TikTok", width: 1080, height: 1920, maxSeconds: 600, idealSeconds: [15, 45], hookBy: 1.5, safe: { top: 0.1, bottom: 0.3, left: 0.05, right: 0.18 }, captions: "burned", loudness: -14, export: { crf: 17, audioKbps: 256, note: "" } },
  x: { name: "X", width: 1920, height: 1080, maxSeconds: 140, idealSeconds: [15, 60], hookBy: 2, safe: { top: 0, bottom: 0.08, left: 0, right: 0 }, captions: "burned", loudness: -14, export: { crf: 17, audioKbps: 256, note: "over 140 s needs Premium" } },
}

export function platform(name: string): Platform {
  const p = platforms[name]
  if (!p) throw new Error(`unknown platform "${name}"; known: ${Object.keys(platforms).join(", ")}`)
  return p
}
