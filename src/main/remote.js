// Remote control over HTTP: a JSON API for scripts and a control center page for people.
// Off by default. Listens on localhost, or on every network interface when LAN access is on.
// Every API call needs the token; the page's own files are public and hold no data.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { app, clipboard, shell } from 'electron'
import { Commands } from './commands.js'
import { Display } from './display.js'
import { Layout } from './layout.js'
import { Presets } from './presets.js'
import { Recovery } from './recovery.js'
import { RemoteRules } from './remote_rules.js'
import { Settings } from './settings.js'
import { Spaces } from './spaces.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Remote = {}
Remote.server = null
Remote.error = ``
Remote.queue = Promise.resolve()
Remote.src_dir = path.join(import.meta.dirname, `..`)

// Headers sent with every answer. The page may only load its own files and site favicons,
// and may not be framed by another site.
Remote.headers = {
  'Cache-Control': `no-store`,
  'X-Content-Type-Options': `nosniff`,
  'Referrer-Policy': `no-referrer`,
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob: http: https:; frame-ancestors 'none'; form-action 'none'`,
}

// Start, restart or stop the server to match the settings. Resolves when it is done.
// Changes run one after another: overlapping ones could leave two servers, or one
// still listening after remote control was turned off.
Remote.apply = () => {
  Remote.queue = Remote.queue.then(Remote.apply_now).catch((err) => console.info(`Remote control: ${err.message}`))
  return Remote.queue
}

// Bring the server in line with the settings right now
Remote.apply_now = async () => {
  await Remote.stop()
  Remote.error = ``

  if (!Settings.data.remote_enabled) {
    Win.push_state()
    return
  }

  if (!Settings.data.remote_token) {
    Settings.set(`remote_token`, RemoteRules.make_token())
  }

  await Remote.listen(Settings.data.remote_port, Remote.host())
  Win.push_state()
}

// The address to listen on
Remote.host = () => {
  return Settings.data.remote_lan ? `0.0.0.0` : `127.0.0.1`
}

// Listen on a port. A failure (the port is taken) is kept in Remote.error and shown.
Remote.listen = (port, host) => {
  return new Promise((resolve) => {
    let server = http.createServer(Remote.handle)

    server.on(`error`, (err) => {
      Remote.error = err.code === `EADDRINUSE` ? `Port ${port} is already in use` : err.message
      console.info(`Remote control: ${Remote.error}`)
      Win.send(`notify`, `Remote control: ${Remote.error}`)
      Remote.server = null
      resolve()
    })

    server.listen(port, host, () => {
      Remote.server = server
      console.info(`Remote control on http://${host}:${port}/`)
      resolve()
    })
  })
}

// Stop the server and drop open connections, so the port is free right away
Remote.stop = () => {
  let server = Remote.server
  Remote.server = null

  if (!server) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    server.close(() => resolve())
    server.closeAllConnections()
  })
}

// Make a new token. Pages and scripts using the old one stop working.
Remote.new_token = () => {
  Settings.set(`remote_token`, RemoteRules.make_token())
  Win.push_state()
  Win.send(`notify`, `New remote control token made`)
}

// Addresses where the control center can be reached, each with where it works:
// this computer, or the network interface it belongs to
Remote.urls = () => {
  let port = Settings.data.remote_port
  let urls = [{ url: `http://localhost:${port}/`, name: `this computer` }]

  if (!Settings.data.remote_lan) {
    return urls
  }

  for (let item of RemoteRules.lan_addresses(os.networkInterfaces())) {
    urls.push({ url: `http://${item.address}:${port}/`, name: item.name })
  }

  return urls
}

// The control center address with the token in the #hash, which browsers never send to the server
Remote.link = (url) => {
  return `${url}#token=${Settings.data.remote_token}`
}

// Copy one of the control center addresses, with its token, to the clipboard
Remote.copy_link = (url) => {
  if (!Remote.urls().some((item) => item.url === url)) {
    return
  }

  clipboard.writeText(Remote.link(url))
  Win.send(`notify`, `Control center link copied`)
}

// Open the control center in the default browser
Remote.open = () => {
  if (Remote.server) {
    shell.openExternal(Remote.link(Remote.urls()[0].url))
  }
}

// What the settings popup shows about the server
Remote.info = () => {
  return { running: Boolean(Remote.server), error: Remote.error, urls: Remote.server ? Remote.urls() : [] }
}

// Answer a request, never leaving it hanging
Remote.handle = (req, res) => {
  Remote.guard(res, () => Remote.route(req, res))
}

// Run part of answering a request. An error is logged and answered with a 500; without
// this the request would wait forever and the control center would stop updating.
Remote.guard = (res, fn) => {
  try {
    fn()
  }
  catch (err) {
    Remote.fail(res, err)
  }
}

// Log an error and answer it with a 500
Remote.fail = (res, err) => {
  console.error(`Remote control:`, err)
  Remote.send(res, 500, { ok: false, error: `Bone failed to answer: ${err.message}` })
}

// Answer a request: the page's files, or the API
Remote.route = (req, res) => {
  let url = new URL(req.url, `http://bone`)

  if (url.pathname.startsWith(`/api/`)) {
    Remote.api(req, res, url.pathname.slice(5), url)
    return
  }

  let file = RemoteRules.files[url.pathname]

  if (!file || req.method !== `GET`) {
    Remote.send(res, 404, { ok: false, error: `Not found` })
    return
  }

  fs.readFile(path.join(Remote.src_dir, file[0]), (err, data) => {
    if (err) {
      Remote.send(res, 500, { ok: false, error: `Could not read ${url.pathname}` })
      return
    }

    res.writeHead(200, { ...Remote.headers, 'Content-Type': file[1] })
    res.end(data)
  })
}

