// The command table. Panel buttons and key shortcuts go through it; the command line and
// the remote control use Commands.cli.
// `keys` are default shortcuts; `args: true` marks commands that only the UI sends, with arguments.
import fs from 'node:fs/promises'
import path from 'node:path'
import { app, dialog } from 'electron'
import { Adblock } from './adblock.js'
import { Display } from './display.js'
import { Downloads } from './downloads.js'
import { Find } from './find.js'
import { History } from './history.js'
import { Navigation } from './navigation.js'
import { Presets } from './presets.js'
import { Recovery } from './recovery.js'
import { Remote } from './remote.js'
import { Settings } from './settings.js'
import { Shortcuts } from './shortcuts.js'
import { Spaces } from './spaces.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Commands = {}
Commands.keys = []

Commands.list = [
  { id: `focus_url`, keys: [`F6`, `CmdOrCtrl+L`], run: () => Win.focus_url() },
  { id: `reload`, keys: [`F5`, `CmdOrCtrl+R`], run: () => Views.reload() },
  { id: `hard_reload`, keys: [`CmdOrCtrl+F5`, `CmdOrCtrl+Shift+R`], run: () => Views.reload(null, true) },
  { id: `back`, keys: [`Alt+Left`], run: () => Views.back() },
  { id: `forward`, keys: [`Alt+Right`], run: () => Views.forward() },
  { id: `zoom_in`, keys: [`CmdOrCtrl+=`, `CmdOrCtrl+Plus`, `CmdOrCtrl+Shift+Plus`], run: () => Views.zoom(null, 1) },
  { id: `zoom_out`, keys: [`CmdOrCtrl+-`], run: () => Views.zoom(null, -1) },
  { id: `zoom_reset`, keys: [`CmdOrCtrl+0`], run: () => Views.zoom(null, 0) },
  // Plain Ctrl on every platform: Cmd+Tab belongs to macOS
  { id: `next_tile`, keys: [`Ctrl+Tab`], run: () => Spaces.cycle_tile(1) },
  { id: `prev_tile`, keys: [`Ctrl+Shift+Tab`], run: () => Spaces.cycle_tile(-1) },
  { id: `new_space`, keys: [`CmdOrCtrl+T`, `CmdOrCtrl+N`], run: () => Spaces.new_space() },
  // Ctrl+PageUp/PageDown instead of 1.0's Ctrl+Left/Right, which text fields need
  { id: `next_space`, keys: [`CmdOrCtrl+PageDown`], run: () => Spaces.cycle(1) },
  { id: `prev_space`, keys: [`CmdOrCtrl+PageUp`], run: () => Spaces.cycle(-1) },
  { id: `duplicate_space`, run: () => Spaces.duplicate() },
  { id: `find`, keys: [`CmdOrCtrl+F`], run: () => Find.open() },
  { id: `find_next`, keys: [`F3`], run: () => Find.again(true) },
  { id: `find_prev`, keys: [`Shift+F3`], run: () => Find.again(false) },
  { id: `find_stop`, run: () => Find.stop() },
  { id: `recent`, keys: [`CmdOrCtrl+Enter`], run: () => Win.send(`show_recent`) },
  { id: `tile_history`, run: () => Win.send(`show_tile_history`) },
  { id: `toggle_mute`, keys: [`CmdOrCtrl+M`], run: () => Commands.toggle_mute() },
  { id: `toggle_maximize`, keys: [`F11`], run: () => Spaces.toggle_maximize() },
  { id: `toggle_panel`, keys: [`CmdOrCtrl+Shift+H`], run: () => Win.set_panel_hidden(!Win.panel_hidden) },
  { id: `tile_options`, run: () => Win.send(`show_tile_options`) },
  { id: `devtools`, keys: [`F12`], run: () => Views.toggle_devtools() },
  { id: `ui_devtools`, keys: [`Shift+F12`], run: () => Win.ui.webContents.openDevTools({ mode: `detach` }) },
  { id: `menu`, run: () => Win.send(`show_menu`) },
  { id: `update_preset`, run: () => Spaces.update_preset() },
  { id: `downloads_clear`, run: () => Downloads.clear() },
  { id: `download_locations_clear`, run: () => Downloads.clear_locations() },
  { id: `history_clear`, run: () => Commands.history_clear() },
  { id: `presets_export`, run: () => Commands.export_presets() },
  { id: `presets_import`, run: () => Commands.import_presets() },
  { id: `reset_settings`, run: () => Commands.reset_settings() },
  { id: `remote_new_token`, run: () => Remote.new_token() },
  { id: `remote_open`, run: () => Remote.open() },
  { id: `quit`, keys: [`CmdOrCtrl+Q`], run: () => app.quit() },
  // Commands with arguments, sent by the UI
  { id: `navigate`, args: true, run: (text) => Commands.navigate(text) },
  { id: `open_url`, args: true, run: (url) => Commands.open_url(url) },
  { id: `focus_tile`, args: true, run: (id) => Views.focus(id) },
  { id: `go_to_tile`, args: true, run: (args) => Commands.go_to_tile(args.space, args.tile) },
  { id: `history_go`, args: true, run: (index) => Views.go_to_index(null, index) },
  { id: `find_text`, args: true, run: (args) => Find.run(args) },
  { id: `set_layout`, args: true, run: (name) => Spaces.set_layout(name) },
  { id: `apply_layout`, args: true, run: (tree) => Spaces.apply_custom(tree) },
  { id: `swap_tiles`, args: true, run: (args) => Spaces.swap(args.a, args.b) },
  { id: `resize`, args: true, run: (args) => Spaces.resize(args.id, args.delta) },
  { id: `reset_handle`, args: true, run: (id) => Spaces.reset_handle(id) },
  { id: `switch_space`, args: true, run: (id) => Spaces.switch(id) },
  { id: `close_space`, args: true, run: (args) => Spaces.close(args.id, args.which) },
  { id: `move_space`, args: true, run: (args) => Spaces.move(args.id, args.dir) },
  { id: `open_preset`, args: true, run: (args) => Spaces.open_preset(args.name, args.new_space) },
  { id: `save_preset`, args: true, run: (args) => Spaces.save_preset(args) },
  { id: `rename_preset`, args: true, run: (args) => Spaces.rename_preset(args.old_name, args.name) },
  { id: `delete_preset`, args: true, run: (name) => Spaces.delete_preset(name) },
  { id: `preset_flag`, args: true, run: (args) => Commands.preset_change(() => Presets.set_flag(args.name, args.key, args.value)) },
  { id: `move_autostart`, args: true, run: (args) => Commands.preset_change(() => Presets.move_autostart(args.name, args.dir)) },
  { id: `download_save`, args: true, run: (args) => Downloads.save_url(args) },
  { id: `download_cancel`, args: true, run: (id) => Downloads.cancel(id) },
  { id: `download_show`, args: true, run: (id) => Downloads.show(id) },
  { id: `keep_alive`, args: true, run: (value) => Spaces.set_keep_alive(value) },
  { id: `remote_copy_link`, args: true, run: (url) => Remote.copy_link(String(url)) },
]

