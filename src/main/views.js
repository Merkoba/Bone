// Tile views: one sandboxed WebContentsView per tile
import { WebContentsView } from 'electron'
import { Adblock } from './adblock.js'
import { Commands } from './commands.js'
import { ContextMenu } from './context_menu.js'
import { Display } from './display.js'
import { Downloads } from './downloads.js'
import { Find } from './find.js'
import { History } from './history.js'
import { Model } from './model.js'
import { Navigation } from './navigation.js'
import { Permissions } from './permissions.js'
import { Pins } from './pins.js'
import { Recovery } from './recovery.js'
import { RetryRules } from './retry_rules.js'
import { Settings } from './settings.js'
import { Spaces } from './spaces.js'
import { Win } from './window.js'

export const Views = {}
Views.map = new Map()
Views.partition = `persist:bone`
Views.min_zoom = 0.25
Views.max_zoom = 5

// Tiles loading in the background. Chromium focuses a view when its page commits,
// so their focus events are not the user's and must not move focus.
Views.quiet = new Set()

// http URLs to try when an https load of a local host typed without a scheme fails
Views.fallback = new Map()

// The tile showing an HTML fullscreen video, or empty
Views.fullscreen = ``

// Tiles of background spaces whose pages were closed to save memory
Views.suspended = new Set()

// Keys of the custom CSS inserted in each tile, to remove it when it changes
Views.css_keys = new Map()

// Dark mode for pages that have none: invert the page, then invert pictures and videos
// back so they keep their real colours
Views.dark_css = `
html { filter: invert(1) hue-rotate(180deg) !important; }
img, picture, video, canvas, iframe, embed, object, svg image, [style*="background-image"] {
  filter: invert(1) hue-rotate(180deg) !important;
}
`

// Last HTTP status of each tile's main page, to retry server errors
Views.codes = new Map()

// Get a tile's view
Views.get = (id) => {
  return Views.map.get(id)
}

// Get a tile's webContents, or the focused tile's when id is empty
Views.contents = (id) => {
  let view = Views.get(id || Spaces.current().focused_tile)
  return view ? view.webContents : null
}

// Create views for new tiles and close views of tiles that are gone, in every space.
// Suspended tiles stay without a view until their space is shown.
Views.sync = () => {
  let tiles = Spaces.list.flatMap((space) => space.tiles)
  let ids = new Set(tiles.map((tile) => tile.id))

  for (let id of [...Views.map.keys()]) {
    if (!ids.has(id)) {
      Views.close(id)
    }
  }

  for (let id of [...Views.suspended]) {
    if (!ids.has(id)) {
      Views.suspended.delete(id)
    }
  }

  for (let tile of tiles) {
    if (!Views.map.has(tile.id) && !Views.suspended.has(tile.id)) {
      Views.create(tile)
    }
  }
}

// Close the pages of a background space; they load again when it is shown
Views.suspend = (space) => {
  let closing = space.tiles.filter((tile) => Views.map.has(tile.id))

  if (closing.length === 0) {
    return
  }

  for (let tile of closing) {
    Views.close(tile.id)
    Views.suspended.add(tile.id)
  }

  console.info(`Suspended a background space (${closing.length} tile(s))`)
}

// Let a space's suspended tiles load again (Views.sync creates their views)
Views.wake = (space) => {
  for (let tile of space.tiles) {
    Views.suspended.delete(tile.id)
  }
}

// The session partition for a tile: the shared login, or a separate named one
Views.partition_of = (tile) => {
  return tile.partition ? `${Views.partition}-${tile.partition}` : Views.partition
}

// Show the current space's views and hide the rest. Hidden pages keep running.
// While a tile is maximized, the other tiles of its space are hidden too.
Views.show_current = () => {
  let space = Spaces.current()
  let current = new Set(space.tiles.map((tile) => tile.id))
  let maximized = Spaces.maximized(space)

  for (let [id, view] of Views.map) {
    view.setVisible(current.has(id) && (!maximized || id === maximized))
  }
}

// Find a tile object by id in any space
Views.tile = (id) => {
  let found = Spaces.find(id)
  return found ? found.tile : null
}

