#!/bin/sh
set -eu
cd "$(dirname "$0")"
prepare() {
  target=".baselines/$1"
  if [ ! -d "$target" ]; then
    git clone --no-checkout "https://github.com/rmlowe/$1.git" "$target"
    git -C "$target" checkout --detach "$2"
  fi
  if [ "$(git -C "$target" rev-parse HEAD)" != "$2" ] || [ -n "$(git -C "$target" status --porcelain)" ]; then
    echo "Check $target. Expected a clean checkout at $2." >&2
    exit 1
  fi
  (cd "$target" && npm ci --ignore-scripts --no-audit --no-fund)
}
prepare tfl-mcp 9d6716620359e8febd8000a99c1f5101314a0888
prepare lastfm-mcp a3eb6383d2449617362da1f988fb05f4c2c55daa
