// Spaces (workspaces) and their tiles. Every change ends in Win.push_state, which also
// saves the session and updates presets that have autoupdate on.
import { Layout } from './layout.js'
import { Model } from './model.js'
import { Presets } from './presets.js'
import { Schedule } from './schedule.js'
import { Settings } from './settings.js'
import { Storage } from './storage.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Spaces = {}
Spaces.list = []
Spaces.index = 0
Spaces.session_version = 1

// Build the starting spaces: the preset named on the command line, else autostart presets,
// else the last session, else a new space
Spaces.init = (preset_name = ``) => {
  let chosen = preset_name && Presets.get(preset_name)

  if (chosen) {
    Spaces.list = [Model.from_snapshot(chosen.space, chosen.name)]
    Spaces.index = 0
    return
  }

  if (preset_name) {
    console.info(`No preset named "${preset_name}"`)
  }

  let autostart = Presets.autostart_list()

  if (autostart.length > 0) {
    Spaces.list = autostart.map((preset) => Model.from_snapshot(preset.space, preset.name))
    Spaces.index = 0
    return
  }

  let session = Storage.load(`session`, { version: Spaces.session_version, index: 0, spaces: [] })
  let spaces = session.spaces.filter(Model.valid_space).map(Model.normalize_space)

  // Forget links to presets that were deleted
  for (let space of spaces) {
    if (space.preset_name && !Presets.get(space.preset_name)) {
      space.preset_name = ``
    }
  }

  Spaces.list = spaces.length ? spaces : [Spaces.make()]
  Spaces.index = Math.min(Math.max(0, session.index), Spaces.list.length - 1)
}

// Make a new space on the start page
Spaces.make = () => {
  return Model.make_space(Settings.data.startpage)
}

// The space on screen
Spaces.current = () => {
  return Spaces.list[Spaces.index]
}

// Find a space by id
Spaces.get = (id) => {
  return Spaces.list.find((space) => space.id === id)
}

// Find a tile by id in the current space
Spaces.tile = (id) => {
  return Spaces.current().tiles.find((tile) => tile.id === id)
}

// Find a tile by id in any space: {space, tile}, or null
Spaces.find = (id) => {
  for (let space of Spaces.list) {
    let tile = space.tiles.find((t) => t.id === id)

    if (tile) {
      return { space, tile }
    }
  }

  return null
}

// The focused tile of the current space
Spaces.focused = () => {
  return Spaces.tile(Spaces.current().focused_tile)
}

// The tile that fills a space for now, or `` when the layout shows every tile.
// Not saved in presets or the session: a restart shows the whole layout again.
Spaces.maximized = (space = Spaces.current()) => {
  let id = space.maximized || ``
  return id && space.tiles.some((tile) => tile.id === id) ? id : ``
}

// Let the focused tile fill the current space, or show the whole layout again
Spaces.toggle_maximize = () => {
  let space = Spaces.current()
  Spaces.set_maximized(space, Spaces.maximized(space) ? `` : space.focused_tile)
}

// Maximize a tile of any space (empty id restores the layout). The tile is focused too,
// so it is what the panel works on.
Spaces.set_maximized = (space, id) => {
  if (id && !space.tiles.some((tile) => tile.id === id)) {
    return
  }

  space.maximized = id

  if (id) {
    space.focused_tile = id
  }

  if (space !== Spaces.current()) {
    Win.push_state()
    return
  }

  Win.relayout()
  Views.show_current()
  Views.focus(space.focused_tile)
}

// Tiles of a space in layout order
Spaces.ordered_tiles = (space = Spaces.current()) => {
  let by_id = new Map(space.tiles.map((tile) => [tile.id, tile]))
  return Layout.tile_ids(space.layout).map((id) => by_id.get(id)).filter(Boolean)
}

// Bring the views in line with the spaces and show the current one, loading its pages
// again if they were suspended
Spaces.apply = () => {
  Views.wake(Spaces.current())
  Views.sync()
  Win.relayout()
  Views.show_current()
  Views.focus(Spaces.current().focused_tile)
}

// Save the session, and save spaces back into presets that have autoupdate on.
// Called after every state change; the writes are debounced by Storage.
Spaces.persist = () => {
  Storage.save(`session`, { version: Spaces.session_version, index: Spaces.index, spaces: Spaces.list })

  for (let space of Spaces.list) {
    let preset = space.preset_name && Presets.get(space.preset_name)

    if (!preset || !preset.autoupdate) {
      continue
    }

    let snapshot = Model.snapshot(space)

    if (JSON.stringify(snapshot) !== JSON.stringify(preset.space)) {
      preset.space = snapshot
      Presets.save()
    }
  }
}

