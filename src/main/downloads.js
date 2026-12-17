// Downloads: progress for the panel, cancel, show in folder, remembered folders and Save As
import { app, dialog, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { FileNames } from './file_names.js'
import { Settings } from './settings.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Downloads = {}
Downloads.items = []
Downloads.objects = new Map()
Downloads.pending = new Map()
Downloads.sessions = new WeakSet()
Downloads.max_items = 20
Downloads.max_locations = 10
Downloads.next_id = 1
Downloads.push_timer = null

// Listen for downloads on a tile session, once per session
Downloads.setup = (ses) => {
  if (Downloads.sessions.has(ses)) {
    return
  }

  Downloads.sessions.add(ses)
  ses.on(`will-download`, (event, item) => Downloads.start(item))
}

// A download started: pick where it goes and follow its progress.
// Downloads the user asked to save somewhere go there; the rest go to the Downloads folder.
Downloads.start = (item) => {
  let url = item.getURL()
  let file = Downloads.pending.get(url)
  Downloads.pending.delete(url)

  if (!file) {
    file = FileNames.unique_path(app.getPath(`downloads`), item.getFilename())
  }

  item.setSavePath(file)
  let id = Downloads.next_id++
  let entry = { id, name: path.basename(file), path: file, state: `progressing`, received: 0, total: item.getTotalBytes() }
  Downloads.items.unshift(entry)
  Downloads.items.length = Math.min(Downloads.items.length, Downloads.max_items)
  Downloads.objects.set(id, item)

  item.on(`updated`, (event, state) => {
    entry.received = item.getReceivedBytes()
    entry.total = item.getTotalBytes()
    entry.state = state === `interrupted` ? `interrupted` : `progressing`
    Downloads.changed()
  })

  item.once(`done`, (event, state) => {
    entry.received = item.getReceivedBytes()
    entry.state = state
    Downloads.objects.delete(id)
    Downloads.changed(true)

    if (state === `completed`) {
      Win.send(`notify`, `Downloaded ${entry.name}`)
    }
    else if (state === `interrupted`) {
      Win.send(`notify`, `Download failed: ${entry.name}`)
    }
  })

  Downloads.changed(true)
}

// Tell the UI, at most twice a second unless `now`
Downloads.changed = (now = false) => {
  if (now) {
    clearTimeout(Downloads.push_timer)
    Downloads.push_timer = null
    Win.push_state()
    return
  }

  if (!Downloads.push_timer) {
    Downloads.push_timer = setTimeout(() => {
      Downloads.push_timer = null
      Win.push_state()
    }, 500)
  }
}

// Cancel a running download
Downloads.cancel = (id) => {
  let item = Downloads.objects.get(id)

  if (item) {
    item.cancel()
  }
}

// Show a finished download in the file manager
Downloads.show = (id) => {
  let entry = Downloads.items.find((e) => e.id === id)

  if (entry && entry.state === `completed`) {
    shell.showItemInFolder(entry.path)
  }
}

// Forget finished downloads
Downloads.clear = () => {
  Downloads.items = Downloads.items.filter((e) => e.state === `progressing`)
  Win.push_state()
}

// Save a URL from a tile: into a remembered folder, or wherever the Save As dialog says
Downloads.save_url = async (args) => {
  let wc = Views.contents(args.tile)

  if (!wc || typeof args.url !== `string`) {
    return
  }

  let name = FileNames.from_url(args.url)
  let file = ``

  if (args.dialog) {
    let start = Settings.data.download_locations[0] || app.getPath(`downloads`)
    let result = await dialog.showSaveDialog(Win.window, { defaultPath: path.join(start, name) })

    if (result.canceled || !result.filePath) {
      return
    }

    file = result.filePath
  }
  else if (typeof args.dir === `string` && fs.existsSync(args.dir)) {
    file = FileNames.unique_path(args.dir, name)
  }
  else {
    return
  }

  Downloads.remember(path.dirname(file))
  Downloads.pending.set(args.url, file)
  wc.downloadURL(args.url)
}

// Put a folder first in the remembered download folders
Downloads.remember = (dir) => {
  let list = Settings.data.download_locations.filter((d) => d !== dir)
  list.unshift(dir)
  Settings.set(`download_locations`, list.slice(0, Downloads.max_locations))
}

// Forget the remembered folders
Downloads.clear_locations = () => {
  Settings.set(`download_locations`, [])
  Win.push_state()
}
