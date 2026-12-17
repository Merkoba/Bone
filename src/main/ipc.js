// IPC with the UI view. Only the UI view's main frame is trusted.
import { app, ipcMain } from 'electron'
import { Commands } from './commands.js'
import { History } from './history.js'
import { Layout } from './layout.js'
import { Permissions } from './permissions.js'
import { Pins } from './pins.js'
import { Remote } from './remote.js'
import { Spaces } from './spaces.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Ipc = {}
Ipc.max_suggestions = 8
Ipc.max_recent = 100

// Messages that are about the UI itself, not user commands
Ipc.handlers = {
  overlay_open: () => Win.raise(`overlay`),
  overlay_closed: () => Win.lower(`overlay`),
  // Focus stays where it is when these end: the user picked where it goes
  url_focus: () => Win.raise(`url`),
  url_blur: () => Win.lower(`url`, false),
  hover_start: () => Win.raise(`hover`),
  hover_end: () => Win.lower(`hover`, false),
  drag_start: () => Win.raise(`drag`),
  drag_end: () => Win.lower(`drag`),
  splash_done: () => Win.lower(`splash`),
  ui_ready: () => Win.relayout(),
}

// Requests that return a value
Ipc.invokes = {
  get_info: () => {
    let layouts = Layout.names.map((name) => ({ name, tree: Layout.builtin(name) }))

    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      platform: process.platform,
      layouts,
      max_tiles: Layout.max_tiles,
      downloads_dir: app.getPath(`downloads`),
    }
  },
  normalize_layout: (tree) => Layout.normalize(tree),
  set_tile_option: (args) => Views.set_option(args.id, args.key, args.value),
  pin_here: (id) => Ipc.pin_here(String(id || ``)),
  set_setting: (args) => Commands.set_setting(args.key, args.value),
  permission_add: (args) => Commands.permission_change(() => Permissions.add(args.origin, args.permission)),
  permission_remove: (args) => Commands.permission_change(() => Permissions.remove(args.origin, args.permission)),
  suggest: (text) => History.search(History.items, String(text || ``), Ipc.max_suggestions),
  recent: (text) => History.search(History.items, String(text || ``), Ipc.max_recent),
  tile_history: () => Views.history_entries(),
  find_open: (url) => Ipc.find_open(String(url || ``)),
  remote_info: () => Remote.info(),
}

// Pin a tile to where it is scrolled now. Returns the position, or null if it could not be read.
Ipc.pin_here = async (id) => {
  let position = await Pins.position(id)
  return position && Views.set_option(id, `pin`, position) ? position : null
}

// Find a tile, other than the focused one, that shows this URL
Ipc.find_open = (url) => {
  let focused = Spaces.current().focused_tile

  for (let [i, space] of Spaces.list.entries()) {
    for (let [j, tile] of Spaces.ordered_tiles(space).entries()) {
      if (tile.url === url && tile.id !== focused) {
        let label = space.preset_name || `${i + 1}`
        return { space: space.id, tile: tile.id, num: j + 1, label, current: space === Spaces.current() }
      }
    }
  }

  return null
}

// True if the message comes from the UI view's main frame
Ipc.trusted = (event) => {
  let wc = Win.ui && Win.ui.webContents
  return Boolean(wc) && event.sender === wc && event.senderFrame === wc.mainFrame
}

// Listen for messages from the UI view
Ipc.init = () => {
  ipcMain.on(`send`, (event, name, args) => {
    if (!Ipc.trusted(event)) {
      return
    }

    if (Ipc.handlers[name]) {
      Ipc.handlers[name](args)
    }
    else {
      Commands.run(name, args)
    }
  })

  ipcMain.handle(`invoke`, (event, name, args) => {
    if (!Ipc.trusted(event) || !Ipc.invokes[name]) {
      throw new Error(`Not allowed: ${name}`)
    }

    return Ipc.invokes[name](args)
  })
}