// Show the space at an index
Spaces.go = (index) => {
  if (index < 0 || index >= Spaces.list.length || index === Spaces.index) {
    return
  }

  Spaces.index = index
  Spaces.apply()
}

// Show a space by id
Spaces.switch = (id) => {
  Spaces.go(Spaces.list.findIndex((space) => space.id === id))
}

// Show the next or previous space
Spaces.cycle = (dir) => {
  let next = Spaces.index + dir
  let count = Spaces.list.length

  if (next < 0 || next >= count) {
    if (!Settings.data.wrap_on_space_cycle) {
      return
    }

    next = (next + count) % count
  }

  Spaces.go(next)
}

// Add a space at the end and show it
Spaces.add = (space) => {
  Spaces.list.push(space)
  Spaces.index = Spaces.list.length - 1
  Spaces.apply()
}

// Open a new space on the start page
Spaces.new_space = () => {
  Spaces.add(Spaces.make())
}

// Open a copy of the current space next to it. The copy is not linked to the preset,
// so two spaces never autoupdate the same preset.
Spaces.duplicate = () => {
  let copy = Model.from_snapshot(Model.snapshot(Spaces.current()))
  Spaces.list.splice(Spaces.index + 1, 0, copy)
  Spaces.index += 1
  Spaces.apply()
}

// Close spaces relative to one: `this`, `left`, `right`, `others` or `all`
Spaces.close = (id, which = `this`) => {
  let i = Spaces.list.findIndex((space) => space.id === id)

  if (i < 0) {
    return
  }

  let pick = {
    this: (space, j) => j === i,
    left: (space, j) => j < i,
    right: (space, j) => j > i,
    others: (space, j) => j !== i,
    all: () => true,
  }[which]

  if (!pick) {
    return
  }

  let closing = new Set(Spaces.list.filter(pick).map((space) => space.id))
  Spaces.remove(closing)
}

// Remove a set of space ids. If the current space goes, show its nearest neighbour,
// preferring the left one. If no space is left, open a new one.
Spaces.remove = (ids) => {
  if (ids.size === 0) {
    return
  }

  let current = Spaces.current()
  let keep = Spaces.list.filter((space) => !ids.has(space.id))
  let next = current

  if (ids.has(current.id)) {
    let left = Spaces.list.slice(0, Spaces.index).reverse().find((space) => !ids.has(space.id))
    let right = Spaces.list.slice(Spaces.index + 1).find((space) => !ids.has(space.id))
    next = left || right
  }

  if (keep.length === 0) {
    next = Spaces.make()
    keep = [next]
  }

  Spaces.list = keep
  Spaces.index = keep.indexOf(next)
  Spaces.apply()
}

// Move a space one place left (-1) or right (1)
Spaces.move = (id, dir) => {
  let i = Spaces.list.findIndex((space) => space.id === id)
  let j = i + dir

  if (i < 0 || j < 0 || j >= Spaces.list.length) {
    return
  }

  let current = Spaces.current()
  let [space] = Spaces.list.splice(i, 1)
  Spaces.list.splice(j, 0, space)
  Spaces.index = Spaces.list.indexOf(current)
  Win.push_state()
}

// Replace the current layout with a built-in one
Spaces.set_layout = (name) => {
  let tree = Layout.builtin(name)

  if (tree) {
    Spaces.apply_tree(tree)
  }
}

// Replace the current layout with a tree from the layout creator, tidied and with
// equal sizes. Returns false if the tree is not usable.
Spaces.apply_custom = (input) => {
  let tree = Layout.normalize(input)

  if (!tree || !Model.valid_layout(tree)) {
    return false
  }

  let count = Layout.leaves(tree).length

  if (count < 1 || count > Layout.max_tiles) {
    return false
  }

  Spaces.apply_tree(Layout.reset_sizes(tree))
  return true
}

// Replace the current layout with a tree. Existing tiles keep their order and pages;
// extra leaves get new tiles on the start page, and tiles that no longer fit close.
Spaces.apply_tree = (tree) => {
  let space = Spaces.current()
  let count = Layout.leaves(tree).length
  let tiles = Spaces.ordered_tiles().slice(0, count)

  while (tiles.length < count) {
    tiles.push(Model.make_tile(Settings.data.startpage))
  }

  space.tiles = tiles
  space.layout = Layout.assign(tree, tiles.map((tile) => tile.id))
  space.maximized = ``

  if (!Spaces.tile(space.focused_tile)) {
    space.focused_tile = tiles[0].id
  }

  Spaces.apply()
}

// Mark a tile of the current space as focused (called from the view's focus event)
Spaces.set_focused = (id) => {
  let space = Spaces.current()

  if (!Spaces.tile(id) || space.focused_tile === id) {
    return
  }

  space.focused_tile = id
  Win.push_state()
}

