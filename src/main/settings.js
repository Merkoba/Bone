// User settings, stored in settings.json
import { Navigation } from './navigation.js'
import { Schedule } from './schedule.js'
import { Storage } from './storage.js'

export const Settings = {}
Settings.data = null

Settings.defaults = {
  version: 1,
  theme: `#31343e`,
  auto_hide_panel: false,
  ghost_tiles: true,
  resize_handle_size: 8,
  wrap_on_tile_cycle: true,
  wrap_on_space_cycle: true,
  startpage: `https://www.wikipedia.org`,
  searchpage: `https://4get.ca/web?s=%s`,
  zoom_step: 0.1,
  keep_awake: false,
  rotate_seconds: 0,
  suspend_minutes: 0,
  schedule: [],
  adblock: `full`,
  remote_enabled: false,
  remote_lan: false,
  remote_port: 7457,
  remote_token: ``,
  shortcuts: {},
  permissions: {},
  download_locations: [],
}

// Settings the settings popup edits; Reset puts only these back to their defaults
Settings.editable = [
  `theme`, `auto_hide_panel`, `ghost_tiles`, `resize_handle_size`, `wrap_on_tile_cycle`,
  `wrap_on_space_cycle`, `startpage`, `searchpage`, `zoom_step`, `keep_awake`, `rotate_seconds`,
  `suspend_minutes`, `schedule`, `adblock`, `remote_enabled`, `remote_lan`, `remote_port`,
]

// Load settings and write them back, so the file always lists every key
Settings.load = () => {
  Settings.data = Storage.load(`settings`, Settings.defaults)
  Storage.save(`settings`, Settings.data)
}

// Change one setting and save
Settings.set = (key, value) => {
  Settings.data[key] = value
  Storage.save(`settings`, Settings.data)
}

// Check a value from the settings popup. Returns the cleaned value, or undefined if
// the key is not editable or the value is not acceptable. Pure.
Settings.clean = (key, value) => {
  let bool = (v) => (typeof v === `boolean` ? v : undefined)

  let checks = {
    theme: (v) => (typeof v === `string` && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined),
    auto_hide_panel: bool,
    ghost_tiles: bool,
    wrap_on_tile_cycle: bool,
    wrap_on_space_cycle: bool,
    resize_handle_size: (v) => (Number.isInteger(v) && v >= 1 && v <= 40 ? v : undefined),
    zoom_step: (v) => (typeof v === `number` && v >= 0.01 && v <= 1 ? Math.round(v * 100) / 100 : undefined),
    startpage: (v) => (typeof v === `string` && Navigation.is_allowed(v.trim()) ? v.trim() : undefined),
    searchpage: (v) => (typeof v === `string` && /^https?:\/\/\S+$/.test(v.trim()) ? v.trim() : undefined),
    keep_awake: bool,
    // Off, or every 5 seconds to once a day
    rotate_seconds: (v) => (Number.isInteger(v) && (v === 0 || (v >= 5 && v <= 86400)) ? v : undefined),
    // Off, or after 1 minute to a week
    suspend_minutes: (v) => (Number.isInteger(v) && v >= 0 && v <= 10080 ? v : undefined),
    // Times of day to show a preset
    schedule: (v) => Schedule.clean(v),
    adblock: (v) => ([`full`, `network`, `off`].includes(v) ? v : undefined),
    remote_enabled: bool,
    remote_lan: bool,
    // Unprivileged ports only, so Bone never needs to run as root
    remote_port: (v) => (Number.isInteger(v) && v >= 1024 && v <= 65535 ? v : undefined),
  }

  return checks[key] ? checks[key](value) : undefined
}

// Put the editable settings back to their defaults
Settings.reset = () => {
  for (let key of Settings.editable) {
    Settings.data[key] = structuredClone(Settings.defaults[key])
  }

  Storage.save(`settings`, Settings.data)
}
