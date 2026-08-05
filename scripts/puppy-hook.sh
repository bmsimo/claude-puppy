#!/bin/sh
# claude-puppy SessionStart hook: starts the puppy if it isn't running, then
# forwards the hook payload. Always exits 0 — must never block Claude Code.
# The app's single-instance lock resolves races if two sessions spawn at once.

PORT="${CLAUDE_PUPPY_PORT:-42427}"
HEALTH="http://127.0.0.1:$PORT/health"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

payload=$(cat)

if ! curl -s -m 1 -o /dev/null "$HEALTH" 2>/dev/null; then
  if [ -x "$REPO/node_modules/.bin/electron" ]; then
    (
      cd "$REPO" || exit 0
      setsid -f ./node_modules/.bin/electron . --ozone-platform=x11 \
        >/dev/null 2>&1 </dev/null
    )
    # wait for the server so this session's own event isn't lost (max ~4s)
    i=0
    while [ "$i" -lt 20 ]; do
      curl -s -m 1 -o /dev/null "$HEALTH" 2>/dev/null && break
      sleep 0.2
      i=$((i + 1))
    done
  fi
fi

printf '%s' "$payload" | curl -s -m 2 -X POST -H 'Content-Type: application/json' \
  --data-binary @- "http://127.0.0.1:$PORT/hook" >/dev/null 2>&1

exit 0
