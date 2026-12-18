import { spawn } from "node:child_process"

export type RunResult = { code: number; stdout: string; stderr: string }

/** Where progress goes. By default lines print to stderr; the installer's screen takes them over to draw its own. */
export const sink: { line?: (s: string) => void; progress?: (done: number, total: number, what: string) => void } = {}

function emit(d: string) {
  if (!sink.line) return process.stderr.write(d)
  for (const l of String(d).split(/\r?\n|\r/)) if (l.trim()) sink.line(l)
}

export function run(cmd: string, args: string[], opts: { cwd?: string; quiet?: boolean } = {}): Promise<RunResult> {
  // Callers quote paths for the Windows shell; elsewhere there is no shell, so those quotes would be literal.
  const shell = process.platform === "win32"
  const bare = (s: string) => (!shell && s.length > 1 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s)
  return new Promise((resolve) => {
    const child = spawn(bare(cmd), args.map(bare), { cwd: opts.cwd, shell })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (d) => {
      stdout += d
      if (!opts.quiet) emit(d)
    })
    child.stderr.on("data", (d) => {
      stderr += d
      if (!opts.quiet) emit(d)
    })
    // A missing program is an error event, not an exit code (Windows hides this behind its shell): report it as 127.
    child.on("error", (e) => resolve({ code: 127, stdout, stderr: stderr + String(e.message) }))
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }))
  })
}

export async function mustRun(cmd: string, args: string[], opts: { cwd?: string; quiet?: boolean } = {}): Promise<RunResult> {
  const result = await run(cmd, args, opts)
  if (result.code !== 0) throw new Error(`${cmd} ${args.join(" ")} exited ${result.code}: ${result.stderr.slice(-800)}`)
  return result
}

export function say(line: string): void {
  if (sink.line) sink.line(line)
  else process.stderr.write(`log-craft: ${line}\n`)
}
