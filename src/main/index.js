// Bone 2.0 entry point
import { app } from 'electron'
import { Adblock } from './adblock.js'
import { Cli } from './cli.js'
import { Commands } from './commands.js'
import { Display } from './display.js'
import { History } from './history.js'
import { Ipc } from './ipc.js'
import { Permissions } from './permissions.js'
import { Presets } from './presets.js'
import { Recovery } from './recovery.js'
import { Remote } from './remote.js'
import { Settings } from './settings.js'
import { Spaces } from './spaces.js'
import { Storage } from './storage.js'
import { Win } from './window.js'

// A display needs media to play without a click. Overlay scrollbars are thin, float over
// the page and fade out, so tiles get their full width.
app.commandLine.appendSwitch(`autoplay-policy`, `no-user-gesture-required`)
app.commandLine.appendSwitch(`enable-features`, `OverlayScrollbar`)

// Flags of this launch. Only one Bone runs: a second one hands its flags to the first
// and exits, which is how scripts control a running display.
const launch_argv = process.argv.slice(1)
const args = Cli.parse(launch_argv)

// Load state, build the window, then apply the flags of this launch
const start = () => {
  Storage.dir = app.getPath(`userData`)
  Settings.load()
  Presets.load()
  History.load()
  Commands.init()
  Ipc.init()
  Spaces.init(args.preset)
  Win.create()
  Spaces.apply()
  Recovery.start()
  Display.start()
  Adblock.start()
  Remote.apply()

  // Tell the user once per site when a page asked for something it may not have
  Permissions.on_denied = (origin, permission) => {
    Win.send(`notify`, `Blocked ${permission} for ${origin.replace(/^https?:\/\//, ``)}`)
  }

  apply_flags(args, false)
}

// Apply parsed flags. At launch the preset was already used to build the spaces.
const apply_flags = (parsed, remote) => {
  if (parsed.kiosk || parsed.fullscreen) {
    Win.set_fullscreen_mode(parsed.kiosk)
  }

  if (parsed.hide_panel) {
    Win.set_panel_hidden(true)
  }

  for (let action of parsed.actions) {
    if (remote || action.cmd !== `open_preset`) {
      Commands.cli(action)
    }
  }
}

// A second Bone started: run its flags here, or just bring the window up if it had none
const on_second_instance = (event, argv, cwd, data) => {
  let parsed = Cli.parse(data && Array.isArray(data.argv) ? data.argv : argv)
  let anything = parsed.actions.length > 0 || parsed.kiosk || parsed.fullscreen || parsed.hide_panel

  if (!Win.window || Win.window.isDestroyed()) {
    return
  }

  if (anything) {
    apply_flags(parsed, true)
  }
  else {
    Win.window.show()
    Win.window.focus()
  }
}

// Save the session one last time, write everything still pending and free the remote port
const finish = () => {
  Spaces.persist()
  Storage.flush()
  Remote.stop()
}

if (app.requestSingleInstanceLock({ argv: launch_argv })) {
  app.whenReady().then(start)
  app.on(`second-instance`, on_second_instance)

  // Quit when the window closes, on macOS too
  app.on(`window-all-closed`, () => app.quit())
  app.on(`before-quit`, finish)
}
else {
  app.quit()
}
