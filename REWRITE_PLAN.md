# Bone 2.0 rewrite plan

Written 2026-12-17 after reading the whole 1.0 codebase (Electron 6, ~6k
lines under `app/`). Section 2 holds the author's decisions; treat those as
fixed. Everything else is a suggested design: follow it by default, but say so
and propose an alternative if something turns out wrong. Anything marked
**verify** is an assumption that has not been tested.

## 1. What Bone is

Bone is a single frameless window that tiles several live web pages, with
presets, spaces (workspaces) and an auto-hiding panel. Its real use is a tiled
display on a small always-on machine, not a general browser.

Goals of 2.0, in order:

1. Run on current Electron with current Chromium.
2. Be safe to leave running on untrusted pages (sandboxed, no Node near content).
3. Be reliable unattended: survive crashes, network drops and reboots.
4. Keep the 1.0 feel: fast, minimal chrome, mouse-wheel and middle-click
   shortcuts on the panel, theme colour.

Non-goals: tabs, extensions, sync, a bookmarks manager, a password manager.

## 2. Decisions made by the author

1. **No backward compatibility.** Nobody uses 1.0 any more. No data import, no
   need to keep the old storage or preset format, and any 1.0 feature may be
   redesigned or dropped if it does not fit.
2. **UI libraries: use the two files in `app/js/libs/`.**
   - `msg.js` (Msg v14.9.0, full library) for all popups and modals. Do not use
     the `msg-modal` npm package.
   - `dom.js` (DOM v4.0.0) for DOM access (`DOM.el`, `DOM.els`, `DOM.ev`,
     `DOM.create`, `DOM.delegate`, `DOM.show`/`hide`, ...). Use it instead of
     raw `querySelector`/`addEventListener` calls and instead of jQuery-like
     helpers.
   - Both are plain scripts that define a global (`Msg`, `DOM`). Move them to
     the new UI folder and load them with `<script>` tags.
3. **Plain JavaScript.** No TypeScript, no bundler, no build step.
4. **All the display features in section 5.3 are wanted**, as far as possible.
5. **Multi-platform:** Linux, Windows and macOS. The author's machine is NixOS
   with KDE on Wayland, so that is the primary test target.
6. **Links that open a new window load in the same tile.**
7. **This is version 2.0.0.**

## 3. Rules for the agent doing the work

- Read `AGENTS.md` first and follow it. It is written with Python examples but
  the rules apply here too: no leading underscores on names, its blank-line
  rules, a short comment on each new function, warn before anything drastic or
  any heavy new dependency, update the README when behaviour changes, keep
  `flake.nix` in sync with dependencies, and end each task with the vibe check
  and suggested follow-ups it asks for.
- **Code style: match `dom.js` and `msg.js`**, which show the author's current
  style: 2-space indent, no semicolons, backtick strings, braces on the same
  line, `snake_case`, functions as arrow functions on a namespace object
  (`App.do_thing = () => {}`), `else` on a new line after `}`. The 1.0 code
  under `app/js/main/` uses an older style; do not copy it.
- Do not commit or push unless asked.
- The old `app/` folder is reference only. Do not edit it. Delete it at the
  end (after moving the two libs out).
- Ask before adding any npm runtime dependency. The target is zero.

### Environment facts (checked 2026-12-17)

- NixOS, Nix 2.35 with flakes. There is no global `node`, `npm` or `electron`.
- `nixpkgs#electron` is 45.4.1. Use the Electron from nixpkgs for development,
  through a `flake.nix` dev shell that also provides `nodejs`. An Electron
  binary downloaded by npm will not run on NixOS, so set
  `ELECTRON_SKIP_BINARY_DOWNLOAD=1` in the shell and start the app with the
  nixpkgs `electron` binary.
- Session is Wayland, desktop is KDE.
- The existing `node_modules/` is from 2019 and should be removed.

## 4. Architecture

### 4.1 What was wrong with 1.0 (for context)

- One privileged renderer (`nodeIntegration: true`, `contextIsolation: false`)
  held all state and logic. Pages were `<webview>` tags in nested CSS grids.
