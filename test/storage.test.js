import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Storage } from '../src/main/storage.js'

const defaults = { version: 1, theme: `#000000`, size: 8, flag: true, shortcuts: {}, nested: { a: 1, b: 2 } }

beforeEach(() => {
  Storage.dir = fs.mkdtempSync(path.join(os.tmpdir(), `bone-test-`))
})

afterEach(() => {
  fs.rmSync(Storage.dir, { recursive: true, force: true })
})

test(`a missing file gives a copy of the defaults`, () => {
  let data = Storage.load(`settings`, defaults)
  assert.deepEqual(data, defaults)
  data.nested.a = 5
  assert.equal(defaults.nested.a, 1)
})

test(`saved values merge over defaults; wrong types fall back`, () => {
  let saved = { theme: `#ffffff`, size: `big`, shortcuts: { reload: [`F9`] }, nested: { b: 3 }, extra: 1 }
  fs.writeFileSync(Storage.file(`settings`), JSON.stringify(saved))
  let data = Storage.load(`settings`, defaults)
  assert.equal(data.theme, `#ffffff`)
  assert.equal(data.size, 8)
  assert.equal(data.flag, true)
  assert.deepEqual(data.shortcuts, { reload: [`F9`] })
  assert.deepEqual(data.nested, { a: 1, b: 3 })
  assert.equal(data.extra, 1)
})

test(`a broken file is moved aside and defaults are used`, () => {
  fs.writeFileSync(Storage.file(`settings`), `{not json`)
  let data = Storage.load(`settings`, defaults)
  assert.deepEqual(data, defaults)
  assert.ok(fs.existsSync(`${Storage.file(`settings`)}.bad`))
})

test(`save is debounced and flush writes atomically`, () => {
  Storage.save(`settings`, { theme: `#111111` })
  Storage.save(`settings`, { theme: `#222222` })
  assert.ok(!fs.existsSync(Storage.file(`settings`)))
  Storage.flush()
  let written = JSON.parse(fs.readFileSync(Storage.file(`settings`), `utf8`))
  assert.equal(written.theme, `#222222`)
  assert.ok(!fs.existsSync(`${Storage.file(`settings`)}.tmp`))
})
