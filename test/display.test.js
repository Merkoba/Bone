import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Cli } from '../src/main/cli.js'
import { Layout } from '../src/main/layout.js'
import { Model } from '../src/main/model.js'
import { RetryRules } from '../src/main/retry_rules.js'
import { Settings } from '../src/main/settings.js'

test(`start-up flags`, () => {
  let parsed = Cli.parse([`.`, `--preset`, `news`, `--kiosk`, `--hide-panel`, `--remote-debugging-port=9333`])
  assert.equal(parsed.preset, `news`)
  assert.equal(parsed.kiosk, true)
  assert.equal(parsed.hide_panel, true)
  assert.equal(parsed.fullscreen, false)
  assert.deepEqual(parsed.actions, [{ cmd: `open_preset`, name: `news` }])
})

test(`remote commands`, () => {
  let parsed = Cli.parse([`--open-preset=Home dashboards`, `--space`, `2`, `--url`, `1`, `https://example.com`, `--reload-all`, `--next-space`, `--quit`])

  assert.deepEqual(parsed.actions, [
    { cmd: `open_preset`, name: `Home dashboards` },
    { cmd: `space`, value: `2` },
    { cmd: `url`, tile: 1, url: `https://example.com` },
    { cmd: `reload_all` },
    { cmd: `next_space` },
    { cmd: `quit` },
  ])
})

test(`flags missing their values are skipped`, () => {
  assert.deepEqual(Cli.parse([`--preset`]).actions, [])
  assert.deepEqual(Cli.parse([`--url`, `1`]).actions, [])
  assert.deepEqual(Cli.parse([`--url`, `x`, `https://a`]).actions, [])
  assert.deepEqual(Cli.parse([`--space`, `--quit`]).actions, [{ cmd: `quit` }])
  assert.deepEqual(Cli.parse(null).actions, [])
})

test(`retry delays grow and stop growing`, () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((n) => RetryRules.delay(n)), [5, 15, 30, 60, 120, 300, 300])
  assert.equal(RetryRules.delay(0, RetryRules.crash_delays), 1)
})

test(`only errors a retry can fix are retried`, () => {
  assert.ok(RetryRules.should_retry(-105), `name not resolved`)
  assert.ok(RetryRules.should_retry(-102), `connection refused`)
  assert.ok(RetryRules.should_retry(-7), `timed out`)
  assert.ok(RetryRules.should_retry(-324), `empty response`)
  assert.ok(RetryRules.should_retry(502))
  assert.ok(RetryRules.should_retry(503))
  assert.ok(!RetryRules.should_retry(-3), `aborted`)
  assert.ok(!RetryRules.should_retry(-20), `blocked`)
  assert.ok(!RetryRules.should_retry(-202), `certificate`)
  assert.ok(!RetryRules.should_retry(-312), `unsafe port`)
  assert.ok(!RetryRules.should_retry(-301), `disallowed scheme`)
  assert.ok(!RetryRules.should_retry(-300), `invalid URL`)
  assert.ok(RetryRules.should_retry(-310), `too many redirects can be a passing server problem`)
  assert.ok(!RetryRules.should_retry(404))
  assert.ok(!RetryRules.should_retry(200))
})

test(`a finished load is judged by its last code`, () => {
  // The error page after a failed load must not cancel the retry already scheduled
  assert.equal(RetryRules.on_finish(-105), `failed`)
  assert.equal(RetryRules.on_finish(-312), `failed`)

  assert.equal(RetryRules.on_finish(503), `retry`)
  assert.equal(RetryRules.on_finish(500), `retry`)
  assert.equal(RetryRules.on_finish(200), `success`)
  assert.equal(RetryRules.on_finish(404), `success`)
  assert.equal(RetryRules.on_finish(0), `success`)
})