- Every navigation destroyed and recreated the webview (`url.js` `change_url`
  → `webviews.js` `remake_webview`), with a home-made 20-item history. Form
  posts and in-page state were lost on each link click.
- No permission handling; failed https silently retried as http; insecure
  content allowed; shortcuts registered with `globalShortcut`.
- Storage was one `localStorage` JSON blob rewritten on every change.
- Zoom was not saved. Background spaces were never suspended.

### 4.2 Process model: main owns everything

- **Main process** holds all state (settings, presets, spaces, layout trees,
  history), creates and positions views, and handles navigation, downloads,
  shortcuts, permissions and persistence.
- **UI view:** one `WebContentsView` loading local HTML. It draws the panel and
  all popups. `sandbox: true`, `contextIsolation: true`, no Node. It talks to
  main through a small preload API exposed with `contextBridge`:
  `bone.send(command, args)`, `bone.invoke(command, args)` and
  `bone.on(event, callback)`. It renders state that main pushes to it and
  keeps no state of its own beyond what is on screen.
- **Tile views:** one `WebContentsView` per tile. Sandboxed, no preload, no
  Node. Shared persistent session by default (`persist:bone`).
- Window: `BaseWindow` with `WebContentsView` children, frameless.

Module notes: main can use ES modules. A sandboxed preload script must be
CommonJS. UI scripts are classic `<script>` files using the namespace-object
style so they can use the `Msg` and `DOM` globals directly.

### 4.3 Layout as a pure function

Keep the idea of a recursive layout tree from 1.0
(`{mode: 'horizontal' | 'vertical', items: [...]}` with leaf nodes), since the
layout creator and the 16 built-in layouts are based on it. The exact format
may change. Put sizes inside the tree nodes instead of 1.0's separate
`size` / `container_sizes` maps.

One function in main does all geometry:

```
compute_rects(layout_tree, bounds, gap) -> {tiles: [{id, x, y, width, height}], handles: [...]}
```

Call it on window resize, panel show/hide, layout change and handle drag, then
`setBounds()` each tile view. Send the handle rectangles to the UI view so it
can draw and hit-test them. The function is pure, so it gets unit tests.
The gap between tiles is where the UI view shows through.

### 4.4 Overlays (the main cost of WebContentsView)

Native views paint strictly above or below each other. HTML in the UI view
cannot float over a tile the way it floated over a `<webview>`. This affects
Msg popups, URL suggestions, and the "ghost" dimming effect.

Suggested mechanism, **verify in the Phase 0 spike**:

- The UI view covers the whole window and normally sits *below* the tile
  views. Only the panel strip and the gaps are visible.
- When an overlay opens, the UI tells main (`overlay_open`), and main re-adds
  the UI view so it is on top. The UI view has a transparent background, so
  tiles stay visible around the popup. When the last overlay closes
  (`overlay_closed`), main lowers it again and returns focus to the tile.
- Msg has the hooks for this: use `after_show` to send `overlay_open` and
  `after_last_closed` to send `overlay_closed`. Wrap `Msg.factory` once so
  every popup gets these. Msg's own overlay acts as the scrim.
- Ghost effect (1.0 dimmed unfocused tiles while the URL bar was focused or
  the mouse was on the panel): while raised, the UI draws a translucent
  rectangle over every tile except the focused one.

Ways to keep overlays few:

- Context menu: native `Menu.popup()` built in main from the tile's
  `context-menu` event params. No overlay.
- Find bar: inside the panel strip, replacing the URL input while active.
- Download and info popups: Msg popups in the bottom-right need the UI raised,
  which would block clicks on tiles. Prefer showing download progress in the
  panel, or raise only for the few seconds the popup is shown. Decide in
  Phase 5.

Fallback if transparent views do not work on some platform: hide the tile
views while an overlay is open and show `capturePage()` snapshots as images in
the UI view underneath the popup.

Note: Msg injects a `<style>` element at runtime, so the UI's CSP needs
`style-src 'self' 'unsafe-inline'`. Scripts stay `'self'` only.

### 4.5 Navigation

- Let Chromium navigate normally. Never recreate a view to navigate.
- Back, forward and the per-tile history popup use
  `webContents.navigationHistory`.