// Build the shortcut lookup from defaults and settings
Commands.init = () => {
  Commands.keys = Shortcuts.build(Commands.list, Settings.data.shortcuts, process.platform === `darwin`)
}

// Run a command by id. Unknown ids are ignored, and so are commands that need
// arguments but got none.
Commands.run = (id, args) => {
  let cmd = Commands.list.find((c) => c.id === id)

  if (!cmd) {
    console.info(`Unknown command: ${id}`)
    return
  }

  if (cmd.args && (args === undefined || args === null)) {
    console.info(`Command needs arguments: ${id}`)
    return
  }

  cmd.run(args)
}

// `before-input-event` handler for the UI view and every tile view
Commands.on_input = (event, input) => {
  let id = Shortcuts.find(input, Commands.keys)

  if (!id) {
    return
  }

  event.preventDefault()

  // In kiosk mode the quit shortcut does nothing, so the display is not closed by accident
  if (id === `quit` && Win.kiosk) {
    return
  }

  Commands.run(id)
}

// Change a setting from the settings popup. Returns false if the value was refused.
Commands.set_setting = (key, value) => {
  let clean = Settings.clean(key, value)

  if (clean === undefined) {
    return false
  }

  Settings.set(key, clean)
  Win.apply_setting(key)

  if (key === `keep_awake`) {
    Display.apply_keep_awake()
  }
  else if (key === `adblock`) {
    Adblock.apply()
  }
  else if (key.startsWith(`remote_`)) {
    Remote.apply()
  }

  return true
}

