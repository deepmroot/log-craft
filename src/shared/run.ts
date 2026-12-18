import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

export type RunResult = { code: number; stdout: string; stderr: string }

/** Where progress goes. By default lines print to stderr; the installer's screen takes them over to draw its own. */
export const sink: { line?: (s: string) => void; progress?: (done: number, total: number, what: string) => void } = {}

function emit(d: string) {
  if (!sink.line) return process.stderr.write(d)
  for (const l of String(d).split(/\r?\n|\r/)) if (l.trim()) sink.line(l)
}

/** Callers may wrap a path in quotes; nothing here goes through a shell, so those quotes come off. */
const bare = (s: string) => (s.length > 1 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s)

/**
 * The program and arguments to start, never through a shell: arguments can hold text from a plan, a web search or an
 * agent, and a shell would run commands hidden in it. Windows can only start .cmd files (npx) through one, so npx runs
 * as the Node script it is, and any other .cmd is refused.
 */
export function direct(cmd: string, args: string[]): [string, string[]] {
  const program = bare(cmd)
  const rest = args.map(bare)
  if (process.platform !== "win32") return [program, rest]
  // Bun.which looks at the PATH from startup; log-craft's own tools are added to it after that.
  const PATH = Object.entries(process.env).find(([k]) => k.toLowerCase() === "path")?.[1] ?? ""
  const which = (name: string) => Bun.which(name, { PATH })
  const found = existsSync(program) ? program : (which(program) ?? program)
  if (program === "npx") {
    const node = which("node")
    const cli = [found, node ?? ""].map((f) => join(dirname(f), "node_modules", "npm", "bin", "npx-cli.js")).find((f) => existsSync(f))
    if (node && cli) return [node, [cli, ...rest]]
  }
  if (/\.(cmd|bat)$/i.test(found)) throw new Error(`${program} is a script Windows only runs through a shell, which log-craft doesn't use: install its .exe (${found})`)
  return [found, rest]
}

export function run(cmd: string, args: string[], opts: { cwd?: string; quiet?: boolean } = {}): Promise<RunResult> {
  const [program, rest] = direct(cmd, args)
  return new Promise((resolve) => {
    const child = spawn(program, rest, { cwd: opts.cwd, shell: false })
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
    // A missing program is an error event, not an exit code: report it as 127.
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