- Global history (URL suggestions, recent list) is fed from `did-navigate` and
  `did-navigate-in-page`, with title and favicon updates as in 1.0.
- `setWindowOpenHandler`: always deny the new window and load the URL in the
  same tile (decision 6).
- URL bar input rules from 1.0 (`url.js` `check_url`): has a scheme → use it;
  `localhost` or an IP → http; one word containing a dot → https; anything
  else → search page + query (use `encodeURIComponent`).
- When a tile is removed, call `view.webContents.close()`. Removed views are
  not destroyed automatically.

### 4.6 Input

- One command table in main: `{id, default_keys, run}`. Panel buttons, key
  shortcuts and the remote control (5.3) all go through it.
- Key shortcuts: listen to `before-input-event` on the UI view and on every
  tile view, match against the table, `preventDefault()` on a match. Do not
  use `globalShortcut`. Use Cmd on macOS where 1.0 used Ctrl.
- 1.0 defaults to keep: Ctrl+F find, Ctrl+T / Ctrl+N new space, Ctrl+= / - / 0
  zoom, Ctrl+Enter recent, Ctrl+Tab / Ctrl+Shift+Tab cycle tiles,
  Ctrl+Left / Right cycle spaces, F5 reload, Ctrl+F5 hard reload, F6 focus
  URL, F12 devtools. Note Ctrl+Left/Right conflicts with word-jumping in text
  fields; consider Ctrl+PageUp/PageDown or Alt-based keys instead.
- Shortcuts are user-configurable in `settings.json`.
- Focus: track the focused tile from each `webContents` `focus` event; focus a
  tile with `view.webContents.focus()`.
- Resize handles live in the gaps (UI view). **Verify** that a drag that
  starts on a handle keeps delivering mouse events when the cursor passes over
  tile views; if not, raise the UI view for the duration of the drag. 1.0
  applied the new size only on mouse-up and reset on double-click; keep that.
- Window dragging: the window is frameless, so mark the empty part of the
  panel as `-webkit-app-region: drag`. Drag regions swallow mouse events, so
  every panel control that uses click, middle-click or wheel must be
  `no-drag`. **Verify** on Wayland/KDE.

### 4.7 Storage

- JSON files in `app.getPath('userData')`: `settings.json`, `presets.json`,
  `history.json`, `session.json` (open spaces, for restore after a crash).
- Atomic writes (temp file + rename), debounced.
- One `version` field per file, and loading merges with defaults.

### 4.8 Security baseline

- Every view: `sandbox: true`, `contextIsolation: true`,
  `nodeIntegration: false`. `webviewTag` stays off.
- UI view: CSP as in 4.4, loaded from a local file or a custom `app://`
  protocol, navigation away from it blocked, `setWindowOpenHandler` deny.
  IPC handlers check the sender is the UI view's main frame.
- Tile views: `setPermissionRequestHandler` and `setPermissionCheckHandler`
  on the session. Default deny, except fullscreen. A per-origin allow list in
  settings for the rest.
- No `allowRunningInsecureContent`. No silent https→http downgrade: if https
  fails for a host the user typed without a scheme, retry http only when the
  host is `localhost`, a private/LAN address or a single-label name. Typed
  `http://` URLs always work; LAN dashboards are a main use.
- Tile views may only load `http:`, `https:`, `about:blank` and `data:`
  images. Block `file:` and everything else.

### 4.9 Dependencies and tooling

- Runtime npm dependencies: none.
  - `handlebars` → `<template>` elements or `DOM.create`.
  - `hash-files`, `electron-root-path` → gone. About shows the version.
  - Font Awesome 5 webfonts → a small set of inline SVG icons (about 20:
    menu, back, reload, plus, minus, star, caret, arrows, trash, download,
    close, error, left/right angle).
  - `mad-colorlib` (used by `theme.js` to derive panel/popup shades from the
    theme colour) and `mad-separator` (used for separators between items) →
    replace with a few small helpers and CSS, unless the author supplies
    current copies for the libs folder.
- Dev dependencies: `electron` (for other platforms and packaging) and a
  packager. Suggest `electron-builder`: AppImage and deb for Linux, NSIS for
  Windows, dmg for macOS. macOS builds need a Mac; unsigned builds will show
  OS warnings. A GitHub Actions matrix can build all three.
