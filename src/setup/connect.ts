// `log-craft connect`: registers log-craft's MCP server with every AI app it finds on this machine (Claude Code,
// Codex, Cursor, Claude Desktop), so one command replaces editing each app's config by hand. Safe to run again: an app
// that already has log-craft is left alone.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { repoRoot } from "../shared/paths"

export type Connected = { app: string; status: "connected" | "already" | "missing" | "failed"; detail?: string }

const server = () => ({ command: process.execPath, args: [join(repoRoot, "bin", "logCraftMcp.ts")] })

function sh(cmd: string[]): { ok: boolean; out: string } {
  try {
    const r = Bun.spawnSync(cmd, { env: process.env, stdout: "pipe", stderr: "pipe" })
    return { ok: r.exitCode === 0, out: (r.stdout.toString() + r.stderr.toString()).trim() }
  } catch (e) {
    return { ok: false, out: String(e) }
  }
}

const has = (bin: string) => sh([process.platform === "win32" ? "where" : "which", bin]).ok

function mergeJson(file: string, key: string): Connected["status"] {
  const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8") || "{}") : {}
  data[key] ??= {}
  if (data[key]["log-craft"]) return "already"
  data[key]["log-craft"] = server()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(data, null, 2))
  return "connected"
}

export function connect(): Connected[] {
  const s = server()
  const out: Connected[] = []

  // Claude Code: user scope, so it works in every folder.
  if (has("claude")) {
    if (sh(["claude", "mcp", "get", "log-craft"]).ok) out.push({ app: "Claude Code", status: "already" })
    else {
      const r = sh(["claude", "mcp", "add", "--scope", "user", "log-craft", "--", s.command, ...s.args])
      out.push({ app: "Claude Code", status: r.ok ? "connected" : "failed", detail: r.ok ? undefined : r.out.split("\n").pop() })
    }
  } else out.push({ app: "Claude Code", status: "missing" })

  // Codex: its own command, else its config.toml.
  if (has("codex")) {
    const cfg = join(homedir(), ".codex", "config.toml")
    const text = existsSync(cfg) ? readFileSync(cfg, "utf8") : ""
    if (/\[mcp_servers\.("?)log-craft\1\]/.test(text)) out.push({ app: "Codex", status: "already" })
    else {
      const r = sh(["codex", "mcp", "add", "log-craft", "--", s.command, ...s.args])
      if (r.ok) out.push({ app: "Codex", status: "connected" })
      else {
        const q = (v: string) => JSON.stringify(v)
        writeFileSync(cfg, `${text.trimEnd()}\n\n[mcp_servers."log-craft"]\ncommand = ${q(s.command)}\nargs = [${s.args.map(q).join(", ")}]\n`)
        out.push({ app: "Codex", status: "connected", detail: "written to ~/.codex/config.toml" })
      }
    }
  } else out.push({ app: "Codex", status: "missing" })

  // Cursor: ~/.cursor/mcp.json.
  const cursorDir = join(homedir(), ".cursor")
  if (existsSync(cursorDir)) out.push({ app: "Cursor", status: mergeJson(join(cursorDir, "mcp.json"), "mcpServers") })
  else out.push({ app: "Cursor", status: "missing" })

  // Claude Desktop.
  const desktop =
    process.platform === "win32"
      ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json")
        : join(homedir(), ".config", "Claude", "claude_desktop_config.json")
  if (existsSync(dirname(desktop))) out.push({ app: "Claude Desktop", status: mergeJson(desktop, "mcpServers") })
  else out.push({ app: "Claude Desktop", status: "missing" })

  return out
}
