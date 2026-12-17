// File names for downloads. Pure apart from the default `exists` check, so it can be tested.
import fs from 'node:fs'
import path from 'node:path'

export const FileNames = {}

// A free path in `dir` for `name`: adds " (1)", " (2)"... before the extension if taken
FileNames.unique_path = (dir, name, exists = fs.existsSync) => {
  let file = path.join(dir, name)

  if (!exists(file)) {
    return file
  }

  let ext = path.extname(name)
  let base = name.slice(0, name.length - ext.length)

  for (let i = 1; i < 10000; i++) {
    file = path.join(dir, `${base} (${i})${ext}`)

    if (!exists(file)) {
      return file
    }
  }

  return path.join(dir, `${base} (${Date.now()})${ext}`)
}

// A safe file name from the last part of a URL path
FileNames.from_url = (url) => {
  try {
    let last = decodeURIComponent(new URL(url).pathname.split(`/`).pop())
    let clean = last.replace(/[\\/:*?"<>|\x00-\x1f]/g, `_`).replace(/^\.+/, ``).trim()
    return clean || `download`
  }
  catch (err) {
    return `download`
  }
}