- `flake.nix`: dev shell (see section 3), and later a package output.
- Tests with `node:test`: layout function, URL input rules, storage load and
  merge, shortcut matching. One Playwright-Electron smoke test if it runs
  under Nix; otherwise skip it.

### 4.10 Platform notes

- Linux/Wayland: recent Electron picks Wayland by default (**verify** with 45).
  No `globalShortcut`, so no Wayland problem there.
- macOS: quit when the window closes (do not follow the usual stay-in-dock
  convention). On every platform the frameless window has no close button, so
  the menu keeps its Exit item.
- Windows: nothing special expected beyond paths and the `.ico` icon.
- Icons: generate `.ico` and `.icns` from `app/img/icon.png`.
- Remove the 1.0 command-line switches except the autoplay one
  (`autoplay-policy=no-user-gesture-required`), which a display needs.

## 5. Features

### 5.1 Keep from 1.0

- Recursive layouts, the 16 built-in ones (`base.js` `Bone.layouts`), and the
  visual layout creator.
- Proportions per tile and per container, drag to resize, double-click reset.
- Spaces: create, close (this / left / right / others / all), reorder, cycle,
  duplicate, optional wrap.
- Presets: create, update, rename, delete, open here or in a new space,
  autostart with ordering, autoupdate (changes save back to the preset).
- Panel: menu button, focused-tile indicator, back, reload, hard reload, zoom
  in/out/reset, recent, URL bar with suggestions from global history, space
  list, space options, auto-hide with a thin hover strip.
- Wheel and middle-click actions on panel items (see the `title` attributes in
  `app/index.html` and the handlers in `panel.js`).
- Swap two tiles, per-tile history popup, recent list with text filter.
- Find in page, context menu (copy, paste, copy link / image / video URL,
  download image / video, inspect), downloads with progress, cancel,
  remembered locations and Save As.
- Settings: theme colour, auto-hide panel, resize handle size, wrap on tile
  cycle, wrap on space cycle, start page, search page, reset to defaults.
- Splash image on start, About popup.

### 5.2 Fix while rewriting

- Real navigation and real back/forward (4.5).
- Save zoom per tile in spaces and presets.
- No fixed limit of 4 tiles (1.0 `num_webviews`). Cap at a sane number, e.g. 12.
- Restore the last session on start when no preset is set to autostart.

### 5.3 New features for display use (all wanted)

Each one explained, with a suggested order of work:

1. **Crash and network recovery.** If a tile's renderer crashes
   (`render-process-gone`), reload it. If a page fails to load, retry with
   increasing delays. When the machine comes back online, reload tiles that
   had failed. Purpose: the display heals itself with nobody at the keyboard.
2. **Auto-refresh per tile.** A tile can reload itself every N seconds, for
   pages that do not update on their own. Saved in presets.
3. **Start-up flags.** `--preset <name>` opens a preset on launch,
   `--fullscreen` and `--kiosk` start without window borders or a way to
   leave by accident, `--hide-panel` starts with the panel hidden.
4. **Single instance and remote control.** Only one Bone runs
   (`requestSingleInstanceLock`). Running `bone` again with arguments sends a
   command to the running one, e.g. `bone --open-preset news`,
   `bone --space 2`, `bone --url 1 https://...`, `bone --reload-all`. Purpose:
   control the display from scripts, cron or home automation.
5. **Keep awake.** A setting that stops the screen from sleeping while Bone
   runs (`powerSaveBlocker`).
6. **Mute per tile.** Saved in presets, with an indicator in the panel.
7. **Custom CSS per tile.** A small text box per tile; its CSS is injected
   after each load (`insertCSS`). Purpose: hide a site's header, sidebar or
   cookie banner so the useful part fills the tile.
8. **Space rotation.** Switch to the next space every N seconds, like a
   slideshow. Pauses while the user is interacting.
9. **Suspend background tiles.** After a space has been in the background for
   a set time, close its pages to free memory and reload them when the space
   is shown again. A per-space "keep alive" switch for pages that must stay
   loaded. Purpose: small machines with little RAM.
