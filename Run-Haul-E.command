#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js is required. Install Node.js 22.12 or newer, then reopen this file.'
  read -r -p 'Press Return to close.'
  exit 1
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; then
  echo 'Please update Node.js to version 22.12 or newer.'
  read -r -p 'Press Return to close.'
  exit 1
fi
if curl -fsS http://localhost:3000/api/health >/dev/null 2>&1; then
  echo 'An app is already running on port 3000. Stop its Terminal with Control+C, then reopen this launcher.'
  read -r -p 'Press Return to close.'
  exit 1
fi
umask 077
if [ ! -f .env ]; then
  for haul_e_previous in "$HOME/Downloads/HaulE-Local/.env" "$HOME/Downloads/HaulE/.env"; do
    if [ -f "$haul_e_previous" ]; then
      cp "$haul_e_previous" .env
      echo 'Reused your previous local API settings.'
      break
    fi
  done
  unset haul_e_previous
fi
if [ ! -f .env ]; then
  read -r -s -p 'Gemini API key (hidden; Return to run without AI): ' haul_e_key
  echo
  if [ -n "$haul_e_key" ]; then
    printf 'GEMINI_API_KEY=%s\n' "$haul_e_key" > .env
  fi
  unset haul_e_key
fi
if [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund || { read -r -p 'Installation failed. Press Return to close.'; exit 1; }
fi
(
  for attempt in {1..40}; do
    if curl -fsS http://localhost:3000/api/health >/dev/null 2>&1; then
      open http://localhost:3000
      exit
    fi
    sleep 1
  done
) &
npm run dev
read -r -p 'Server stopped. Press Return to close.'
