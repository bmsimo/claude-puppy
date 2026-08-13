'use strict';

const { app, BrowserWindow, ipcMain, Menu, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { startServer } = require('./server');
const { lastAssistantText } = require('./transcript');

const PORT = Number(process.env.CLAUDE_PUPPY_PORT || 42427);
const WIN_W = 250;
const BASE_MASCOT_H = 240;
const SMALL_SCALE = 0.75; // "Smaller puppy" context-menu toggle
const BUBBLE_H = 165;
const BUBBLE_MS = 15000;
const BUBBLE_GAP_MS = 400;
const STATUS_MS = 4000;
const CELEBRATE_MS = 2500;
const WAVE_MS = 1500;
const SLEEP_AFTER_MS = 5 * 60 * 1000;
const SESSION_STALE_MS = 10 * 60 * 1000;
const MARGIN = { right: 24, bottom: 8 };
// "Disable Claude Puppy" (context menu) writes this; puppy-hook.sh checks the
// same path before auto-starting, and we refuse to run here too (covers
// `npm start` / the LaunchAgent/autostart entry launching it directly).
const DISABLE_FLAG = path.join(__dirname, '.disabled');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

if (fs.existsSync(DISABLE_FLAG)) {
  console.log('Claude Puppy is disabled (.disabled present) — run `npm run enable` to bring it back.');
  app.quit();
}

function disablePuppy() {
  try {
    fs.writeFileSync(DISABLE_FLAG, '');
  } catch (e) {
    console.error('could not write disable flag:', e.message);
  }
  app.quit();
}

// Linux: native Wayland gives Electron no alwaysOnTop / setPosition /
// skipTaskbar; XWayland (mutter honors _NET_WM_STATE_ABOVE) is the only
// reliable path. --ozone-platform=x11 must be on the real command line
// (scripts/start.js and scripts/puppy-hook.sh add it) — appendSwitch() here
// is too late: since Electron ~36 the browser process picks its ozone
// platform before the main script runs, and on a Wayland session it defaults
// to Wayland, leaving the window invisible.

// macOS: a desktop pet has no business in the Dock.
if (process.platform === 'darwin' && app.dock) app.dock.hide();

let win = null;
let anchor = null; // bottom-left corner: { x, bottom } — window grows upward from here
let smallMode = false;

function puppyScale() {
  return smallMode ? SMALL_SCALE : 1;
}

function mascotHeight() {
  return Math.round(BASE_MASCOT_H * puppyScale());
}

// ---------------------------------------------------------------- state

const sessions = new Map(); // session_id -> { working, lastActivity }
let lastEventAt = Date.now();
let overlay = null; // { mood: 'celebrate' | 'wave' | 'attention' }
let overlayTimer = null;
let currentBubble = null; // { kind, project, text, sticky?, ttl? }
const bubbleQueue = [];
let bubbleTimer = null;

function baseMood() {
  for (const s of sessions.values()) if (s.working) return 'working';
  if (Date.now() - lastEventAt > SLEEP_AFTER_MS) return 'sleeping';
  return 'idle';
}

function currentMood() {
  return overlay ? overlay.mood : baseMood();
}

function pushState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('state', {
    mood: currentMood(),
    scale: puppyScale(),
    bubble: currentBubble
      ? { kind: currentBubble.kind, project: currentBubble.project, text: currentBubble.text }
      : null,
    queued: bubbleQueue.length,
  });
}

function setOverlay(mood, ms) {
  clearTimeout(overlayTimer);
  overlayTimer = null;
  overlay = mood ? { mood } : null;
  if (mood && ms) {
    overlayTimer = setTimeout(() => {
      overlay = null;
      pushState();
    }, ms);
  }
  pushState();
}

function touch(sid, working) {
  const s = sessions.get(sid) || {};
  s.working = working;
  s.lastActivity = Date.now();
  sessions.set(sid, s);
}

// ---------------------------------------------------------------- bubbles

function showBubble(b) {
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  currentBubble = b;
  if (!b.sticky) bubbleTimer = setTimeout(dismissBubble, b.ttl || BUBBLE_MS);
  syncWindowBounds();
  pushState();
}

function dismissBubble() {
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  currentBubble = null;
  if (bubbleQueue.length) {
    bubbleTimer = setTimeout(() => showBubble(bubbleQueue.shift()), BUBBLE_GAP_MS);
  }
  syncWindowBounds();
  pushState();
}

function enqueueBubble(b, { jump = false } = {}) {
  if (!currentBubble) return showBubble(b);
  if (jump) {
    // attention bubbles preempt; park the current one back at the head of the queue
    if (!currentBubble.sticky && currentBubble.kind !== 'status') bubbleQueue.unshift(currentBubble);
    return showBubble(b);
  }
  bubbleQueue.push(b);
  pushState();
}

