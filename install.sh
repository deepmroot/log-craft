#!/usr/bin/env sh
# log-craft, in one line (macOS, Linux, WSL):
#   curl -fsSL https://raw.githubusercontent.com/deepmroot/log-craft/main/install.sh | sh
# Installs Bun if it's missing, clones log-craft into ./log-craft (or updates it), installs the recommended free tools
# into its tools/ folder (several GB, nothing system-wide, nothing paid), and connects its MCP server to the AI apps it
# finds (Claude Code, Codex, Cursor, Claude Desktop). Set LOGCRAFT_DIR to clone somewhere else.
set -e
B="\033[38;2;59;130;246m"; T="\033[38;2;95;192;192m"; D="\033[38;2;120;128;140m"; Z="\033[0m"
say() { printf "  ${B}●${Z} %s\n" "$1"; }
printf "\n  ${T}log-craft${Z} ${D}installer${Z}\n\n"
DIR="${LOGCRAFT_DIR:-$PWD/log-craft}"
REPO="https://github.com/deepmroot/log-craft.git"

command -v git >/dev/null 2>&1 || { echo "log-craft needs git first: https://git-scm.com"; exit 1; }
if ! command -v bun >/dev/null 2>&1; then
  say "Installing Bun (https://bun.sh)"
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi

if [ -d "$DIR/.git" ]; then
  say "Updating $DIR"
  # Early versions rewrote these files while installing, which would stop the update.
  git -C "$DIR" checkout -q -- library/catalog.json site/src/library.json site/public/library demo/film.json demo/credits.json 2>/dev/null || true
  git -C "$DIR" pull --ff-only
else
  say "Getting log-craft into $DIR"
  git clone "$REPO" "$DIR"
fi
cd "$DIR"
bun install --silent
bun bin/logCraft.ts install
