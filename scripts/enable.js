#!/usr/bin/env node
'use strict';

// Clears the flag written by the "Disable Claude Puppy" context-menu item.
// There's no menu to click while disabled (the app refuses to run), so this
// is the way back.

const fs = require('node:fs');
const path = require('node:path');

const FLAG = path.join(__dirname, '..', '.disabled');

if (fs.existsSync(FLAG)) {
  fs.unlinkSync(FLAG);
  console.log('Claude Puppy re-enabled — it starts with the next Claude Code session (or run `npm start` now).');
} else {
  console.log('Claude Puppy is already enabled.');
}