function clearAttention() {
  if (overlay && overlay.mood === 'attention') setOverlay(null);
  if (currentBubble && currentBubble.kind === 'attention') dismissBubble();
}

// ---------------------------------------------------------------- snippet

function projName(cwd) {
  return cwd ? path.basename(cwd) : 'Claude Code';
}

function snippet(text, max = 140) {
  if (!text) return 'Done!';
  const t = String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*?|__/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return 'Done!';
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// ---------------------------------------------------------------- hook events

function onHook(evt) {
  lastEventAt = Date.now();
  const sid = evt.session_id || 'unknown';
  switch (evt.hook_event_name) {
    case 'UserPromptSubmit':
    case 'PreToolUse':
      touch(sid, true);
      clearAttention();
      pushState();
      break;
    case 'Stop':
      onStop(sid, evt);
      break;
    case 'Notification': {
      const s = sessions.get(sid);
      touch(sid, s ? s.working : false);
      setOverlay('attention');
      enqueueBubble(
        {
          kind: 'attention',
          project: projName(evt.cwd),
          text: snippet(evt.message) === 'Done!' ? 'Claude needs your input!' : snippet(evt.message),
          sticky: true,
        },
        { jump: true }
      );
      break;
    }
    case 'SessionStart':
      sessions.set(sid, { working: false, lastActivity: Date.now() });
      if (evt.source === 'startup' || evt.source === 'resume') setOverlay('wave', WAVE_MS);
      pushState();
      break;
    case 'SessionEnd':
      sessions.delete(sid);
      setOverlay('wave', WAVE_MS);
      pushState();
      break;
  }
}

async function onStop(sid, evt) {
  touch(sid, false);
  clearAttention();
  setOverlay('celebrate', CELEBRATE_MS);
  let text =
    typeof evt.last_assistant_message === 'string' && evt.last_assistant_message.trim()
      ? evt.last_assistant_message
      : null;
  if (!text) text = await lastAssistantText(evt.transcript_path).catch(() => null);
  enqueueBubble({ kind: 'done', project: projName(evt.cwd), text: snippet(text) });
}

// ---------------------------------------------------------------- position

function statePath() {
  return path.join(app.getPath('userData'), 'state.json');
}

function defaultAnchor() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - WIN_W - MARGIN.right, bottom: wa.y + wa.height - MARGIN.bottom };
}

function loadState() {
  let anchorState = defaultAnchor();
  let small = false;
  try {
    const saved = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    if (Number.isFinite(saved.x) && Number.isFinite(saved.bottom)) {
      const px = saved.x + WIN_W / 2;
      const py = saved.bottom - 10;
      const visible = screen.getAllDisplays().some((d) => {
        const wa = d.workArea;
        return px >= wa.x && px <= wa.x + wa.width && py >= wa.y && py <= wa.y + wa.height;
      });
      if (visible) anchorState = { x: saved.x, bottom: saved.bottom };
    }
    if (typeof saved.small === 'boolean') small = saved.small;
  } catch {}
  return { anchor: anchorState, small };
}

function saveState() {
  try {
    const tmp = statePath() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ ...anchor, small: smallMode }));
    fs.renameSync(tmp, statePath());
  } catch (e) {
    console.error('could not save position:', e.message);
  }
}

function syncWindowBounds() {
  if (!win || win.isDestroyed()) return;
  const h = mascotHeight() + (currentBubble ? BUBBLE_H : 0);
  const wa = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.bottom }).workArea;
  const y = Math.max(wa.y, anchor.bottom - h);
  win.setBounds({ x: anchor.x, y, width: WIN_W, height: h });
}

// ---------------------------------------------------------------- IPC

let dragFrom = null;

ipcMain.on('drag-start', () => {
  if (!win) return;
  dragFrom = { cursor: screen.getCursorScreenPoint(), win: win.getBounds() };
});

ipcMain.on('drag-move', () => {
  if (!dragFrom || !win) return;
  const c = screen.getCursorScreenPoint();
  win.setPosition(dragFrom.win.x + (c.x - dragFrom.cursor.x), dragFrom.win.y + (c.y - dragFrom.cursor.y));
});

ipcMain.on('drag-end', () => {
  if (!dragFrom || !win) return;
  dragFrom = null;
  const b = win.getBounds();
  const wa = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 }).workArea;
  const x = Math.min(Math.max(b.x, wa.x - Math.floor(WIN_W / 2)), wa.x + wa.width - Math.ceil(WIN_W / 2));
  const bottom = Math.min(Math.max(b.y + b.height, wa.y + mascotHeight()), wa.y + wa.height);
  anchor = { x, bottom };
  syncWindowBounds();
  saveState();
});

