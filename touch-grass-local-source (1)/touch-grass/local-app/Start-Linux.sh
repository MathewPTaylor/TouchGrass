#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1; then
  printf '%s\n' 'Install Node.js 22 or later from https://nodejs.org, then reopen this file.'
  read -r -p 'Press Enter to close.'
  exit 1
fi
if [[ ! -f node_modules/electron/path.txt ]]; then
  npm ci --no-audit --no-fund
fi
exec npm start
