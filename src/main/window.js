// The frameless window and the UI view that draws the panel, gaps and popups
import { app, BaseWindow, WebContentsView } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Commands } from './commands.js'
import { ContextMenu } from './context_menu.js'
import { Display } from './display.js'
import { Downloads } from './downloads.js'
import { Layout } from './layout.js'
import { Permissions } from './permissions.js'
import { Presets } from './presets.js'
import { Settings } from './settings.js'
import { Spaces } from './spaces.js'
import { Views } from './views.js'

export const Win = {}
Win.dir = path.dirname(fileURLToPath(import.meta.url))
Win.root = path.join(Win.dir, `..`, `..`)
Win.panel_height = 36
Win.hidden_panel_height = 4
Win.splash_timeout = 5000
Win.raise_reasons = new Set()
Win.rects = { tiles: [], handles: [] }
Win.push_queued = false
Win.ui_focused = false

// Set from the command line: --hide-panel hides the panel completely (Ctrl+Shift+H shows it),
// --fullscreen and --kiosk keep the window fullscreen
Win.panel_hidden = false
Win.keep_fullscreen = false
Win.kiosk = false

// Create the window and the UI view
Win.create = () => {
  Win.window = new BaseWindow({
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 300,
    frame: false,
    title: `Bone`,
    backgroundColor: Settings.data.theme,
    icon: path.join(Win.root, `assets`, `icon.png`),
  })

  Win.ui = new WebContentsView({
    webPreferences: {
      preload: path.join(Win.root, `src`, `preload`, `ui.cjs`),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Transparent, so tiles stay visible around popups while the UI is raised
  Win.ui.setBackgroundColor(`#00000000`)

  Win.window.contentView.addChildView(Win.ui)

  // The splash covers everything until the UI says it has faded out, or a few seconds
  // passed in case the UI never says so
  Win.raise(`splash`)
  setTimeout(() => Win.lower(`splash`, false), Win.splash_timeout)

  Win.guard_ui()
  Permissions.lock(Win.ui.webContents.session)
  Win.ui.webContents.on(`context-menu`, (event, params) => ContextMenu.ui(Win.ui.webContents, params))
  Win.ui.webContents.on(`focus`, () => (Win.ui_focused = true))
  Win.ui.webContents.on(`blur`, () => (Win.ui_focused = false))
  Win.ui.webContents.on(`before-input-event`, Commands.on_input)
  Win.ui.webContents.on(`input-event`, () => Display.touch())
  Win.ui.webContents.on(`did-finish-load`, Win.relayout)
  Win.ui.webContents.loadFile(path.join(Win.root, `src`, `ui`, `index.html`))
  Win.window.on(`resize`, Win.relayout)
  Win.window.on(`closed`, () => app.quit())
}

// The UI view may not navigate away or open windows
Win.guard_ui = () => {
  let wc = Win.ui.webContents
  wc.on(`will-navigate`, (event) => event.preventDefault())
  wc.setWindowOpenHandler(() => ({ action: `deny` }))
}

// Add a tile view, keeping it below the UI view when the UI is raised
Win.add_view = (view) => {
  let children = Win.window.contentView.children

  if (Win.raise_reasons.size > 0) {
    Win.window.contentView.addChildView(view, children.indexOf(Win.ui))
  }
  else {
    Win.window.contentView.addChildView(view)
  }
}

// Remove a tile view from the window
Win.remove_view = (view) => {
  Win.window.contentView.removeChildView(view)
}

// Height the tiles leave free at the top: the panel, a thin strip when it auto-hides,
// or nothing when it is hidden
Win.top = () => {
  if (Win.panel_hidden) {
    return 0
  }

  return Settings.data.auto_hide_panel ? Win.hidden_panel_height : Win.panel_height
}

// Hide the panel completely, or bring it back
Win.set_panel_hidden = (hidden) => {
  Win.panel_hidden = Boolean(hidden)
  Win.relayout()
}

// Start fullscreen, or in kiosk mode (fullscreen, panel hidden, no quit shortcut)
Win.set_fullscreen_mode = (kiosk) => {
  Win.keep_fullscreen = true
  Win.kiosk = Boolean(kiosk)

  if (kiosk) {
    Win.window.setKiosk(true)
    Win.set_panel_hidden(true)
  }
  else {
    Win.window.setFullScreen(true)
  }
}

// The area below the panel where tiles go
Win.tile_bounds = () => {
  let bounds = Win.window.getContentBounds()
  let top = Win.top()
  return { x: 0, y: top, width: bounds.width, height: Math.max(0, bounds.height - top) }
}

// Recompute all geometry, move the views and tell the UI
Win.relayout = () => {
  if (!Win.window || Win.window.isDestroyed()) {
    return
  }

  let bounds = Win.window.getContentBounds()
  let space = Spaces.current()
  Win.rects = Win.space_rects(space)
  Win.ui.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height })
  Views.position(Win.rects.tiles)

  // Hidden tiles of background spaces get their places too, so their pages lay out at the
  // size they will be shown at (scroll pins and screenshots need a real size)
  for (let other of Spaces.list) {
    if (other !== space) {
      Views.position(Win.space_rects(other).tiles)
    }
  }

  // A fullscreen video covers the whole window, panel included
  let full = Views.fullscreen && Views.get(Views.fullscreen)

  if (full) {
    full.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height })
    Win.window.contentView.addChildView(full)
  }

  Win.push_state()
}