// Put the settings popup's settings back to their defaults
Commands.reset_settings = () => {
  Settings.reset()
  Win.apply_setting(`theme`)
  Display.apply_keep_awake()
  Adblock.apply()
  Remote.apply()
  Win.send(`notify`, `Settings reset`)
}

// Run one action from the command line (at launch or sent by a second Bone) or from the
// remote control. Returns an error message, or `` if it worked.
Commands.cli = (action) => {
  console.info(`Command: ${JSON.stringify(action)}`)
  let error = Commands.cli_run(action)

  if (error) {
    Win.send(`notify`, error)
  }

  return error
}

// Do one command line or remote action. Returns an error message, or ``.
Commands.cli_run = (action) => {
  if (action.cmd === `open_preset`) {
    return Spaces.show_preset(action.name) ? `` : `No preset named “${action.name}”`
  }

  if (action.cmd === `space` && action.space_id) {
    let space = Spaces.get(action.space_id)

    if (!space) {
      return `That space is not open any more`
    }

    Spaces.switch(space.id)
    return ``
  }

  if (action.cmd === `space`) {
    return Spaces.show(action.value) ? `` : `No space “${action.value}”`
  }

  if (action.cmd === `url` || action.cmd === `reload`) {
    let found = Commands.find_tile(action)

    if (typeof found === `string`) {
      return found
    }

    return action.cmd === `url` ? Commands.load_tile(found, action.url) : Commands.reload_tile(found)
  }

  if (action.cmd === `maximize`) {
    return Commands.maximize(action)
  }

  if (action.cmd === `reload_all`) {
    Views.reload_all()
  }
  else if (action.cmd === `next_space` || action.cmd === `prev_space`) {
    Spaces.cycle(action.cmd === `next_space` ? 1 : -1)
  }
  else if (action.cmd === `quit`) {
    app.quit()
  }
  else {
    return `Unknown command: ${action.cmd}`
  }

  return ``
}

// The tile an action points at: by id, or by number in a space (the current one by default).
// Returns the tile, or an error message.
Commands.find_tile = (action) => {
  if (action.tile_id) {
    let found = Spaces.find(action.tile_id)
    return found ? found.tile : `That tile is not open any more`
  }

  let space = action.space ? Spaces.resolve(action.space) : Spaces.current()

  if (!space) {
    return `No space “${action.space}”`
  }

  return Spaces.ordered_tiles(space)[action.tile - 1] || `No tile ${action.tile} in that space`
}

// Load what was typed (a URL or a search) in a tile of any space. A tile whose space was
// unloaded to save memory has no page; it gets the new URL and loads it when shown.
Commands.load_tile = (tile, text) => {
  let url = Navigation.check_url(String(text), Settings.data.searchpage)

  if (!url || !Navigation.is_allowed(url)) {
    return `Not a URL Bone can open: ${text}`
  }

  // Like the URL bar, a local name gets https first and http if that fails
  let fallback = Navigation.http_fallback(String(text), url)

  if (fallback) {
    Views.fallback.set(tile.id, fallback)
  }
  else {
    Views.fallback.delete(tile.id)
  }

  // A retry still waiting for the old page would load it over the new one
  Recovery.on_success(tile.id)

  if (!Views.load(tile.id, url)) {
    tile.url = url
    Win.push_state()
  }

  return ``
}