10. **Separate logins.** A tile or preset can use its own session partition,
    so the same site can be open with two accounts side by side.
11. **Ad and tracker blocking.** Do last. Doing it well needs a filter-list
    library, which breaks the zero-dependency target. Ask the author before
    adding one; a small built-in host blocklist via `webRequest` is the
    dependency-free alternative.

## 6. Suggested data shapes

```js
settings = {
  version, theme, auto_hide_panel, resize_handle_size, wrap_on_tile_cycle,
  wrap_on_space_cycle, startpage, searchpage, keep_awake, rotate_seconds,
  suspend_minutes, shortcuts: {}, permissions: {},
}

tile = {id, url, zoom, muted, refresh_seconds, css, partition}

// layout: {mode, size, items: [...]} for containers, {tile: id, size} for leaves
space = {id, name, layout, tiles: [tile], focused_tile, preset_name, keep_alive}
preset = {name, autostart, autostart_order, autoupdate, space}
history_item = {url, title, favicon, date}
```

## 7. Suggested file layout

```
package.json  flake.nix  README.md  AGENTS.md
src/main/     index.js  window.js  views.js  layout.js  spaces.js  presets.js
              storage.js  commands.js  shortcuts.js  navigation.js  downloads.js
              permissions.js  context_menu.js  history.js  cli.js  recovery.js
src/preload/  ui.cjs
src/ui/       index.html  style.css  libs/msg.js  libs/dom.js
              app.js  panel.js  popups.js  url.js  layout_creator.js  icons.js
assets/       icon.png  splash.jpg
test/         layout.test.js  url.test.js  storage.test.js  shortcuts.test.js
```

## 8. Phases

Each phase ends with the app starting cleanly and the listed checks passing.
Report at the end of each phase and wait for the author before the next.

**Phase 0: environment and spike.** Create `flake.nix` with the dev shell and
confirm Electron 45 starts on this machine. Then build a throwaway spike in
`spike/` that answers:
1. Can a transparent UI view be raised above tile views, showing a Msg popup
   with the tiles visible around it, with mouse and keyboard going to the popup?
2. Does a mouse drag that starts in a gap keep tracking over tile views?
3. Does keyboard focus move cleanly between the UI view and tile views, and
   does `before-input-event` catch shortcuts in both?
4. Do the frameless window and the drag region work on Wayland/KDE?

Report the results. If 1 fails, propose the snapshot fallback or staying on
`<webview>` before going further. Delete `spike/` afterwards.

**Phase 1: skeleton.** New `package.json` (name `bone`, version `2.0.0`),
folder layout, libs moved to `src/ui/libs/`, window, UI view, preload bridge,
storage, settings, command table, shortcuts, one tile loading the start page,
working URL bar. Check: type a URL, a search, and `localhost:port`; reload;
zoom; restart keeps settings.

**Phase 2: tiling.** `compute_rects` with tests, built-in layouts, multiple
tiles, focus and focus indicator, gaps, resize handles, swap, zoom per tile.
Check: all 16 layouts render; resize and reset work; window resize keeps
proportions.

**Phase 3: spaces and presets.** Spaces and their panel list, presets,
autostart, autoupdate, session restore. Check: quit and restart restores the
same spaces, tiles, sizes and zoom.

**Phase 4: browser features.** Global history and URL suggestions, recent
list, per-tile history, find, context menu, downloads, permissions, new-window
handling, http fallback rule.

**Phase 5: popups and polish.** Menu and settings, layout creator, theme
colour, auto-hide panel, ghost effect, info popups, splash, About, icons.

**Phase 6: display features.** Section 5.3 in the order given.

**Phase 7: packaging and cleanup.** electron-builder config for the three
platforms, Nix package output, new README and screenshots, delete `app/`,
`create_builds.sh` and old `node_modules/`, update `.gitignore`.

## 9. Kick-off prompt

> Read `AGENTS.md` and `REWRITE_PLAN.md` in full, then skim the 1.0 code under
> `app/` and the two libraries in `app/js/libs/`. Do Phase 0 only: set up the
> Nix dev shell, build and run the spike, and report what worked and what did
> not. Do not start Phase 1 until I confirm.
