#!/bin/sh
# claude-puppy SessionStart hook: starts the puppy if it isn't running, then
# forwards the hook payload. Always exits 0 — must never block Claude Code.
# The app's single-instance lock resolves races if two sessions spawn at once.
# Works on Linux and macOS. Keep launch flags in sync with scripts/start.js.

PORT="${CLAUDE_PUPPY_PORT:-42427}"
HEALTH="http://127.0.0.1:$PORT/health"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

payload=$(cat)

# Real Electron binary (the .bin shim needs node on PATH; hooks may not have it)
if [ -x "$REPO/node_modules/electron/dist/electron" ]; then
  ELECTRON="$REPO/node_modules/electron/dist/electron"           # Linux
elif [ -x "$REPO/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ]; then
  ELECTRON="$REPO/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"  # macOS
else
  ELECTRON=""
fi

ARGS=""
[ "$(uname)" = "Linux" ] && ARGS="--ozone-platform=x11"

if [ -n "$ELECTRON" ] && [ ! -f "$REPO/.disabled" ] && ! curl -s -m 1 -o /dev/null "$HEALTH" 2>/dev/null; then
  if command -v setsid >/dev/null 2>&1; then
    (cd "$REPO" && setsid -f "$ELECTRON" "$REPO" $ARGS >/dev/null 2>&1 </dev/null)
  else
    # macOS has no setsid; nohup + background in a subshell detaches enough
    (cd "$REPO" && nohup "$ELECTRON" "$REPO" $ARGS >/dev/null 2>&1 </dev/null &)
  fi
  # wait for the server so this session's own event isn't lost (max ~4s)
  i=0
  while [ "$i" -lt 20 ]; do
    curl -s -m 1 -o /dev/null "$HEALTH" 2>/dev/null && break
    sleep 0.2
    i=$((i + 1))
  done
fi

printf '%s' "$payload" | curl -s -m 2 -X POST -H 'Content-Type: application/json' \
  --data-binary @- "http://127.0.0.1:$PORT/hook" >/dev/null 2>&1

exit 0