// Answer an API request. GET status reads; POST runs a command.
Remote.api = (req, res, route, url) => {
  if (!RemoteRules.authorized(req.headers.authorization, Settings.data.remote_token)) {
    Remote.send(res, 401, { ok: false, error: `Wrong or missing token` })
    return
  }

  if (route === `status` && req.method === `GET`) {
    Remote.send(res, 200, { ok: true, ...Remote.status() })
    return
  }

  if (route === `screenshot` && req.method === `GET`) {
    Remote.screenshot(res, url.searchParams).catch((err) => Remote.fail(res, err))
    return
  }

  if (req.method !== `POST`) {
    Remote.send(res, 405, { ok: false, error: `Use POST for commands and GET for status` })
    return
  }

  // The body arrives later, outside the guard of Remote.handle, so it gets its own
  Remote.read_body(req, (text) => Remote.guard(res, () => Remote.run_command(res, route, text)))
}

// Run a command from the body of an API request
Remote.run_command = (res, route, text) => {
  if (text === null) {
    Remote.send(res, 413, { ok: false, error: `Request too big` })
    return
  }

  let body = RemoteRules.parse_body(text)

  if (body === null) {
    Remote.send(res, 400, { ok: false, error: `The body must be a JSON object` })
    return
  }

  let result = RemoteRules.action(route, body)

  if (result.error) {
    Remote.send(res, 400, { ok: false, error: result.error })
    return
  }

  // A remote change counts as activity, so space rotation does not move on right away
  Display.touch()

  let error = Commands.cli(result.action)
  Remote.send(res, error ? 404 : 200, error ? { ok: false, error } : { ok: true })
}

// Answer with a picture of a tile. A hidden tile (in a background space, or behind a
// maximized tile) gives its last picture; one that was never on screen answers 404.
Remote.screenshot = async (res, params) => {
  let query = RemoteRules.shot_query(params)

  if (query.error) {
    Remote.send(res, 400, { ok: false, error: query.error })
    return
  }

  let found = Commands.find_tile(query.shot)

  if (typeof found === `string`) {
    Remote.send(res, 404, { ok: false, error: found })
    return
  }

  let wc = Views.contents(found.id)

  if (!wc) {
    Remote.send(res, 404, { ok: false, error: `That tile is not loaded` })
    return
  }

  // Chromium refuses to capture a page that was never drawn on screen
  let image = await wc.capturePage().catch(() => null)

  if (!image || image.isEmpty()) {
    Remote.send(res, 404, { ok: false, error: `That tile has not been on screen yet` })
    return
  }

  let width = query.shot.width

  if (width && width < image.getSize().width) {
    image = image.resize({ width, quality: `good` })
  }

  let jpeg = query.shot.format === `jpeg`
  let data = jpeg ? image.toJPEG(80) : image.toPNG()

  if (res.headersSent || res.destroyed) {
    return
  }

  res.writeHead(200, { ...Remote.headers, 'Content-Type': jpeg ? `image/jpeg` : `image/png` })
  res.end(data)
}

// Read a request body as text, or null if it grows past the limit
Remote.read_body = (req, callback) => {
  let chunks = []
  let size = 0
  let done = false

  req.on(`data`, (chunk) => {
    size += chunk.length

    if (size > RemoteRules.max_body && !done) {
      done = true
      callback(null)
      req.destroy()
      return
    }

    chunks.push(chunk)
  })

  req.on(`end`, () => {
    if (!done) {
      done = true
      callback(Buffer.concat(chunks).toString(`utf8`))
    }
  })
}

// Send a JSON answer
Remote.send = (res, code, data) => {
  if (res.headersSent || res.destroyed) {
    return
  }

  res.writeHead(code, { ...Remote.headers, 'Content-Type': `application/json; charset=utf-8` })
  res.end(JSON.stringify(data))
}

// The state of the display: every space with its tiles and their place in the layout
Remote.status = () => {
  let spaces = Spaces.list.map((space, i) => {
    let rects = RemoteRules.percent_rects(Layout.compute_rects(space.layout, { x: 0, y: 0, width: 1000, height: 1000 }, 0).tiles)
    let places = new Map(rects.map((rect) => [rect.id, rect]))

    let tiles = Spaces.ordered_tiles(space).map((tile, j) => {
      let place = places.get(tile.id)

      return {
        id: tile.id,
        num: j + 1,
        url: tile.url,
        title: tile.title || ``,
        favicon: tile.favicon || ``,
        muted: tile.muted,
        refresh_seconds: tile.refresh_seconds,
        loaded: Views.map.has(tile.id),
        loading: Views.nav_state(tile.id).loading,
        failing: Recovery.failed.has(tile.id),
        // A load error that retrying cannot fix, like a port Chromium refuses
        failed: (Views.codes.get(tile.id) || 0) < 0 && !Recovery.failed.has(tile.id),
        focused: tile.id === space.focused_tile,
        rect: { x: place.x, y: place.y, width: place.width, height: place.height },
      }
    })

    return {
      id: space.id,
      num: i + 1,
      name: space.preset_name,
      current: i === Spaces.index,
      keep_alive: space.keep_alive,
      maximized: Spaces.maximized(space),
      tiles,
    }
  })

  return {
    version: app.getVersion(),
    theme: Settings.data.theme,
    current: Spaces.index + 1,
    rotate_seconds: Settings.data.rotate_seconds,
    spaces,
    presets: Presets.list.map((preset) => preset.name),
  }
}