test(`tile options are checked`, () => {
  assert.equal(Model.clean_option(`refresh_seconds`, 0), 0)
  assert.equal(Model.clean_option(`refresh_seconds`, 60), 60)
  assert.equal(Model.clean_option(`refresh_seconds`, 3), undefined)
  assert.equal(Model.clean_option(`partition`, ` Work_2 `), `work_2`)
  assert.equal(Model.clean_option(`partition`, `../etc`), undefined)
  assert.equal(Model.clean_option(`partition`, ``), ``)
  assert.equal(Model.clean_option(`muted`, `yes`), undefined)
  assert.equal(Model.clean_option(`css`, `x`.repeat(Model.max_css + 1)), undefined)
  assert.equal(Model.clean_option(`title`, `x`), undefined)
  assert.equal(Model.clean_option(`dark`, true), true)
  assert.equal(Model.clean_option(`dark`, 1), undefined)
})

test(`scroll pins are checked`, () => {
  assert.deepEqual(Model.clean_option(`pin`, { x: 0, y: 1200, extra: 1 }), { x: 0, y: 1200 })
  assert.equal(Model.clean_option(`pin`, null), null)
  assert.equal(Model.clean_option(`pin`, { x: -1, y: 0 }), undefined)
  assert.equal(Model.clean_option(`pin`, { x: 0, y: 1.5 }), undefined)
  assert.equal(Model.clean_option(`pin`, { y: 10 }), undefined)
  assert.equal(Model.clean_option(`pin`, `10`), undefined)
  assert.equal(Model.clean_option(`pin_selector`, ` #chart `), `#chart`)
  assert.equal(Model.clean_option(`pin_selector`, `x`.repeat(Model.max_selector + 1)), undefined)

  // A broken pin in saved data falls back to none
  assert.equal(Model.tile_options({ pin: { x: `a`, y: 2 } }).pin, null)
})

test(`maximize flag`, () => {
  assert.deepEqual(Cli.parse([`--maximize`, `2`]).actions, [{ cmd: `maximize`, tile: 2 }])
  assert.deepEqual(Cli.parse([`--maximize=0`]).actions, [{ cmd: `maximize`, tile: 0 }])
  assert.deepEqual(Cli.parse([`--maximize`, `x`]).actions, [])
})

test(`tile options survive snapshots, and old snapshots get defaults`, () => {
  let pin = { x: 0, y: 840 }
  let tile = { ...Model.make_tile(`https://a`), muted: true, refresh_seconds: 30, css: `h1{}`, partition: `work`, dark: true, pin, pin_selector: `#chart` }
  let space = { id: `s`, layout: Layout.assign(Layout.builtin(`single`), [tile.id]), tiles: [tile], focused_tile: tile.id, preset_name: ``, keep_alive: true }
  let copy = Model.from_snapshot(Model.snapshot(space))
  assert.equal(copy.keep_alive, true)
  assert.deepEqual(Model.tile_options(copy.tiles[0]), { zoom: 1, muted: true, refresh_seconds: 30, css: `h1{}`, partition: `work`, dark: true, pin, pin_selector: `#chart` })

  let old = { layout: { tile: 0, size: 1 }, tiles: [{ url: `https://a`, zoom: 1.5 }], focused: 0 }
  let restored = Model.from_snapshot(old)
  assert.deepEqual(Model.tile_options(restored.tiles[0]), { zoom: 1.5, muted: false, refresh_seconds: 0, css: ``, partition: ``, dark: false, pin: null, pin_selector: `` })
})

test(`display settings are checked`, () => {
  assert.equal(Settings.clean(`rotate_seconds`, 30), 30)
  assert.equal(Settings.clean(`rotate_seconds`, 2), undefined)
  assert.equal(Settings.clean(`suspend_minutes`, 15), 15)
  assert.equal(Settings.clean(`suspend_minutes`, -1), undefined)
  assert.equal(Settings.clean(`keep_awake`, true), true)
  assert.equal(Settings.clean(`adblock`, `network`), `network`)
  assert.equal(Settings.clean(`adblock`, `on`), undefined)
})
