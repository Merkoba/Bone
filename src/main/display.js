// Features for unattended displays, driven by one timer: auto-refresh per tile, space rotation,
// the schedule, suspending background spaces, and keeping the screen awake.
import { powerSaveBlocker } from 'electron'
import { Schedule } from './schedule.js'
import { Settings } from './settings.js'
import { Spaces } from './spaces.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Display = {}
Display.activity = 0
Display.tile_activity = new Map()
Display.loaded = new Map()
Display.hidden_since = new Map()
Display.rotated = Date.now()
Display.blocker = null
Display.tick_ms = 1000

// The start of the schedule rule that was last acted on, so each start acts once
Display.schedule_key = ``

// After the user touches something, they count as busy for this long
Display.idle_ms = 60000

// Start the timer and apply keep awake
Display.start = () => {
  Display.apply_keep_awake()
  setInterval(Display.tick, Display.tick_ms)
}

// One step of every display feature
Display.tick = () => {
  let now = Date.now()
  Display.check_refresh(now)
  Display.check_rotation(now)
  Display.check_schedule(now)
  Display.check_suspend(now)
}

// The user used the keyboard or mouse, in a tile (with its id) or in the panel
Display.touch = (id) => {
  let now = Date.now()
  Display.activity = now

  if (id) {
    Display.tile_activity.set(id, now)
  }
}

// A tile finished loading; its refresh time counts from now
Display.on_load = (id) => {
  Display.loaded.set(id, Date.now())
}

// A tile went away
Display.forget = (id) => {
  Display.tile_activity.delete(id)
  Display.loaded.delete(id)
}

// True if the user touched this tile (or anything, without id) in the last minute
Display.busy = (now, id) => {
  let last = id ? (Display.tile_activity.get(id) || 0) : Display.activity
  return now - last < Display.idle_ms
}

// Reload tiles whose refresh time came, in every space, unless the user is using them
Display.check_refresh = (now) => {
  for (let space of Spaces.list) {
    for (let tile of space.tiles) {
      let wc = Views.contents(tile.id)

      if (!tile.refresh_seconds || !wc) {
        continue
      }

      // A tile seen for the first time starts counting now
      if (!Display.loaded.has(tile.id)) {
        Display.loaded.set(tile.id, now)
        continue
      }

      let last = Display.loaded.get(tile.id)

      if (now - last < tile.refresh_seconds * 1000 || wc.isLoading() || Display.busy(now, tile.id)) {
        continue
      }

      Display.loaded.set(tile.id, now)
      wc.reload()
    }
  }
}

// Show the next space every few seconds, always wrapping. The countdown starts over
// whenever the user does something or the panel is in use.
Display.check_rotation = (now) => {
  let seconds = Settings.data.rotate_seconds

  if (!seconds || Spaces.list.length < 2 || Win.raise_reasons.size > 0) {
    Display.rotated = now
    return
  }

  let since = Math.max(Display.rotated, Display.activity)

  if (now - since >= seconds * 1000) {
    Display.rotated = now
    Spaces.go((Spaces.index + 1) % Spaces.list.length)
  }
}

// Show the preset of the schedule rule in effect, once each time a rule starts. At launch the
// rule already in effect is shown. A rule that starts later, while someone uses Bone, waits for them.
Display.check_schedule = (now) => {
  let rules = Schedule.clean(Settings.data.schedule) || []
  let due = rules.length ? Schedule.due(rules, new Date(now)) : null

  if (!due || due.key === Display.schedule_key) {
    return
  }

  // At launch the rule in effect is shown right away: the window getting the pointer
  // when it opens counts as activity, which would hold it back for a minute
  let launching = !Display.schedule_key

  if (!launching && (Display.busy(now) || Win.raise_reasons.size > 0)) {
    return
  }

  Display.schedule_key = due.key

  if (!Spaces.show_preset(due.rule.preset)) {
    console.info(`Schedule: no preset named "${due.rule.preset}"`)
    return
  }

  console.info(`Schedule: showing "${due.rule.preset}" (from ${due.rule.time})`)
}

// Close the pages of spaces that have been in the background for too long, unless the
// space is kept alive. They load again when the space is shown.
Display.check_suspend = (now) => {
  let minutes = Settings.data.suspend_minutes
  let current = Spaces.current()

  for (let space of Spaces.list) {
    if (space === current) {
      Display.hidden_since.delete(space.id)
      continue
    }

    if (!Display.hidden_since.has(space.id)) {
      Display.hidden_since.set(space.id, now)
    }

    if (minutes && !space.keep_alive && now - Display.hidden_since.get(space.id) >= minutes * 60000) {
      Views.suspend(space)
    }
  }
}

// Stop the screen from sleeping while the setting is on
Display.apply_keep_awake = () => {
  let want = Settings.data.keep_awake

  if (want && Display.blocker === null) {
    Display.blocker = powerSaveBlocker.start(`prevent-display-sleep`)
    console.info(`Keep awake on (${powerSaveBlocker.isStarted(Display.blocker) ? `active` : `not active`})`)
  }
  else if (!want && Display.blocker !== null) {
    powerSaveBlocker.stop(Display.blocker)
    Display.blocker = null
    console.info(`Keep awake off`)
  }
}
