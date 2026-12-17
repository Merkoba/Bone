// Space and tile objects, snapshots for presets, and validation of loaded data.
// Pure functions, no Electron, so they can be tested.
import crypto from 'node:crypto'
import { Layout } from './layout.js'

export const Model = {}

// Make a short random id
Model.make_id = () => {
  return crypto.randomUUID().slice(0, 8)
}

// Per-tile options and their defaults. Saved in the session and in presets.
Model.tile_defaults = { zoom: 1, muted: false, refresh_seconds: 0, css: ``, partition: ``, dark: false, pin: null, pin_selector: `` }
Model.max_css = 20000
Model.max_selector = 500
Model.max_scroll = 10000000

// Check one tile option. Returns the cleaned value, or undefined if it is not acceptable.
Model.clean_option = (key, value) => {
  let checks = {
    zoom: (v) => (typeof v === `number` && v >= 0.25 && v <= 5 ? v : undefined),
    muted: (v) => (typeof v === `boolean` ? v : undefined),
    // Off, or at least every 10 seconds and at most once a day
    refresh_seconds: (v) => (Number.isInteger(v) && (v === 0 || (v >= 10 && v <= 86400)) ? v : undefined),
    css: (v) => (typeof v === `string` && v.length <= Model.max_css ? v : undefined),
    // Empty means the shared login; otherwise a short name for a separate one
    partition: (v) => (typeof v === `string` && /^[a-z0-9_-]{0,32}$/.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : undefined),
    dark: (v) => (typeof v === `boolean` ? v : undefined),
    // A scroll position to go back to after every load, or null for none
    pin: (v) => (v === null ? null : Model.clean_pin(v)),
    // An element to scroll into view after every load; wins over the position
    pin_selector: (v) => (typeof v === `string` && v.length <= Model.max_selector ? v.trim() : undefined),
  }

  return checks[key] ? checks[key](value) : undefined
}

// Check a pinned scroll position: {x, y} in whole page pixels
Model.clean_pin = (value) => {
  if (!value || typeof value !== `object`) {
    return undefined
  }

  let good = (n) => Number.isInteger(n) && n >= 0 && n <= Model.max_scroll
  return good(value.x) && good(value.y) ? { x: value.x, y: value.y } : undefined
}

// The options of a tile, with defaults for anything missing or broken
Model.tile_options = (tile) => {
  let options = {}

  for (let [key, fallback] of Object.entries(Model.tile_defaults)) {
    let value = tile ? Model.clean_option(key, tile[key]) : undefined
    options[key] = value === undefined ? fallback : value
  }

  return options
}

// Make a tile object, copying options from `from` (another tile or a snapshot tile)
Model.make_tile = (url, from = {}) => {
  return { id: Model.make_id(), url, title: ``, ...Model.tile_options(from) }
}

// Make a space with a single tile on `url`
Model.make_space = (url) => {
  let tile = Model.make_tile(url)

  return {
    id: Model.make_id(),
    layout: Layout.assign(Layout.builtin(`single`), [tile.id]),
    tiles: [tile],
    focused_tile: tile.id,
    preset_name: ``,
    keep_alive: false,
  }
}

// A space without ids: tiles in layout order, and leaves that point at tile indexes.
// Two snapshots of the same arrangement are equal, so autoupdate can compare them.
Model.snapshot = (space) => {
  let ids = Layout.tile_ids(space.layout)
  let by_id = new Map(space.tiles.map((tile) => [tile.id, tile]))
  let tiles = ids.map((id) => ({ url: by_id.get(id).url, ...Model.tile_options(by_id.get(id)) }))
  let layout = Layout.assign(space.layout, ids.map((id, i) => i))
  return { layout, tiles, focused: Math.max(0, ids.indexOf(space.focused_tile)), keep_alive: Boolean(space.keep_alive) }
}

// Build a new space, with new ids, from a snapshot
Model.from_snapshot = (snapshot, preset_name = ``) => {
  let tiles = snapshot.tiles.map((tile) => Model.make_tile(tile.url, tile))
  let layout = Layout.assign(snapshot.layout, tiles.map((tile) => tile.id))
  let focused = tiles[snapshot.focused] || tiles[0]

  return {
    id: Model.make_id(),
    layout,
    tiles,
    focused_tile: focused.id,
    preset_name,
    keep_alive: Boolean(snapshot.keep_alive),
  }
}

// True if a layout tree is well formed: containers have a mode and at least one item,
// and every node has a positive size
Model.valid_layout = (node) => {
  if (!node || typeof node !== `object` || !(node.size > 0)) {
    return false
  }

  if (node.items === undefined) {
    return `tile` in node
  }

  if (node.mode !== `horizontal` && node.mode !== `vertical`) {
    return false
  }

  return Array.isArray(node.items) && node.items.length > 0 && node.items.every(Model.valid_layout)
}

// True if a tile has what is needed to load it
Model.valid_tile = (tile) => {
  return Boolean(tile) && typeof tile.url === `string` && typeof tile.zoom === `number` && tile.zoom > 0
}

// True if a snapshot can be turned into a space
Model.valid_snapshot = (snapshot) => {
  if (!snapshot || !Model.valid_layout(snapshot.layout) || !Array.isArray(snapshot.tiles)) {
    return false
  }

  let indexes = Layout.tile_ids(snapshot.layout)
  let count = snapshot.tiles.length

  if (count === 0 || count > Layout.max_tiles || indexes.length !== count) {
    return false
  }

  // Every tile index is used exactly once
  let sorted = [...indexes].sort((a, b) => a - b)
  return sorted.every((value, i) => value === i) && snapshot.tiles.every(Model.valid_tile)
}

// True if a saved space can be restored: its layout and its tiles refer to the same ids
Model.valid_space = (space) => {
  if (!space || typeof space.id !== `string` || !Model.valid_layout(space.layout) || !Array.isArray(space.tiles)) {
    return false
  }

  let ids = Layout.tile_ids(space.layout)
  let tile_ids = space.tiles.map((tile) => tile.id)

  if (ids.length === 0 || ids.length > Layout.max_tiles || ids.length !== tile_ids.length) {
    return false
  }

  let set = new Set(tile_ids)
  return set.size === tile_ids.length && ids.every((id) => set.has(id)) && space.tiles.every(Model.valid_tile)
}

// Fill in fields a saved space may lack, and make sure the focused tile exists
Model.normalize_space = (space) => {
  let ids = space.tiles.map((tile) => tile.id)

  return {
    id: space.id,
    layout: space.layout,
    tiles: space.tiles.map((tile) => ({ id: tile.id, url: tile.url, title: tile.title || ``, ...Model.tile_options(tile) })),
    focused_tile: ids.includes(space.focused_tile) ? space.focused_tile : ids[0],
    preset_name: typeof space.preset_name === `string` ? space.preset_name : ``,
    keep_alive: Boolean(space.keep_alive),
  }
}