ipcMain.on('mascot-click', () => {
  if (overlay && overlay.mood === 'attention') setOverlay(null);
  if (currentBubble) return dismissBubble();
  const working = [...sessions.values()].filter((s) => s.working).length;
  const total = sessions.size;
  const text = working
    ? `${working} session${working > 1 ? 's' : ''} working…`
    : total
      ? `${total} session${total > 1 ? 's' : ''} connected. All quiet!`
      : 'No Claude Code sessions yet. Woof!';
  showBubble({ kind: 'status', project: 'Clawd', text, ttl: STATUS_MS });
});

ipcMain.on('context-menu', () => {
  if (!win) return;
  Menu.buildFromTemplate([
    {
      label: 'Test bubble',
      click: () =>
        enqueueBubble({
          kind: 'done',
          project: 'claude-puppy',
          text: 'Woof! Everything works. This is what a finished task looks like.',
        }),
    },
    {
      label: 'Smaller puppy',
      type: 'checkbox',
      checked: smallMode,
      click: (item) => {
        smallMode = item.checked;
        syncWindowBounds();
        pushState();
        saveState();
      },
    },
    {
      label: 'Reset position',
      click: () => {
        anchor = defaultAnchor();
        syncWindowBounds();
        saveState();
      },
    },
    { type: 'separator' },
    { label: 'Disable Claude Puppy', click: disablePuppy },
    { label: 'Quit Claude Puppy', role: 'quit' },
  ]).popup({ window: win });
});

// ---------------------------------------------------------------- window

function createWindow() {
  const state = loadState();
  anchor = state.anchor;
  smallMode = state.small;
  win = new BrowserWindow({
    width: WIN_W,
    height: mascotHeight(),
    x: anchor.x,
    y: anchor.bottom - mascotHeight(),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    // resizable MUST stay true: transparent+non-resizable windows collapse
    // to a 20x20 stub on Linux/X11 (frameless = no resize handles anyway)
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false, // never steals keyboard focus
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.on('did-finish-load', () => {
    applyDebugEnv();
    pushState();
  });
  // 'ready-to-show' often never fires for transparent windows on Linux
  setTimeout(() => {
    if (win && !win.isDestroyed() && !win.isVisible()) {
      win.showInactive();
      console.log('shown via fallback (ready-to-show never fired)');
    }
  }, 1200);
}

// Dev helpers: PUPPY_STATE=<mood> pins a mood, PUPPY_BUBBLE=1 shows a test
// bubble, PUPPY_SHOT=<file.png> dumps a renderer screenshot ~2.5s after load.
function applyDebugEnv() {
  const mood = process.env.PUPPY_STATE;
  if (mood && ['idle', 'working', 'celebrate', 'attention', 'sleeping', 'wave'].includes(mood)) {
    overlay = { mood };
  }
  if (process.env.PUPPY_BUBBLE) {
    showBubble({
      kind: 'done',
      project: 'claude-puppy',
      text: 'Refactored the auth module, added tests for the token flow — everything passes.',
      sticky: true,
    });
  }
  if (process.env.PUPPY_SHOT) {
    setTimeout(async () => {
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.PUPPY_SHOT, img.toPNG());
        console.log('screenshot written:', process.env.PUPPY_SHOT);
      } catch (e) {
        console.error('screenshot failed:', e.message);
      }
    }, 2500);
  }
}

// ---------------------------------------------------------------- lifecycle

app.whenReady().then(() => {
  // Classic Linux workaround: transparent windows created right at 'ready'
  // intermittently come up with a black background.
  setTimeout(createWindow, 300);

  const hooks = startServer(PORT);
  hooks.on('hook', (evt) => {
    try {
      console.log('hook:', evt.hook_event_name, evt.session_id || '', evt.cwd || '');
      onHook(evt);
    } catch (e) {
      console.error('hook handling error:', e);
    }
  });
  hooks.on('control', (evt) => {
    if (evt.action === 'disable') disablePuppy();
  });
  hooks.on('error', (err) => {
    console.error('server error:', err.message);
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use — is another claude-puppy running?`);
      app.quit();
    }
  });

  // sweeper: stale sessions (missed Stop after crash/suspend) + sleep transitions
  setInterval(() => {
    const now = Date.now();
    for (const [sid, s] of sessions) {
      if (now - s.lastActivity > SESSION_STALE_MS) sessions.delete(sid);
    }
    pushState();
  }, 30 * 1000);
});

app.on('second-instance', () => setOverlay('wave', WAVE_MS));
app.on('window-all-closed', () => app.quit());