// Create the view for a tile and load its page
Views.create = (tile) => {
  let view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: Views.partition_of(tile),
    },
  })

  // Chromium shares zoom between pages of the same site; isolated makes it per tile
  view.webContents.setZoomMode(`isolated`)

  view.webContents.setAudioMuted(tile.muted)
  Permissions.setup(view.webContents.session)
  Downloads.setup(view.webContents.session)
  Adblock.setup(view.webContents.session)
  Views.map.set(tile.id, view)
  Win.add_view(view)
  Views.wire(tile.id, view)
  Views.load(tile.id, tile.url)
}

// Close a tile's view. Removed views are not destroyed automatically.
Views.close = (id) => {
  let view = Views.get(id)

  if (!view) {
    return
  }

  Views.map.delete(id)
  Views.quiet.delete(id)
  Views.fallback.delete(id)
  Views.css_keys.delete(id)
  Views.codes.delete(id)
  Pins.forget(id)
  Recovery.forget(id)
  Display.forget(id)

  if (Views.fullscreen === id) {
    Views.set_fullscreen(``)
  }

  Win.remove_view(view)
  view.webContents.close()
}

// Listen to a tile view's events
Views.wire = (id, view) => {
  let wc = view.webContents

  wc.on(`focus`, () => {
    if (Views.quiet.has(id)) {
      Views.restore_focus()
    }
    else {
      Spaces.set_focused(id)
    }
  })

  wc.on(`did-stop-loading`, () => Views.quiet.delete(id))
  wc.on(`did-finish-load`, () => Views.on_finish(id))
  wc.on(`dom-ready`, () => Views.apply_css(id))
  wc.on(`before-input-event`, Commands.on_input)
  wc.on(`input-event`, () => Display.touch(id))
  wc.on(`audio-state-changed`, () => Win.push_state())
  wc.on(`render-process-gone`, (event, details) => Recovery.on_crash(id, details))
  wc.on(`unresponsive`, () => Recovery.on_unresponsive(id))
  wc.on(`responsive`, () => Recovery.on_responsive(id))
  wc.on(`found-in-page`, (event, result) => Find.on_result(id, result))
  wc.on(`context-menu`, (event, params) => ContextMenu.tile(id, wc, params))
  wc.on(`enter-html-full-screen`, () => Views.set_fullscreen(id))
  wc.on(`leave-html-full-screen`, () => Views.set_fullscreen(``))

  // Error pages commit with no HTTP response code; keep them out of history
  wc.on(`did-navigate`, (event, url, code) => {
    let tile = Views.tile(id)
    Views.codes.set(id, code)
    let same_site = tile && Views.same_origin(tile.url, url)

    // Chromium only reports a favicon when it changes, so a page on the same site keeps
    // the tile's icon until told otherwise; another site starts without one
    if (tile && !same_site) {
      tile.favicon = ``
    }

    Views.on_navigate(id)

    if (code > 0) {
      History.add(url, wc.getTitle())

      if (same_site && tile.favicon) {
        History.set_favicon(url, tile.favicon)
      }
    }
  })

  // In-page navigations (single page apps) count when more than the #hash changed
  wc.on(`did-navigate-in-page`, (event, url, is_main_frame) => {
    if (!is_main_frame) {
      return
    }

    let before = Views.tile(id) ? Views.tile(id).url : ``
    Views.on_navigate(id)

    if (url.split(`#`)[0] !== before.split(`#`)[0]) {
      History.add(url, wc.getTitle())
    }
  })

  // Chromium commits an error page after a failed load and fires did-finish-load for it,
  // so the failure code is kept for on_finish, which would otherwise count it as a success
  wc.on(`did-fail-load`, (event, code, description, url, is_main_frame) => {
    if (!is_main_frame) {
      return
    }

    if (code !== -3) {
      Views.codes.set(id, code)
    }

    if (!Views.on_fail(id, code)) {
      Recovery.on_fail(id, code, url)
    }
  })

  wc.on(`page-title-updated`, (event, title) => {
    let tile = Views.tile(id)
    History.set_title(wc.getURL(), title)

    if (tile) {
      tile.title = title
      Win.push_state()
    }
  })

  wc.on(`page-favicon-updated`, (event, favicons) => {
    let tile = Views.tile(id)
    let favicon = favicons[0] || ``
    History.set_favicon(wc.getURL(), favicon)

    if (tile && tile.favicon !== favicon) {
      tile.favicon = favicon
      Win.push_state()
    }
  })

  // Ctrl+wheel inside the page
  wc.on(`zoom-changed`, (event, direction) => {
    Views.zoom(id, direction === `in` ? 1 : -1)
  })

  // Links that open a new window load in the same tile. A blank window (window.open()
  // with no URL arrives as about:blank) would wipe the tile's page, so it is only refused.
  wc.setWindowOpenHandler((details) => {
    if (details.url && details.url !== `about:blank`) {
      Views.load(id, details.url)
    }

    return { action: `deny` }
  })

  wc.on(`will-navigate`, (event) => {
    if (!Navigation.is_allowed(event.url)) {
      event.preventDefault()
    }
  })
}