// Maximize a tile in its space, or restore a space's layout when no tile is given
Commands.maximize = (action) => {
  if (!action.tile && !action.tile_id) {
    let space = Spaces.current()

    if (action.space_id) {
      space = Spaces.get(action.space_id)
    }
    else if (action.space) {
      space = Spaces.resolve(action.space)
    }

    if (!space) {
      return action.space_id ? `That space is not open any more` : `No space “${action.space}”`
    }

    Spaces.set_maximized(space, ``)
    return ``
  }

  let found = Commands.find_tile(action)

  if (typeof found === `string`) {
    return found
  }

  Spaces.set_maximized(Spaces.find(found.id).space, found.id)
  return ``
}

// Reload one tile. A tile without a page (its space was unloaded) loads when shown anyway.
Commands.reload_tile = (tile) => {
  Recovery.on_success(tile.id)
  Views.reload(tile.id)
  return ``
}

// Mute or unmute the focused tile
Commands.toggle_mute = () => {
  let tile = Spaces.focused()

  if (tile) {
    Views.set_option(tile.id, `muted`, !tile.muted)
  }
}

// Save every preset to a file the user picks, to copy them to another Bone
Commands.export_presets = async () => {
  if (Presets.list.length === 0) {
    Win.send(`notify`, `No presets to export`)
    return
  }

  let result = await dialog.showSaveDialog(Win.window, {
    defaultPath: path.join(app.getPath(`downloads`), `bone-presets.json`),
    filters: [{ name: `Bone presets`, extensions: [`json`] }],
  })

  if (result.canceled || !result.filePath) {
    return
  }

  try {
    await fs.writeFile(result.filePath, JSON.stringify(Presets.export_data(), null, 2))
    Win.send(`notify`, `Exported ${Presets.list.length} preset(s)`)
  }
  catch (err) {
    Win.send(`notify`, `Could not export: ${err.message}`)
  }
}

// Add the presets of a file the user picks: one made by export, or another Bone's presets.json
Commands.import_presets = async () => {
  let result = await dialog.showOpenDialog(Win.window, {
    properties: [`openFile`],
    filters: [{ name: `Bone presets`, extensions: [`json`] }],
  })

  if (result.canceled || result.filePaths.length === 0) {
    return
  }

  let data = null

  try {
    data = JSON.parse(await fs.readFile(result.filePaths[0], `utf8`))
  }
  catch (err) {
    Win.send(`notify`, `Could not read that file: ${err.message}`)
    return
  }

  let added = Presets.merge(Presets.clean_list(data))
  Win.push_state()
  Win.send(`notify`, added.length ? `Imported ${added.length} preset(s)` : `No presets found in that file`)
}

// Forget global history
Commands.history_clear = () => {
  History.clear()
  Win.send(`notify`, `History cleared`)
}

// Run a change to the permission list, then tell the UI. Returns the change's result.
Commands.permission_change = (fn) => {
  let result = fn()
  Win.push_state()
  return result !== false
}

// Run a preset change, then tell the UI
Commands.preset_change = (fn) => {
  fn()
  Win.push_state()
}

// Load what the user typed in the URL bar into the focused tile. A local host typed
// without a scheme gets https first and http if that fails.
Commands.navigate = (text) => {
  let value = String(text)
  let url = Navigation.check_url(value, Settings.data.searchpage)
  let id = Spaces.current().focused_tile
  let fallback = Navigation.http_fallback(value, url)

  if (fallback) {
    Views.fallback.set(id, fallback)
  }
  else {
    Views.fallback.delete(id)
  }

  if (url && Views.load(id, url)) {
    Views.focus(id)
  }
}

// Load an exact URL (from history) into the focused tile
Commands.open_url = (url) => {
  let id = Spaces.current().focused_tile

  if (Views.load(id, String(url))) {
    Views.focus(id)
  }
}

// Show a tile in another place: switch to its space and focus it
Commands.go_to_tile = (space_id, tile_id) => {
  let space = Spaces.get(space_id)

  if (!space || !space.tiles.some((tile) => tile.id === tile_id)) {
    return
  }

  space.focused_tile = tile_id

  // A maximized space shows the tile that was picked
  if (Spaces.maximized(space)) {
    space.maximized = tile_id
  }

  if (space === Spaces.current()) {
    Win.relayout()
    Views.show_current()
    Views.focus(tile_id)
    Win.push_state()
  }
  else {
    Spaces.switch(space_id)
  }
}
