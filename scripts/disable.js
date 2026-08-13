#!/usr/bin/env node
'use strict';

// Turns the puppy off from the CLI: writes the flag that stops it auto-
// starting (checked by main.js and puppy-hook.sh), then pings a currently
// running instance over its local hook server so it quits right away instead
// of lingering until the next Claude Code session tries to talk to it.

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const PORT = Number(process.env.CLAUDE_PUPPY_PORT || 42427);
const FLAG = path.join(__dirname, '..', '.disabled');

fs.writeFileSync(FLAG, '');

const body = JSON.stringify({ action: 'disable' });
const req = http.request(
  {
    host: '127.0.0.1',
    port: PORT,
    path: '/control',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    timeout: 1500,
  },
  (res) => {
    res.resume();
    if (res.statusCode === 204) {
      console.log('Claude Puppy disabled and stopped.');
    } else {
      console.log(
        'Claude Puppy disabled (flag set), but the running instance did not acknowledge — quit it manually if it is still visible.'
      );
    }
  }
);
req.on('timeout', () => req.destroy());
req.on('error', () => console.log('Claude Puppy disabled (it was not running).'));
req.end(body);
