import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Layout } from '../src/main/layout.js'
import { Permissions } from '../src/main/permissions.js'
import { Settings } from '../src/main/settings.js'
import { Storage } from '../src/main/storage.js'

beforeEach(() => {
  Storage.dir = fs.mkdtempSync(path.join(os.tmpdir(), `bone-settings-`))
  Settings.data = structuredClone(Settings.defaults)
})

afterEach(() => {
  Storage.flush()
  fs.rmSync(Storage.dir, { recursive: true, force: true })
})

test(`settings from the popup are checked`, () => {
  assert.equal(Settings.clean(`theme`, `#A0B1C2`), `#a0b1c2`)
  assert.equal(Settings.clean(`theme`, `red`), undefined)
  assert.equal(Settings.clean(`auto_hide_panel`, true), true)
  assert.equal(Settings.clean(`auto_hide_panel`, `yes`), undefined)
  assert.equal(Settings.clean(`resize_handle_size`, 12), 12)
  assert.equal(Settings.clean(`resize_handle_size`, 0), undefined)
  assert.equal(Settings.clean(`resize_handle_size`, NaN), undefined)
  assert.equal(Settings.clean(`zoom_step`, 0.25), 0.25)
  assert.equal(Settings.clean(`zoom_step`, 5), undefined)
  assert.equal(Settings.clean(`startpage`, ` https://example.com `), `https://example.com`)
  assert.equal(Settings.clean(`startpage`, `file:///etc/passwd`), undefined)
  assert.equal(Settings.clean(`searchpage`, `https://s.example/?q=%s`), `https://s.example/?q=%s`)
  assert.equal(Settings.clean(`searchpage`, `javascript:alert(1)`), undefined)
  assert.equal(Settings.clean(`shortcuts`, {}), undefined, `not editable from the popup`)
})

test(`reset only touches the popup's settings`, () => {
  Settings.data.theme = `#ffffff`
  Settings.data.permissions = { 'https://a.example': [`media`] }
  Settings.reset()
  assert.equal(Settings.data.theme, Settings.defaults.theme)
  assert.deepEqual(Settings.data.permissions, { 'https://a.example': [`media`] })
})

test(`permissions are added per origin and removed again`, () => {
  assert.ok(Permissions.add(`meet.example.com/room`, `media`))
  assert.ok(Permissions.add(`https://meet.example.com`, `notifications`))
  assert.ok(Permissions.add(`https://meet.example.com`, `media`))
  assert.deepEqual(Settings.data.permissions, { 'https://meet.example.com': [`media`, `notifications`] })
  assert.equal(Permissions.add(``, `media`), false)
  Permissions.remove(`https://meet.example.com`, `media`)
  Permissions.remove(`https://meet.example.com`, `notifications`)
  assert.deepEqual(Settings.data.permissions, {})
})

test(`normalize collapses single items and drops empty containers`, () => {
  let tree = { mode: `horizontal`, size: 2, items: [{ mode: `vertical`, size: 1, items: [{ tile: `a`, size: 1 }] }, { mode: `vertical`, size: 1, items: [] }] }
  assert.deepEqual(Layout.normalize(tree), { tile: `a`, size: 2 })
  assert.equal(Layout.normalize({ mode: `vertical`, size: 1, items: [] }), null)
})

test(`normalize merges a container into a parent of the same direction`, () => {
  let tree = {
    mode: `horizontal`,
    size: 1,
    items: [
      { tile: `a`, size: 1 },
      { mode: `horizontal`, size: 1, items: [{ tile: `b`, size: 1 }, { tile: `c`, size: 1 }] },
    ],
  }

  let result = Layout.normalize(tree)
  assert.deepEqual(Layout.tile_ids(result), [`a`, `b`, `c`])
  assert.deepEqual(result.items.map((i) => i.size), [1, 0.5, 0.5])
  assert.equal(result.items[1].items, undefined)
})

test(`reset_sizes gives every node size 1`, () => {
  let tree = Layout.assign(Layout.builtin(`1_left_2_right`), [`a`, `b`, `c`])
  tree.items[0].size = 3
  tree.items[1].items[0].size = 0.2
  let reset = Layout.reset_sizes(tree)
  assert.deepEqual(Layout.leaves(reset).map((l) => l.size), [1, 1, 1])
  assert.equal(reset.items[1].size, 1)
})
