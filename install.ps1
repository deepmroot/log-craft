# log-craft, in one line (Windows PowerShell):
#   irm https://raw.githubusercontent.com/deepmroot/log-craft/main/install.ps1 | iex
# Installs Bun if it's missing, clones log-craft into .\log-craft (or updates it), installs the recommended free tools
# into its tools\ folder (several GB, nothing system-wide, nothing paid), and connects its MCP server to the AI apps it
# finds (Claude Code, Codex, Cursor, Claude Desktop). Set $env:LOGCRAFT_DIR to clone somewhere else.
$ErrorActionPreference = 'Stop'
$e = [char]27
function Say($m) { Write-Host "  $e[38;2;59;130;246m●$e[0m $m" }
Write-Host "`n  $e[38;2;95;192;192mlog-craft$e[0m $e[38;2;120;128;140minstaller$e[0m`n"
$dir = if ($env:LOGCRAFT_DIR) { $env:LOGCRAFT_DIR } else { Join-Path (Get-Location) 'log-craft' }
$repo = 'https://github.com/deepmroot/log-craft.git'

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Write-Host 'log-craft needs git first: https://git-scm.com'; exit 1 }
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  Say 'Installing Bun (https://bun.sh)'
  powershell -c "irm bun.sh/install.ps1 | iex"
  $env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"
}

if (Test-Path (Join-Path $dir '.git')) {
  Say "Updating $dir"
  # Early versions rewrote these files while installing, which would stop the update.
  git -C $dir checkout -q -- library/catalog.json site/src/library.json site/public/library demo/film.json demo/credits.json
  git -C $dir pull --ff-only
} else {
  Say "Getting log-craft into $dir"
  git clone $repo $dir
}
Set-Location $dir
bun install --silent
bun bin/logCraft.ts install
