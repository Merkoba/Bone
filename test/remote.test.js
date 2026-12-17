import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Layout } from '../src/main/layout.js'
import { RemoteRules } from '../src/main/remote_rules.js'
import { Settings } from '../src/main/settings.js'

test(`tokens are long, url-safe and different each time`, () => {
  let a = RemoteRules.make_token()
  let b = RemoteRules.make_token()
  assert.match(a, /^[\w-]{32}$/)
  assert.notEqual(a, b)
})

test(`only the right bearer token is accepted`, () => {
  let token = `abc_DEF-123`
  assert.equal(RemoteRules.authorized(`Bearer abc_DEF-123`, token), true)
  assert.equal(RemoteRules.authorized(`bearer   abc_DEF-123`, token), true)
  assert.equal(RemoteRules.authorized(`Bearer abc_DEF-12`, token), false)
  assert.equal(RemoteRules.authorized(`abc_DEF-123`, token), false)
  assert.equal(RemoteRules.authorized(`Basic abc_DEF-123`, token), false)
  assert.equal(RemoteRules.authorized(undefined, token), false)

  // With no token set, nothing gets in
  assert.equal(RemoteRules.authorized(`Bearer `, ``), false)
  assert.equal(RemoteRules.authorized(`Bearer x`, ``), false)
})

test(`request bodies must be JSON objects`, () => {
  assert.deepEqual(RemoteRules.parse_body(``), {})
  assert.deepEqual(RemoteRules.parse_body(`  `), {})
  assert.deepEqual(RemoteRules.parse_body(`{"space": 2}`), { space: 2 })
  assert.equal(RemoteRules.parse_body(`[1, 2]`), null)
  assert.equal(RemoteRules.parse_body(`null`), null)
  assert.equal(RemoteRules.parse_body(`"text"`), null)
  assert.equal(RemoteRules.parse_body(`{broken`), null)
})

test(`API routes become command line actions`, () => {
  assert.deepEqual(RemoteRules.action(`space`, { space: 2 }), { action: { cmd: `space`, value: `2`, space_id: `` } })
  assert.deepEqual(RemoteRules.action(`space`, { space: ` news ` }), { action: { cmd: `space`, value: `news`, space_id: `` } })
  assert.deepEqual(RemoteRules.action(`next-space`, {}), { action: { cmd: `next_space` } })
  assert.deepEqual(RemoteRules.action(`prev-space`, {}), { action: { cmd: `prev_space` } })
  assert.deepEqual(RemoteRules.action(`reload-all`, {}), { action: { cmd: `reload_all` } })
  assert.deepEqual(RemoteRules.action(`preset`, { name: `Lobby` }), { action: { cmd: `open_preset`, name: `Lobby` } })

  assert.deepEqual(
    RemoteRules.action(`url`, { tile: 1, url: `example.com` }),
    { action: { cmd: `url`, tile: 1, tile_id: ``, url: `example.com`, space: `` } },
  )

  assert.deepEqual(
    RemoteRules.action(`url`, { space: 3, tile: 2, url: `https://a.b` }),
    { action: { cmd: `url`, tile: 2, tile_id: ``, url: `https://a.b`, space: `3` } },
  )

  assert.deepEqual(RemoteRules.action(`reload`, { tile: 4 }), { action: { cmd: `reload`, tile: 4, tile_id: ``, space: `` } })
})

test(`spaces and tiles can be named by their ids`, () => {
  assert.deepEqual(RemoteRules.action(`space`, { space_id: `ab12cd34` }), { action: { cmd: `space`, value: ``, space_id: `ab12cd34` } })

  assert.deepEqual(
    RemoteRules.action(`url`, { tile_id: `ab12cd34`, url: `a.com` }),
    { action: { cmd: `url`, tile: undefined, tile_id: `ab12cd34`, url: `a.com`, space: `` } },
  )

  assert.deepEqual(RemoteRules.action(`reload`, { tile_id: `x-1` }).action.tile_id, `x-1`)

  // Ids are checked: anything odd counts as missing
  assert.ok(RemoteRules.action(`space`, { space_id: `../x` }).error)
  assert.ok(RemoteRules.action(`reload`, { tile_id: 5 }).error)
  assert.ok(RemoteRules.action(`url`, { tile_id: `x`.repeat(65), url: `a.com` }).error)
})

test(`bad API requests get a reason`, () => {
  assert.ok(RemoteRules.action(`space`, {}).error)
  assert.ok(RemoteRules.action(`space`, { space: 0 }).error)
  assert.ok(RemoteRules.action(`space`, { space: 1.5 }).error)
  assert.ok(RemoteRules.action(`preset`, { name: `  ` }).error)
  assert.ok(RemoteRules.action(`url`, { tile: 1 }).error)
  assert.ok(RemoteRules.action(`url`, { tile: `1`, url: `a.com` }).error)
  assert.ok(RemoteRules.action(`url`, { tile: 0, url: `a.com` }).error)
  assert.ok(RemoteRules.action(`reload`, {}).error)
  assert.ok(RemoteRules.action(`quit`, {}).error)
  assert.ok(RemoteRules.action(`status`, {}).error)
})