// A main frame load failed: try the http fallback if one is waiting. Returns true if it did.
// Code -3 means the load was aborted (a new navigation replaced it), which is not a failure.
Views.on_fail = (id, code) => {
  if (code === -3 || !Views.fallback.has(id)) {
    return false
  }

  let url = Views.fallback.get(id)
  Views.fallback.delete(id)
  console.info(`https failed for a local host, trying ${url}`)
  Views.load(id, url)
  return true
}

// A page finished loading. A server error page is retried later; anything else counts
// as a success. The error page of a failed load also ends here: its retry was already
// scheduled by did-fail-load and must not be cancelled.
Views.on_finish = (id) => {
  let wc = Views.contents(id)
  let code = Views.codes.get(id) || 0
  let action = RetryRules.on_finish(code)
  Views.fallback.delete(id)
  Display.on_load(id)
  Pins.on_load(id)

  if (action === `retry` && wc) {
    Recovery.on_fail(id, code, wc.getURL())
  }
  else if (action === `success`) {
    Recovery.on_success(id)
  }
}

// Insert the tile's custom CSS and dark mode, replacing what was inserted before
Views.apply_css = async (id) => {
  let tile = Views.tile(id)
  let wc = Views.contents(id)

  if (!tile || !wc) {
    return
  }

  let old = Views.css_keys.get(id)
  Views.css_keys.delete(id)

  if (old) {
    wc.removeInsertedCSS(old).catch(() => {})
  }

  let css = `${tile.dark ? Views.dark_css : ``}${tile.css}`

  if (css.trim()) {
    try {
      Views.css_keys.set(id, await wc.insertCSS(css))
    }
    catch (err) {
      console.info(`Could not insert CSS: ${err.message}`)
    }
  }
}

// Change one of a tile's options and apply it. Returns false if the value was refused.
Views.set_option = (id, key, value) => {
  let tile = Views.tile(id)
  let clean = Model.clean_option(key, value)

  if (!tile || clean === undefined || key === `zoom`) {
    return false
  }

  let old = tile[key]
  tile[key] = clean
  let wc = Views.contents(id)

  if (key === `muted` && wc) {
    wc.setAudioMuted(clean)
  }
  else if (key === `css` || key === `dark`) {
    Views.apply_css(id)
  }
  else if (key === `pin` || key === `pin_selector`) {
    Pins.apply(id)
  }
  else if (key === `refresh_seconds`) {
    Display.on_load(id)
  }
  else if (key === `partition` && clean !== old) {
    Views.reopen(id)
  }

  Win.push_state()
  return true
}

// Close and create a tile's view again, keeping its page (needed to change its login)
Views.reopen = (id) => {
  let tile = Views.tile(id)

  if (!tile || !Views.map.has(id)) {
    return
  }

  Views.close(id)
  Views.create(tile)
  Win.relayout()
  Views.show_current()
}

// True if two URLs have the same origin
Views.same_origin = (a, b) => {
  try {
    return new URL(a).origin === new URL(b).origin
  }
  catch (err) {
    return false
  }
}

// Give a tile the whole window for an HTML fullscreen video, or end it with empty id.
// A window started fullscreen (or in kiosk mode) stays fullscreen afterwards.
Views.set_fullscreen = (id) => {
  Views.fullscreen = id
  Win.window.setFullScreen(Boolean(id) || Win.keep_fullscreen)
  Win.relayout()
}

// Update the tile after a navigation and re-apply its zoom
Views.on_navigate = (id) => {
  let tile = Views.tile(id)
  let wc = Views.contents(id)

  if (!tile || !wc) {
    return
  }

  tile.url = wc.getURL()
  tile.title = wc.getTitle()
  wc.setZoomFactor(tile.zoom)
  Win.push_state()
}

