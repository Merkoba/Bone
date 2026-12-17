// Ad and tracker blocking with Ghostery's adblocker, in every tile session.
// Modes (setting `adblock`): `full` blocks requests and hides leftover ad boxes (this adds
// Ghostery's isolated preload to tiles), `network` only blocks requests, `off` does nothing.
// Filter lists are downloaded from Ghostery, cached in the user data folder and refreshed weekly.
import { ElectronBlocker } from '@ghostery/adblocker-electron'
import { ipcMain, net } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { Settings } from './settings.js'
import { Storage } from './storage.js'

export const Adblock = {}
Adblock.blocker = null
Adblock.sessions = new Set()
Adblock.max_age_ms = 7 * 24 * 60 * 60 * 1000
Adblock.retry_ms = 60 * 60 * 1000
Adblock.loading = false

// Ghostery registers these global handlers once per session; with several sessions
// (separate logins) the second registration would throw
Adblock.channels = [`@ghostery/adblocker/inject-cosmetic-filters`, `@ghostery/adblocker/is-mutation-observer-enabled`]

// Path of the cached filter engine
Adblock.cache = () => {
  return path.join(Storage.dir, `adblock.bin`)
}

// Remember a tile session, and block in it if the blocker is ready
Adblock.setup = (ses) => {
  if (Adblock.sessions.has(ses)) {
    return
  }

  Adblock.sessions.add(ses)

  if (Adblock.blocker && Settings.data.adblock !== `off`) {
    Adblock.enable(ses)
  }
}

// Load the filters (cached if fresh, else downloaded) and start blocking
Adblock.start = async () => {
  if (Settings.data.adblock === `off` || Adblock.blocker || Adblock.loading) {
    return
  }

  Adblock.loading = true

  try {
    Adblock.blocker = await Adblock.load()
    console.info(`Ad blocking ready`)
    Adblock.apply()
  }
  catch (err) {
    console.info(`Ad blocking unavailable: ${err.message}. Trying again later.`)
    setTimeout(Adblock.start, Adblock.retry_ms)
  }
  finally {
    Adblock.loading = false
  }
}

// Read the cached engine, downloading a new one when the cache is missing or a week old.
// If the download fails, an old cache is still better than nothing.
Adblock.load = async () => {
  let file = Adblock.cache()
  let stale = !fs.existsSync(file) || Date.now() - fs.statSync(file).mtimeMs > Adblock.max_age_ms

  let caching = {
    path: file,
    read: fs.promises.readFile,
    write: fs.promises.writeFile,
  }

  if (!stale) {
    return ElectronBlocker.fromPrebuiltAdsAndTracking(net.fetch, caching)
  }

  try {
    let blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(net.fetch)
    await fs.promises.writeFile(file, blocker.serialize())
    return blocker
  }
  catch (err) {
    if (fs.existsSync(file)) {
      console.info(`Could not refresh the filter lists (${err.message}), using the old ones`)
      return ElectronBlocker.fromPrebuiltAdsAndTracking(net.fetch, caching)
    }

    throw err
  }
}

// Block in one session
Adblock.enable = (ses) => {
  if (Adblock.blocker.isBlockingEnabled(ses)) {
    return
  }

  for (let channel of Adblock.channels) {
    ipcMain.removeHandler(channel)
  }

  Adblock.blocker.enableBlockingInSession(ses)
}

// Apply the current mode to every session. Pages pick up a cosmetic change on their next load.
Adblock.apply = () => {
  let mode = Settings.data.adblock

  if (mode !== `off` && !Adblock.blocker) {
    Adblock.start()
    return
  }

  if (!Adblock.blocker) {
    return
  }

  for (let ses of Adblock.sessions) {
    if (Adblock.blocker.isBlockingEnabled(ses)) {
      Adblock.blocker.disableBlockingInSession(ses)
    }
  }

  if (mode === `off`) {
    return
  }

  Adblock.blocker.config.loadCosmeticFilters = mode === `full`

  for (let ses of Adblock.sessions) {
    Adblock.enable(ses)
  }
}
