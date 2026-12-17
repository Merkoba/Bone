// Scroll pins: after every load (and auto-refresh) a tile goes back to a saved scroll position,
// or scrolls an element into view. Pages often grow after they load (late data, images,
// charts), so the pin is applied a few times, and given up as soon as the user touches the tile.
import { Display } from './display.js'
import { Views } from './views.js'

export const Pins = {}

// The scripts run in their own isolated world, so the page's scripts never see them
Pins.world = 1001

// When to apply the pin after a load, in ms
Pins.delays = [0, 500, 1500, 4000, 8000]

// Pending timers of each tile
Pins.timers = new Map()

// A tile finished loading: apply its pin now and a few more times while the page settles
Pins.on_load = (id) => {
  Pins.forget(id)
  let tile = Views.tile(id)

  if (!tile || (!tile.pin && !tile.pin_selector)) {
    return
  }

  let started = Date.now()

  let timers = Pins.delays.map((ms) => setTimeout(() => {
    // The user scrolled or clicked in the tile since it loaded; leave it where they put it
    if ((Display.tile_activity.get(id) || 0) > started) {
      Pins.forget(id)
      return
    }

    Pins.apply(id)
  }, ms))

  Pins.timers.set(id, timers)
}

// Stop applying a tile's pin
Pins.forget = (id) => {
  for (let timer of Pins.timers.get(id) || []) {
    clearTimeout(timer)
  }

  Pins.timers.delete(id)
}

// Scroll a tile to its pin once. The selector wins over the position.
Pins.apply = (id) => {
  let tile = Views.tile(id)
  let wc = Views.contents(id)

  if (!tile || !wc || wc.isDestroyed()) {
    return
  }

  let code = ``

  if (tile.pin_selector) {
    // A selector that is not valid CSS throws in querySelector; that only means no match
    code = `(() => {
      try {
        let el = document.querySelector(${JSON.stringify(tile.pin_selector)})
        if (el) el.scrollIntoView({ block: 'start', inline: 'start' })
      } catch (err) {}
    })()`
  }
  else if (tile.pin) {
    code = `window.scrollTo(${tile.pin.x}, ${tile.pin.y})`
  }

  if (code) {
    Pins.run(wc, code)
  }
}

// Read where a tile is scrolled to: {x, y}, or null if it cannot be read
Pins.position = async (id) => {
  let wc = Views.contents(id)

  if (!wc) {
    return null
  }

  return await Pins.run(wc, `({ x: Math.round(window.scrollX), y: Math.round(window.scrollY) })`)
}

// Run a script in the pin world. Pages that are loading or gone make it fail; that is fine.
Pins.run = async (wc, code) => {
  try {
    return await wc.executeJavaScriptInIsolatedWorld(Pins.world, [{ code }])
  }
  catch (err) {
    return null
  }
}