// Load a URL in a tile if the scheme is allowed
Views.load = (id, url) => {
  let wc = Views.contents(id)

  if (!wc || !Navigation.is_allowed(url)) {
    return false
  }

  if (id !== Spaces.current().focused_tile) {
    Views.quiet.add(id)
  }

  // Aborted loads reject; the page shows its own error, so just log
  wc.loadURL(url).catch((err) => console.info(`Load failed: ${url}: ${err.message}`))

  return true
}

// Give focus back to where it belongs: the URL bar if the user is typing, else the focused tile
Views.restore_focus = () => {
  if (Win.ui_focused) {
    Win.ui.webContents.focus()
  }
  else {
    Views.focus(Spaces.current().focused_tile)
  }
}

// Put every tile view at its rectangle
Views.position = (rects) => {
  for (let rect of rects) {
    let view = Views.get(rect.id)

    if (view) {
      view.setBounds({ x: rect.x, y: rect.y, width: rect.width, height: rect.height })
    }
  }
}

// Give keyboard focus to a tile
Views.focus = (id) => {
  let wc = Views.contents(id)

  if (wc) {
    wc.focus()
  }
}

// Reload a tile, optionally ignoring the cache
Views.reload = (id, hard = false) => {
  let wc = Views.contents(id)

  if (!wc) {
    return
  }

  if (hard) {
    wc.reloadIgnoringCache()
  }
  else {
    wc.reload()
  }
}

// Reload every tile that has a page loaded, in every space
Views.reload_all = () => {
  for (let view of Views.map.values()) {
    view.webContents.reload()
  }
}

// Go back in a tile's history
Views.back = (id) => {
  let wc = Views.contents(id)

  if (wc && wc.navigationHistory.canGoBack()) {
    wc.navigationHistory.goBack()
  }
}

// Go forward in a tile's history
Views.forward = (id) => {
  let wc = Views.contents(id)

  if (wc && wc.navigationHistory.canGoForward()) {
    wc.navigationHistory.goForward()
  }
}

// Go to an entry of a tile's history
Views.go_to_index = (id, index) => {
  let wc = Views.contents(id)
  let count = wc ? wc.navigationHistory.length() : 0

  if (Number.isInteger(index) && index >= 0 && index < count) {
    wc.navigationHistory.goToIndex(index)
  }
}

// A tile's history, newest first, with the current entry marked
Views.history_entries = (id) => {
  let wc = Views.contents(id)

  if (!wc) {
    return []
  }

  let active = wc.navigationHistory.getActiveIndex()
  let favicons = new Map(History.items.map((item) => [item.url, item.favicon]))

  let entries = wc.navigationHistory.getAllEntries().map((entry, index) => {
    return { index, url: entry.url, title: entry.title, favicon: favicons.get(entry.url) || ``, current: index === active }
  })

  return entries.reverse()
}

// Change a tile's zoom by steps; 0 resets it
Views.zoom = (id, steps) => {
  let tile = Views.tile(id || Spaces.current().focused_tile)
  let wc = Views.contents(id)

  if (!tile || !wc) {
    return
  }

  let zoom = steps === 0 ? 1 : tile.zoom + steps * Settings.data.zoom_step
  tile.zoom = Math.round(Math.min(Views.max_zoom, Math.max(Views.min_zoom, zoom)) * 100) / 100
  wc.setZoomFactor(tile.zoom)
  Win.push_state()
}

// Open or close devtools for a tile, in their own window
Views.toggle_devtools = (id) => {
  let wc = Views.contents(id)

  if (!wc) {
    return
  }

  if (wc.isDevToolsOpened()) {
    wc.closeDevTools()
  }
  else {
    wc.openDevTools({ mode: `detach` })
  }
}

// Navigation state of a tile for the UI
Views.nav_state = (id) => {
  let wc = Views.contents(id)

  if (!wc) {
    return { can_go_back: false, can_go_forward: false, loading: false, audible: false }
  }

  return {
    can_go_back: wc.navigationHistory.canGoBack(),
    can_go_forward: wc.navigationHistory.canGoForward(),
    loading: wc.isLoading(),
    audible: wc.isCurrentlyAudible(),
  }
}
