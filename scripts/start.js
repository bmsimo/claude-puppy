#!/usr/bin/env node
'use strict';

// Cross-platform launcher (`npm start` runs this). Single source of truth for
// per-platform Electron flags: Linux must run on XWayland (see README), macOS
// needs nothing special.

const { spawn } = require('node:child_process');
const path = require('node:path');

const electron = require('electron'); // under plain node this resolves to the binary path
const repo = path.resolve(__dirname, '..');

const args = [repo];
if (process.platform === 'linux') args.push('--ozone-platform=x11');

const child = spawn(electron, args, { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code === null ? 0 : code));
