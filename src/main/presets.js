// Presets: named snapshots of a space, stored in presets.json
import { Model } from './model.js'
import { Storage } from './storage.js'

export const Presets = {}
Presets.list = []
Presets.version = 1

// Load presets, dropping any that are broken
Presets.load = () => {
  let data = Storage.load(`presets`, { version: Presets.version, presets: [] })
  Presets.list = []

  for (let preset of data.presets) {
    if (preset && typeof preset.name === `string` && preset.name && Model.valid_snapshot(preset.space)) {
      Presets.list.push({
        name: preset.name,
        autostart: Boolean(preset.autostart),
        autostart_order: Number(preset.autostart_order) || 0,
        autoupdate: Boolean(preset.autoupdate),
        space: preset.space,
      })
    }
  }
}

// Save presets to disk
Presets.save = () => {
  Storage.save(`presets`, { version: Presets.version, presets: Presets.list })
}

// Find a preset by name
Presets.get = (name) => {
  return Presets.list.find((preset) => preset.name === name)
}

// Save a space as a preset, replacing one with the same name
Presets.store = (name, space, flags = {}) => {
  let old = Presets.get(name)

  let preset = {
    name,
    autostart: Boolean(flags.autostart),
    autostart_order: old ? old.autostart_order : 0,
    autoupdate: Boolean(flags.autoupdate),
    space: Model.snapshot(space),
  }

  if (preset.autostart && !(old && old.autostart)) {
    preset.autostart_order = Presets.next_order()
  }

  if (old) {
    Presets.list[Presets.list.indexOf(old)] = preset
  }
  else {
    Presets.list.push(preset)
  }

  Presets.save()
  return preset
}

// Save the current state of a space into its preset
Presets.update = (name, space) => {
  let preset = Presets.get(name)

  if (preset) {
    preset.space = Model.snapshot(space)
    Presets.save()
  }
}

// Rename a preset. Returns false if the new name is taken.
Presets.rename = (old_name, new_name) => {
  let preset = Presets.get(old_name)

  if (!preset || !new_name || Presets.get(new_name)) {
    return false
  }

  preset.name = new_name
  Presets.save()
  return true
}

// Delete a preset
Presets.remove = (name) => {
  Presets.list = Presets.list.filter((preset) => preset.name !== name)
  Presets.save()
}

// Turn autostart or autoupdate on or off. New autostart presets start last.
Presets.set_flag = (name, key, value) => {
  let preset = Presets.get(name)

  if (!preset || (key !== `autostart` && key !== `autoupdate`)) {
    return
  }

  if (key === `autostart` && value && !preset.autostart) {
    preset.autostart_order = Presets.next_order()
  }

  preset[key] = Boolean(value)
  Presets.save()
}

// The order number after the last autostart preset
Presets.next_order = () => {
  let orders = Presets.list.filter((p) => p.autostart).map((p) => p.autostart_order)
  return orders.length ? Math.max(...orders) + 1 : 0
}

// Autostart presets in start order
Presets.autostart_list = () => {
  return Presets.list.filter((p) => p.autostart).sort((a, b) => a.autostart_order - b.autostart_order)
}

// Move an autostart preset earlier (-1) or later (1) in the start order
Presets.move_autostart = (name, dir) => {
  let list = Presets.autostart_list()
  let i = list.findIndex((p) => p.name === name)
  let j = i + dir

  if (i < 0 || j < 0 || j >= list.length) {
    return
  }

  let [item] = list.splice(i, 1)
  list.splice(j, 0, item)

  for (let [order, preset] of list.entries()) {
    preset.autostart_order = order
  }

  Presets.save()
}

// What the UI needs to list presets
Presets.ui_list = () => {
  return Presets.list.map((p) => ({
    name: p.name,
    autostart: p.autostart,
    autostart_order: p.autostart_order,
    autoupdate: p.autoupdate,
    tiles: p.space.tiles.length,
  }))
}