test(`maximize takes a tile, or nothing to restore the layout`, () => {
  assert.deepEqual(RemoteRules.action(`maximize`, { tile: 2 }).action, { cmd: `maximize`, tile: 2, tile_id: ``, space: ``, space_id: `` })
  assert.deepEqual(RemoteRules.action(`maximize`, { tile_id: `ab12` }).action, { cmd: `maximize`, tile: 0, tile_id: `ab12`, space: ``, space_id: `` })
  assert.deepEqual(RemoteRules.action(`maximize`, { space: `news` }).action, { cmd: `maximize`, tile: 0, tile_id: ``, space: `news`, space_id: `` })
  assert.deepEqual(RemoteRules.action(`maximize`, { tile: 0 }).action.tile, 0)
  assert.ok(RemoteRules.action(`maximize`, { tile: `two` }).error)
  assert.ok(RemoteRules.action(`maximize`, { tile: -1 }).error)
})

test(`screenshot requests name a tile, and may ask for a width and format`, () => {
  let shot = (query) => RemoteRules.shot_query(new URLSearchParams(query))
  assert.deepEqual(shot(`tile=2`).shot, { tile: 2, tile_id: ``, space: ``, width: 0, format: `png` })
  assert.deepEqual(shot(`tile_id=ab12&width=480&format=jpeg`).shot, { tile: 0, tile_id: `ab12`, space: ``, width: 480, format: `jpeg` })
  assert.deepEqual(shot(`space=news&tile=1`).shot.space, `news`)
  assert.ok(shot(``).error)
  assert.ok(shot(`tile=0`).error)
  assert.ok(shot(`tile=1&width=-5`).error)
  assert.ok(shot(`tile=1&width=99999`).error)
  assert.ok(shot(`tile=1&format=gif`).error)
  assert.ok(shot(`tile_id=../x`).error)
})

test(`the control center's files exist`, () => {
  let src = path.join(import.meta.dirname, `../src`)

  for (let [file] of Object.values(RemoteRules.files)) {
    assert.ok(fs.existsSync(path.join(src, file)), file)
  }
})

test(`layout maps are in percent`, () => {
  let base = Layout.builtin(Layout.names.at(-1))
  let tree = Layout.assign(base, Layout.leaves(base).map((leaf, i) => `t${i}`))
  let rects = RemoteRules.percent_rects(Layout.compute_rects(tree, { x: 0, y: 0, width: 1000, height: 1000 }, 0).tiles)
  let area = rects.reduce((sum, r) => sum + r.width * r.height, 0)
  assert.equal(Math.round(area), 10000)

  for (let r of rects) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 100 && r.y + r.height <= 100)
  }
})

test(`remote control settings are checked`, () => {
  assert.equal(Settings.defaults.remote_enabled, false)
  assert.equal(Settings.clean(`remote_enabled`, true), true)
  assert.equal(Settings.clean(`remote_lan`, `yes`), undefined)
  assert.equal(Settings.clean(`remote_port`, 8080), 8080)
  assert.equal(Settings.clean(`remote_port`, 80), undefined)
  assert.equal(Settings.clean(`remote_port`, 70000), undefined)
  assert.equal(Settings.clean(`remote_port`, NaN), undefined)

  // The token is made by Bone, never set from the popup
  assert.equal(Settings.clean(`remote_token`, `abc`), undefined)
})

test(`network addresses: the LAN first, virtual bridges last, loopback and link-local out`, () => {
  let interfaces = {
    lo: [{ family: `IPv4`, address: `127.0.0.1`, internal: true }],
    docker0: [{ family: `IPv4`, address: `172.17.0.1`, internal: false }],
    tailscale0: [{ family: `IPv4`, address: `100.101.1.2`, internal: false }],
    eth1: [{ family: `IPv4`, address: `169.254.3.4`, internal: false }],
    wlan0: [
      { family: `IPv6`, address: `fe80::1`, internal: false },
      { family: `IPv4`, address: `192.168.1.20`, internal: false },
    ],
    eth0: [{ family: `IPv4`, address: `10.0.0.5`, internal: false }],
  }

  assert.deepEqual(RemoteRules.lan_addresses(interfaces), [
    { address: `192.168.1.20`, name: `wlan0` },
    { address: `10.0.0.5`, name: `eth0` },
    { address: `100.101.1.2`, name: `tailscale0` },
    { address: `172.17.0.1`, name: `docker0` },
  ])

  assert.deepEqual(RemoteRules.lan_addresses({}), [])
})
