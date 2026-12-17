import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Shortcuts } from '../src/main/shortcuts.js'

// Make a before-input-event input object
const input = (key, mods = {}) => {
  return {
    type: `keyDown`,
    key,
    code: mods.code || ``,
    control: Boolean(mods.ctrl),
    shift: Boolean(mods.shift),
    alt: Boolean(mods.alt),
    meta: Boolean(mods.meta),
  }
}

const commands = [
  { id: `zoom_in`, keys: [`CmdOrCtrl+=`, `CmdOrCtrl+Plus`, `CmdOrCtrl+Shift+Plus`] },
  { id: `next_tile`, keys: [`Ctrl+Tab`] },
  { id: `prev_tile`, keys: [`Ctrl+Shift+Tab`] },
  { id: `reload`, keys: [`F5`] },
  { id: `back`, keys: [`Alt+Left`] },
  { id: `focus_url`, keys: [`CmdOrCtrl+L`] },
]

test(`CmdOrCtrl is Ctrl on Linux and Cmd on macOS`, () => {
  let linux = Shortcuts.build(commands, {}, false)
  let mac = Shortcuts.build(commands, {}, true)
  assert.equal(Shortcuts.find(input(`l`, { ctrl: true }), linux), `focus_url`)
  assert.equal(Shortcuts.find(input(`l`, { meta: true }), linux), ``)
  assert.equal(Shortcuts.find(input(`l`, { meta: true }), mac), `focus_url`)
})

test(`modifiers must match exactly`, () => {
  let list = Shortcuts.build(commands)
  assert.equal(Shortcuts.find(input(`Tab`, { ctrl: true }), list), `next_tile`)
  assert.equal(Shortcuts.find(input(`Tab`, { ctrl: true, shift: true }), list), `prev_tile`)
  assert.equal(Shortcuts.find(input(`Tab`), list), ``)
  assert.equal(Shortcuts.find(input(`F5`, { ctrl: true }), list), ``)
  assert.equal(Shortcuts.find(input(`F5`), list), `reload`)
  assert.equal(Shortcuts.find(input(`ArrowLeft`, { alt: true }), list), `back`)
})

test(`zoom in works with =, shifted + and numpad +`, () => {
  let list = Shortcuts.build(commands)
  assert.equal(Shortcuts.find(input(`=`, { ctrl: true }), list), `zoom_in`)
  assert.equal(Shortcuts.find(input(`+`, { ctrl: true, shift: true }), list), `zoom_in`)
  assert.equal(Shortcuts.find(input(`+`, { ctrl: true }), list), `zoom_in`)
})

test(`letters match by physical key on other layouts`, () => {
  let list = Shortcuts.build(commands)
  assert.equal(Shortcuts.find(input(`д`, { ctrl: true, code: `KeyL` }), list), `focus_url`)
})

test(`only keyDown events match`, () => {
  let list = Shortcuts.build(commands)
  assert.equal(Shortcuts.find({ ...input(`F5`), type: `keyUp` }, list), ``)
})

test(`user overrides replace the defaults for that command`, () => {
  let list = Shortcuts.build(commands, { reload: [`Ctrl+Shift+F5`] })
  assert.equal(Shortcuts.find(input(`F5`), list), ``)
  assert.equal(Shortcuts.find(input(`F5`, { ctrl: true, shift: true }), list), `reload`)
})