// Tile and handle rectangles of a space in the tile area. A maximized tile takes the whole
// area, and there are no gaps to drag.
Win.space_rects = (space) => {
  let maximized = Spaces.maximized(space)

  if (maximized) {
    return { tiles: [{ id: maximized, ...Win.tile_bounds() }], handles: [] }
  }

  return Layout.compute_rects(space.layout, Win.tile_bounds(), Settings.data.resize_handle_size)
}

// Put the UI view above the tiles. Reasons: `overlay` (a popup is open), `url` (the URL
// bar has focus), `hover` (the mouse is on the panel), `drag` (a handle drag) or `splash`.
Win.raise = (reason) => {
  let was_raised = Win.raise_reasons.size > 0
  Win.raise_reasons.add(reason)

  if (!was_raised) {
    Win.window.contentView.addChildView(Win.ui)
  }

  if (reason === `overlay`) {
    Win.ui.webContents.focus()
  }

  Win.push_state()
}

// Drop a raise reason; when none are left, put the UI view back below the tiles and,
// unless told not to, give focus back to the focused tile
Win.lower = (reason, refocus = true) => {
  if (!Win.raise_reasons.delete(reason) || Win.raise_reasons.size > 0) {
    Win.push_state()
    return
  }

  Win.window.contentView.addChildView(Win.ui, 0)

  if (refocus) {
    Views.focus(Spaces.current().focused_tile)
  }

  Win.push_state()
}

// Focus the URL input in the panel
Win.focus_url = () => {
  Win.ui.webContents.focus()
  Win.send(`focus_url`)
}

// Send an event to the UI view
Win.send = (event, data) => {
  if (Win.ui && !Win.ui.webContents.isDestroyed()) {
    Win.ui.webContents.send(event, data)
  }
}

// Send the state to the UI once per tick, however many changes happened
Win.push_state = () => {
  if (Win.push_queued) {
    return
  }

  Win.push_queued = true

  queueMicrotask(() => {
    Win.push_queued = false
    Win.send(`state`, Win.ui_state())
    Spaces.persist()
  })
}

// Everything the UI view needs to draw
Win.ui_state = () => {
  let space = Spaces.current()
  let rects = new Map(Win.rects.tiles.map((rect) => [rect.id, rect]))

  let tiles = Spaces.ordered_tiles().map((tile, i) => {
    return { ...tile, num: i + 1, rect: rects.get(tile.id), ...Views.nav_state(tile.id) }
  })

  // Spaces show their preset's name, or their position
  let spaces = Spaces.list.map((s, i) => {
    return { id: s.id, num: i + 1, label: s.preset_name || `${i + 1}`, preset_name: s.preset_name }
  })

  let preset = space.preset_name ? Presets.get(space.preset_name) : null

  return {
    theme: Settings.data.theme,
    panel_height: Win.panel_height,
    auto_hide_panel: Settings.data.auto_hide_panel,
    panel_hidden: Win.panel_hidden,
    layout: space.layout,
    keep_alive: space.keep_alive,
    maximized: Spaces.maximized(space),
    gap: Settings.data.resize_handle_size,
    tiles,
    handles: Win.rects.handles,
    focused: space.focused_tile,
    ghost: Settings.data.ghost_tiles && Win.ghosting(),
    spaces,
    current_space: space.id,
    preset: preset ? { name: preset.name, autostart: preset.autostart, autoupdate: preset.autoupdate } : null,
    presets: Presets.ui_list(),
    downloads: Downloads.items,
    download_locations: Settings.data.download_locations,
    settings: Win.ui_settings(),
  }
}

// True while the UI is raised for a reason that dims the other tiles (the 1.0 ghost effect)
Win.ghosting = () => {
  return [`overlay`, `url`, `hover`].some((reason) => Win.raise_reasons.has(reason))
}

// The settings the settings popup shows
Win.ui_settings = () => {
  let values = {}

  for (let key of Settings.editable) {
    values[key] = Settings.data[key]
  }

  values.permissions = Settings.data.permissions
  values.remote_token = Settings.data.remote_token
  return values
}

// Apply a changed setting to the window
Win.apply_setting = (key) => {
  if (key === `theme`) {
    Win.window.setBackgroundColor(Settings.data.theme)
  }

  Win.relayout()
}
