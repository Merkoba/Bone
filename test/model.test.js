import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Layout } from '../src/main/layout.js'
import { Model } from '../src/main/model.js'
import { Presets } from '../src/main/presets.js'
import { Storage } from '../src/main/storage.js'

// Make a space with a built-in layout and one URL per tile
const make_space = (name, urls) => {
  let tiles = urls.map((url) => Model.make_tile(url))
  let layout = Layout.assign(Layout.builtin(name), tiles.map((t) => t.id))
  return { id: Model.make_id(), layout, tiles, focused_tile: tiles[1].id, preset_name: ``, keep_alive: false }
}

test(`a snapshot has no ids and survives a round trip`, () => {
  let space = make_space(`1_left_2_right`, [`https://a`, `https://b`, `https://c`])
  space.tiles[2].zoom = 1.3
  space.layout.items[0].size = 1.4
  let snap = Model.snapshot(space)
  assert.deepEqual(Layout.tile_ids(snap.layout), [0, 1, 2])
  assert.equal(snap.focused, 1)
  assert.ok(Model.valid_snapshot(snap))

  let copy = Model.from_snapshot(snap, `news`)
  assert.equal(copy.preset_name, `news`)
  assert.notEqual(copy.id, space.id)
  assert.notEqual(copy.tiles[0].id, space.tiles[0].id)
  assert.deepEqual(Model.snapshot(copy), snap)
  assert.equal(copy.focused_tile, copy.tiles[1].id)
  assert.ok(Model.valid_space(copy))
})

test(`snapshots of the same arrangement are equal, so autoupdate can compare them`, () => {
  let space = make_space(`2_column`, [`https://a`, `https://b`])
  let copy = Model.from_snapshot(Model.snapshot(space))
  assert.equal(JSON.stringify(Model.snapshot(space)), JSON.stringify(Model.snapshot(copy)))
  copy.tiles[0].url = `https://changed`
  assert.notEqual(JSON.stringify(Model.snapshot(space)), JSON.stringify(Model.snapshot(copy)))
})

test(`snapshots follow layout order, not tile array order`, () => {
  let space = make_space(`2_column`, [`https://a`, `https://b`])
  space.tiles.reverse()
  assert.deepEqual(Model.snapshot(space).tiles.map((t) => t.url), [`https://a`, `https://b`])
})

test(`broken saved data is rejected`, () => {
  let space = make_space(`2_row`, [`https://a`, `https://b`])
  assert.ok(Model.valid_space(space))
  assert.ok(!Model.valid_space({ ...space, tiles: space.tiles.slice(1) }))
  assert.ok(!Model.valid_space({ ...space, layout: { mode: `diagonal`, size: 1, items: [] } }))
  assert.ok(!Model.valid_space({ ...space, tiles: [space.tiles[0], { ...space.tiles[1], zoom: -1 }] }))
  assert.ok(!Model.valid_space(null))

  let snap = Model.snapshot(space)
  assert.ok(!Model.valid_snapshot({ ...snap, tiles: [] }))
  assert.ok(!Model.valid_snapshot({ ...snap, layout: Layout.assign(snap.layout, [0, 0]) }))
})

test(`normalize fills in missing fields and fixes the focused tile`, () => {
  let space = make_space(`2_row`, [`https://a`, `https://b`])
  delete space.preset_name
  space.focused_tile = `gone`
  let fixed = Model.normalize_space(space)
  assert.equal(fixed.preset_name, ``)
  assert.equal(fixed.focused_tile, space.tiles[0].id)
  assert.equal(fixed.keep_alive, false)
})

beforeEach(() => {
  Storage.dir = fs.mkdtempSync(path.join(os.tmpdir(), `bone-presets-`))
  Presets.list = []
})

afterEach(() => {
  Storage.flush()
  fs.rmSync(Storage.dir, { recursive: true, force: true })
})

test(`presets store, rename, reorder autostart and reload`, () => {
  let space = make_space(`2_column`, [`https://a`, `https://b`])
  Presets.store(`one`, space, { autostart: true })
  Presets.store(`two`, space, { autostart: true, autoupdate: true })
  Presets.store(`three`, space, {})
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`one`, `two`])

  Presets.move_autostart(`two`, -1)
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`two`, `one`])
  assert.equal(Presets.rename(`three`, `one`), false)
  assert.equal(Presets.rename(`three`, `four`), true)
  Presets.set_flag(`four`, `autostart`, true)
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`two`, `one`, `four`])

  Storage.flush()
  Presets.list = []
  Presets.load()
  assert.deepEqual(Presets.list.map((p) => p.name), [`one`, `two`, `four`])
  assert.equal(Presets.get(`two`).autoupdate, true)
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`two`, `one`, `four`])
})

test(`replacing a preset keeps its place in the autostart order`, () => {
  let space = make_space(`2_column`, [`https://a`, `https://b`])
  Presets.store(`one`, space, { autostart: true })
  Presets.store(`two`, space, { autostart: true })
  Presets.store(`one`, space, { autostart: true })
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`one`, `two`])
})

test(`imported presets are added without replacing any, and do not autostart`, () => {
  let space = make_space(`2_column`, [`https://a`, `https://b`])
  Presets.store(`news`, space, { autostart: true })
  let file = JSON.parse(JSON.stringify(Presets.export_data()))
  file.presets.push({ name: `bad`, space: { layout: null, tiles: [] } }, { name: `  `, space: file.presets[0].space })

  let incoming = Presets.clean_list(file)
  assert.deepEqual(incoming.map((p) => p.name), [`news`])
  assert.deepEqual(Presets.merge(incoming), [`news (2)`])
  assert.deepEqual(Presets.merge(incoming), [`news (3)`])
  assert.equal(Presets.get(`news (2)`).autostart, false)
  assert.deepEqual(Presets.autostart_list().map((p) => p.name), [`news`])
  assert.deepEqual(Presets.clean_list(null), [])
  assert.deepEqual(Presets.clean_list({ presets: `x` }), [])
})

test(`broken presets are dropped on load`, () => {
  let good = { name: `good`, space: Model.snapshot(make_space(`2_row`, [`https://a`, `https://b`])) }
  let bad = { name: `bad`, space: { layout: null, tiles: [] } }
  fs.writeFileSync(Storage.file(`presets`), JSON.stringify({ version: 1, presets: [good, bad, null] }))
  Presets.load()
  assert.deepEqual(Presets.list.map((p) => p.name), [`good`])
})
