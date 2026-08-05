#!/usr/bin/env node
'use strict';

// Starts the puppy at login (optional — the SessionStart hook already starts
// it whenever Claude Code opens). Linux: ~/.config/autostart/*.desktop.
// macOS: ~/Library/LaunchAgents/*.plist, loaded via launchctl.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const repo = path.resolve(__dirname, '..');

// Use the real Electron binary — login environments (launchd, GNOME session)
// don't have node on PATH, so the node_modules/.bin shim would fail.
const linuxBin = path.join(repo, 'node_modules', 'electron', 'dist', 'electron');
const macBin = path.join(repo, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');

if (process.platform === 'darwin') {
  if (!fs.existsSync(macBin)) fail();
  const dir = path.join(os.homedir(), 'Library', 'LaunchAgents');
  const file = path.join(dir, 'com.claude.puppy.plist');
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.claude.puppy</string>
  <key>ProgramArguments</key>
  <array>
    <string>${macBin}</string>
    <string>${repo}</string>
  </array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, plist);
  try {
    execFileSync('launchctl', ['load', '-w', file], { stdio: 'ignore' });
    console.log('LaunchAgent installed and loaded: ' + file);
  } catch {
    console.log('LaunchAgent written to ' + file + ' (load it with: launchctl load -w "' + file + '")');
  }
} else {
  if (!fs.existsSync(linuxBin)) fail();
  const dir = path.join(os.homedir(), '.config', 'autostart');
  const file = path.join(dir, 'claude-puppy.desktop');
  const entry = `[Desktop Entry]
Type=Application
Name=Claude Puppy
Comment=Claude Code desktop pet
Exec=${linuxBin} ${repo} --ozone-platform=x11
Path=${repo}
X-GNOME-Autostart-enabled=true
`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, entry);
  console.log('Autostart entry written to ' + file);
}

function fail() {
  console.error('Electron not found — run `npm install` in ' + repo + ' first.');
  process.exit(1);
}