// Focus the next or previous tile in layout order
Spaces.cycle_tile = (dir) => {
  let ids = Layout.tile_ids(Spaces.current().layout)
  let i = ids.indexOf(Spaces.current().focused_tile)
  let next = i + dir

  if (next < 0 || next >= ids.length) {
    if (!Settings.data.wrap_on_tile_cycle) {
      return
    }

    next = (next + ids.length) % ids.length
  }

  // While a tile is maximized, cycling shows the next tile maximized
  if (Spaces.maximized()) {
    Spaces.set_maximized(Spaces.current(), ids[next])
    return
  }

  Spaces.current().focused_tile = ids[next]
  Views.focus(ids[next])
  Win.push_state()
}

// Swap the places of two tiles
Spaces.swap = (a, b) => {
  let space = Spaces.current()

  if (!Spaces.tile(a) || !Spaces.tile(b) || a === b) {
    return
  }

  space.layout = Layout.swap(space.layout, a, b)
  Win.relayout()
}

// Move a resize handle by `delta` px
Spaces.resize = (handle_id, delta) => {
  let handle = Win.rects.handles.find((h) => h.id === handle_id)

  if (!handle || !delta) {
    return
  }

  let space = Spaces.current()
  space.layout = Layout.resize(space.layout, handle, delta)
  Win.relayout()
}

// Give the two items next to a handle equal sizes
Spaces.reset_handle = (handle_id) => {
  let handle = Win.rects.handles.find((h) => h.id === handle_id)

  if (!handle) {
    return
  }

  let space = Spaces.current()
  space.layout = Layout.reset_handle(space.layout, handle)
  Win.relayout()
}

// Show a space by its number (1 based) or its preset name. Returns false if none matches.
Spaces.show = (value) => {
  let space = Spaces.resolve(value)

  if (!space) {
    return false
  }

  Spaces.go(Spaces.list.indexOf(space))
  return true
}

// Find a space by its number (1 based) or its preset's name
Spaces.resolve = (value) => {
  let text = String(value)
  let num = /^\d+$/.test(text) ? parseInt(text) : 0
  let index = num ? num - 1 : Spaces.list.findIndex((space) => space.preset_name === text)
  return Spaces.list[index] || null
}

// Show a preset: switch to a space that already uses it, or open it in a new space
Spaces.show_preset = (name) => {
  let index = Spaces.list.findIndex((space) => space.preset_name === name)

  if (index >= 0) {
    Spaces.go(index)
    return true
  }

  if (!Presets.get(name)) {
    return false
  }

  Spaces.open_preset(name, true)
  return true
}

// Keep the current space's pages loaded while it is in the background, or not
Spaces.set_keep_alive = (value) => {
  Spaces.current().keep_alive = Boolean(value)
  Win.push_state()
}

// Open a preset in the current space or in a new one
Spaces.open_preset = (name, new_space) => {
  let preset = Presets.get(name)

  if (!preset) {
    return
  }

  let space = Model.from_snapshot(preset.space, name)

  if (new_space) {
    Spaces.add(space)
    return
  }

  Spaces.list[Spaces.index] = space
  Spaces.apply()
}

// Save the current space as a preset and link the space to it
Spaces.save_preset = (args) => {
  let name = String(args.name || ``).trim()

  if (!name) {
    return
  }

  let space = Spaces.current()
  Presets.store(name, space, args)
  space.preset_name = name
  Win.push_state()
  Win.send(`notify`, `Saved preset “${name}”`)
}

// Save the current space into the preset it is linked to
Spaces.update_preset = () => {
  let space = Spaces.current()

  if (space.preset_name) {
    Presets.update(space.preset_name, space)
    Win.push_state()
    Win.send(`notify`, `Updated preset “${space.preset_name}”`)
  }
}

// Rename a preset and every space linked to it
Spaces.rename_preset = (old_name, new_name) => {
  let name = String(new_name || ``).trim()

  if (!Presets.rename(old_name, name)) {
    return
  }

  for (let space of Spaces.list) {
    if (space.preset_name === old_name) {
      space.preset_name = name
    }
  }

  // Schedule rules follow the preset to its new name
  let rules = Schedule.clean(Settings.data.schedule)

  if (rules) {
    Settings.set(`schedule`, Schedule.rename(rules, old_name, name))
  }

  Win.push_state()
  Win.send(`notify`, `Renamed preset to “${name}”`)
}

// Delete a preset and unlink the spaces that used it
Spaces.delete_preset = (name) => {
  Presets.remove(name)

  for (let space of Spaces.list) {
    if (space.preset_name === name) {
      space.preset_name = ``
    }
  }

  Win.push_state()
  Win.send(`notify`, `Deleted preset “${name}”`)
}
