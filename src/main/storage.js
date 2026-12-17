// JSON files in a directory: load merged with defaults, debounced atomic saves.
// Uses only Node, so it can be tested without Electron.
import fs from 'node:fs'
import path from 'node:path'

export const Storage = {}
Storage.dir = ``
Storage.delay = 500
Storage.timers = new Map()
Storage.pending = new Map()

// Path of a named file
Storage.file = (name) => {
  return path.join(Storage.dir, `${name}.json`)
}

// True for plain objects (not arrays, not null)
Storage.is_object = (value) => {
  return Boolean(value) && typeof value === `object` && !Array.isArray(value)
}

// Merge saved data into defaults. Objects merge recursively, keys missing from the saved
// data come from defaults, and values of the wrong type fall back to the default.
Storage.merge = (defaults, data) => {
  if (!Storage.is_object(defaults) || !Storage.is_object(data)) {
    return structuredClone(defaults)
  }

  let result = structuredClone(defaults)

  for (let [key, value] of Object.entries(data)) {
    let def = defaults[key]

    if (def === undefined) {
      result[key] = value
    }
    else if (Storage.is_object(def)) {
      result[key] = Storage.merge(def, value)
    }
    else if (Array.isArray(def) === Array.isArray(value) && typeof def === typeof value) {
      result[key] = value
    }
  }

  return result
}

// Load a file merged with defaults. A broken file is kept aside as `.bad` and defaults are used.
Storage.load = (name, defaults) => {
  let file = Storage.file(name)

  if (!fs.existsSync(file)) {
    return structuredClone(defaults)
  }

  try {
    let data = JSON.parse(fs.readFileSync(file, `utf8`))
    return Storage.merge(defaults, data)
  }
  catch (err) {
    console.error(`Storage: could not read ${file}: ${err.message}`)

    try {
      fs.renameSync(file, `${file}.bad`)
    }
    catch (err2) {
      console.error(`Storage: could not move bad file aside: ${err2.message}`)
    }

    return structuredClone(defaults)
  }
}

// Write a file now: to a temp file first, then rename over the old one
Storage.write = (name, data) => {
  let file = Storage.file(name)
  let temp = `${file}.tmp`
  fs.mkdirSync(Storage.dir, { recursive: true })
  fs.writeFileSync(temp, JSON.stringify(data, null, 2))
  fs.renameSync(temp, file)
}

// Save a file after a short delay; repeated calls within the delay write once
Storage.save = (name, data) => {
  Storage.pending.set(name, data)
  clearTimeout(Storage.timers.get(name))

  Storage.timers.set(name, setTimeout(() => {
    Storage.timers.delete(name)
    Storage.flush_one(name)
  }, Storage.delay))
}

// Write one pending file now
Storage.flush_one = (name) => {
  if (!Storage.pending.has(name)) {
    return
  }

  let data = Storage.pending.get(name)
  Storage.pending.delete(name)

  try {
    Storage.write(name, data)
  }
  catch (err) {
    console.error(`Storage: could not save ${name}: ${err.message}`)
  }
}

// Write every pending file now (on quit)
Storage.flush = () => {
  for (let name of [...Storage.pending.keys()]) {
    clearTimeout(Storage.timers.get(name))
    Storage.timers.delete(name)
    Storage.flush_one(name)
  }
}
