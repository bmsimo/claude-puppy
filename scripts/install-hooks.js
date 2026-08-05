#!/usr/bin/env node
'use strict';

// Registers claude-puppy hooks in ~/.claude/settings.json (user-level = all
// projects). Idempotent and self-upgrading: any previous puppy entries are
// removed before the current ones are added. A backup of the previous
// settings is written next to the file first.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const PORT = Number(process.env.CLAUDE_PUPPY_PORT || 42427);
const LAUNCHER = path.join(__dirname, 'puppy-hook.sh');
const SCRIPTS_DIR = __dirname;

// Fire-and-forget: short timeout, always exit 0 — a stopped puppy must never
// slow Claude Code down, and a non-zero exit on Stop would block Claude.
const CURL_CMD = `curl -s -m 2 -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:${PORT}/hook >/dev/null 2>&1 || true`;

const EVENTS = ['Stop', 'Notification', 'UserPromptSubmit', 'PreToolUse', 'SessionStart', 'SessionEnd'];

function isPuppyEntry(entry) {
  const s = JSON.stringify(entry);
  return s.includes(`:${PORT}/hook`) || s.includes(SCRIPTS_DIR);
}

let settings = {};
if (fs.existsSync(SETTINGS)) {
  const raw = fs.readFileSync(SETTINGS, 'utf8');
  settings = JSON.parse(raw); // parse before backup: never clobber on invalid JSON
  fs.writeFileSync(SETTINGS + '.bak', raw);
  console.log(`Backup written to ${SETTINGS}.bak`);
}

settings.hooks = settings.hooks || {};
for (const event of EVENTS) {
  const kept = (settings.hooks[event] || []).filter((e) => !isPuppyEntry(e));
  // SessionStart runs the launcher: it cold-starts the puppy when needed
  // (longer timeout covers Electron startup), then forwards the payload.
  const hook =
    event === 'SessionStart'
      ? { type: 'command', command: LAUNCHER, timeout: 10 }
      : { type: 'command', command: CURL_CMD, timeout: 5 };
  kept.push({ matcher: '', hooks: [hook] });
  settings.hooks[event] = kept;
}

fs.chmodSync(LAUNCHER, 0o755);
fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
console.log(`Puppy hooks installed for: ${EVENTS.join(', ')}`);
console.log('Opening any Claude Code session now auto-starts the puppy (port ' + PORT + ').');
