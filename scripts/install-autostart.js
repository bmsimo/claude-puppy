#!/usr/bin/env node
'use strict';

// Writes ~/.config/autostart/claude-puppy.desktop so the puppy starts at login.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const repo = path.resolve(__dirname, '..');
const electron = path.join(repo, 'node_modules', '.bin', 'electron');
if (!fs.existsSync(electron)) {
  console.error('Electron not found — run `npm install` in ' + repo + ' first.');
  process.exit(1);
}

const dir = path.join(os.homedir(), '.config', 'autostart');
const file = path.join(dir, 'claude-puppy.desktop');
const entry = `[Desktop Entry]
Type=Application
Name=Claude Puppy
Comment=Claude Code desktop pet
Exec=${electron} ${repo} --ozone-platform=x11
Path=${repo}
X-GNOME-Autostart-enabled=true
`;

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, entry);
console.log('Autostart entry written to ' + file);
