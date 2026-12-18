/** The log site's drifting cloud band (Twemoji cloud, CC BY 4.0). Two identical halves slide one half-width, so it loops. */
const ROWS = [
  { cls: 'drift-back opacity-60', top: 0, sizes: [56, 80, 48, 96, 64] },
  { cls: 'drift-mid opacity-80', top: 14, sizes: [96, 128, 80, 150, 110] },
  { cls: 'drift-front', top: 34, sizes: [150, 210, 130, 180, 165] },
]

/** `at` is where the band starts, as a percentage of the section's height: keep it below the text. */
export default function Clouds({ at = 0 }: { at?: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {ROWS.map((row, r) => (
        <div key={r} style={{ top: `${at + row.top * (100 - at) / 100}%` }} className={`absolute left-0 flex w-max ${row.cls}`}>
          {Array.from({ length: 16 }, (_, i) => {
            const h = row.sizes[i % row.sizes.length]
            return <img key={i} src="/clouds/twemoji-cloud.svg" alt="" style={{ height: h, marginLeft: i % 2 ? -h / 5 : h / 2, marginTop: (i * 37) % 30 }} />
          })}
        </div>
      ))}
    </div>
  )
}
