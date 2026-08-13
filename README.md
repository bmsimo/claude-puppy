# Claude Puppy 🐶

A desktop pet for [Claude Code](https://claude.com/claude-code) — a little pixel-art Clawd
that sits always-on-top in the corner of your screen (XP-assistant style) and reacts to
your Claude Code sessions:

| Claude Code…                  | Puppy…                                                  |
| ----------------------------- | ------------------------------------------------------- |
| finishes a task (`Stop`)      | jumps with sparkles + speech bubble with a summary      |
| needs your input/permission   | hops with a red `!` and a yellow attention bubble       |
| is working                    | jiggles with focused eyes                               |
| session starts/ends           | rocks a little wave                                     |
| nothing for 5 minutes         | falls asleep (z z z)                                    |

Multiple sessions are tracked at once; if several finish together the bubbles queue up
with a `+N` badge. Click the puppy to dismiss a bubble (or get a status peek), drag it
anywhere, right-click for a menu (test bubble / smaller puppy / reset position / disable /
quit).

"Quit" just closes the current instance — it comes back with the next Claude Code
session. To stop that, use **"Disable Claude Puppy"** in the menu instead: it quits and
stops the auto-start hook (and `npm start`) from bringing it back. Undo it with:

```bash
npm run enable
```

Same thing from anywhere in the terminal, no menu needed:

```bash
npm run disable   # stops it now (if running) and keeps it off
npm run enable    # lets it start again
```

`disable` also works if the puppy is already stopped — it just sets the flag for next
time. If you've added the `puppy-disable`/`puppy-enable` shell aliases, use those instead
of `npm run` from any directory.

## Setup

```bash
npm install
npm run install-hooks     # register hooks in ~/.claude/settings.json (backs it up first)
```

That's it — **opening any Claude Code session auto-starts the puppy** (the SessionStart
hook launches it if it isn't already running; a single instance is shared by all
sessions). You can also start it manually with `npm start`. If you quit the puppy from
its right-click menu, it stays gone until the next session opens.

The hooks are fire-and-forget with a 2s curl timeout — if the puppy isn't running,
Claude Code is completely unaffected.

Optional (redundant with the auto-start hook), start at login:

```bash
npm run install-autostart # writes ~/.config/autostart/claude-puppy.desktop
```

## Configuration

- `CLAUDE_PUPPY_PORT` — HTTP port (default `42427`). Set it both when starting the app
  and when running `install-hooks`.

## Platforms

- **Linux** — developed and tested on GNOME/Wayland (runs via XWayland; see notes below).
- **macOS** — supported: same setup commands. The puppy stays out of the Dock and floats
  above full-screen apps. `install-autostart` installs a LaunchAgent
  (`~/Library/LaunchAgents/com.claude.puppy.plist`) instead of a `.desktop` file.
  Platform-specific launch flags live in `scripts/start.js` and `scripts/puppy-hook.sh`.

## Uninstall

Delete the six `claude-puppy` entries (the ones whose command contains `42427/hook` or
`claude-puppy/scripts`) from `~/.claude/settings.json` — or restore the
`settings.json.bak` backup — and remove the autostart entry if you installed it
(`~/.config/autostart/claude-puppy.desktop` on Linux;
`launchctl unload ~/Library/LaunchAgents/com.claude.puppy.plist` and delete the plist
on macOS).

## Linux/Wayland notes (hard-won)

- `--ozone-platform=x11` must be on the **real command line** (`npm start` does this).
  Since Electron ~36 the browser process picks its ozone platform before the main
  script runs and defaults to native Wayland, where always-on-top/positioning don't
  exist — the window ends up invisible. `app.commandLine.appendSwitch` is too late.
- `focusable: false` makes the window override-redirect on X11: it never steals focus,
  stays above normal windows, appears on all workspaces — and intentionally does not
  show up in taskbars or `_NET_CLIENT_LIST`.
- `ready-to-show` never fires for transparent windows on Linux; `main.js` has a
  fallback that shows the window after 1.2s.
