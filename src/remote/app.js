// Bone's control center: shows every space and tile of a running Bone and changes them
// through its HTTP API. Polls the status every few seconds, and fetches small screenshots
// of the tiles for the layout maps.
const Control = {}
Control.token = ``
Control.status = null
Control.poll_ms = 3000
Control.timeout_ms = 8000
Control.timer = null

// Previews of tiles: tile id -> {url (a blob: URL), at (when it was fetched)}.
// Hidden tiles change less on screen (and a tile never shown has no picture), so they
// are fetched again less often than those on screen.
Control.shots = new Map()
Control.shots_loading = new Set()
Control.shot_width = 480
Control.shot_ms = 10000
Control.hidden_shot_ms = 60000

// Id of the tile whose address is being edited, or empty.
// Redraws wait while one is open, so polling never wipes what is being typed.
Control.editing = ``

// Start: take the token from the link or from storage, then connect
Control.init = () => {
  Control.token = Control.take_hash_token() || Control.load_token()
  DOM.ev(`#prev_space`, `click`, () => Control.command(`prev-space`))
  DOM.ev(`#next_space`, `click`, () => Control.command(`next-space`))
  DOM.ev(`#reload_all`, `click`, () => Control.command(`reload-all`))

  DOM.ev(`#login_form`, `submit`, (e) => {
    e.preventDefault()
    Control.token = DOM.el(`#token_input`).value.trim()
    Control.save_token()
    Control.refresh()
  })

  // Come back to life right away when the page is shown again
  DOM.ev(document, `visibilitychange`, () => {
    if (!document.hidden) {
      Control.refresh()
    }
  })

  Control.refresh()
}

// A link from Bone carries the token in its #hash. Keep it and clean the address bar.
Control.take_hash_token = () => {
  let match = location.hash.match(/token=([\w-]+)/)

  if (!match) {
    return ``
  }

  history.replaceState(null, ``, location.pathname)
  Control.token = match[1]
  Control.save_token()
  return match[1]
}

// Read the saved token. Storage can be blocked (private windows), so failures are ignored.
Control.load_token = () => {
  try {
    return localStorage.getItem(`bone_token`) || ``
  }
  catch (err) {
    return ``
  }
}

// Remember the token in this browser
Control.save_token = () => {
  try {
    localStorage.setItem(`bone_token`, Control.token)
  }
  catch (err) {
    // Not saved; the page still works until it is closed
  }
}

// Call the API. Returns {code, data}; code 0 means Bone could not be reached.
// Requests give up after a while, so one that never gets an answer cannot stall the page.
Control.api = async (method, route, body) => {
  let options = { method, headers: { Authorization: `Bearer ${Control.token}` }, signal: AbortSignal.timeout(Control.timeout_ms) }

  if (body) {
    options.headers[`Content-Type`] = `application/json`
    options.body = JSON.stringify(body)
  }

  try {
    let res = await fetch(`/api/${route}`, options)
    return { code: res.status, data: await res.json() }
  }
  catch (err) {
    return { code: 0, data: { ok: false, error: `Bone cannot be reached` } }
  }
}

// Get the status, draw it, and schedule the next poll
Control.refresh = async () => {
  clearTimeout(Control.timer)

  if (!Control.token) {
    Control.show_login(``)
    return
  }

  let { code, data } = await Control.api(`GET`, `status`)

  if (code === 401) {
    Control.show_login(`That token was not accepted.`)
    return
  }

  if (code === 200) {
    Control.status = data
    Control.set_connection(`ok`, `Connected`)

    // A drawing error must not stop the polling; the next status may draw fine
    try {
      Control.render()
      Control.update_shots()
    }
    catch (err) {
      console.error(err)
    }
  }
  else if (code === 0) {
    Control.set_connection(`down`, `Offline`)
  }
  else {
    Control.set_connection(`down`, `Error`)
    console.error(data.error)
  }

  // Another refresh may have finished while this one waited; keep a single poll going
  clearTimeout(Control.timer)
  Control.timer = setTimeout(Control.refresh, Control.poll_ms)
}

// Send a command, tell if it failed, and show the result right away
Control.command = async (route, body = {}) => {
  let { data } = await Control.api(`POST`, route, body)

  if (!data.ok) {
    Control.toast(data.error || `That did not work`)
  }

  Control.refresh()
  return data.ok
}

// Fetch the previews that are missing or old, and forget those of tiles that are gone
Control.update_shots = () => {
  let now = Date.now()
  let alive = new Set()

  for (let space of Control.status.spaces) {
    for (let tile of space.tiles) {
      alive.add(tile.id)
      let shot = Control.shots.get(tile.id)
      let on_screen = space.current && (!space.maximized || space.maximized === tile.id)
      let max_age = on_screen ? Control.shot_ms : Control.hidden_shot_ms

      if (tile.loaded && (!shot || now - shot.at >= max_age)) {
        Control.fetch_shot(tile.id)
      }
    }
  }

  for (let [id, shot] of Control.shots) {
    if (!alive.has(id)) {
      URL.revokeObjectURL(shot.url)
      Control.shots.delete(id)
    }
  }
}

// Fetch one tile's preview and put it on its cell. A tile with nothing to show keeps the
// old preview, and is tried again next time.
Control.fetch_shot = async (id) => {
  if (Control.shots_loading.has(id)) {
    return
  }

  Control.shots_loading.add(id)
  let headers = { Authorization: `Bearer ${Control.token}` }
  let query = `tile_id=${encodeURIComponent(id)}&width=${Control.shot_width}&format=jpeg`

  try {
    let res = await fetch(`/api/screenshot?${query}`, { headers, signal: AbortSignal.timeout(Control.timeout_ms) })

    if (res.ok) {
      let old = Control.shots.get(id)
      Control.shots.set(id, { url: URL.createObjectURL(await res.blob()), at: Date.now() })

      if (old) {
        URL.revokeObjectURL(old.url)
      }

      Control.paint_shot(id)
    }
  }
  catch (err) {
    // Offline or timed out; the status poll shows that already
  }
  finally {
    Control.shots_loading.delete(id)
  }
}

// Show a tile's preview on its cell in the layout map, if both are there
Control.paint_shot = (id) => {
  let shot = Control.shots.get(id)
  let cell = DOM.el(`.cell[data-tile="${id}"]`)

  if (shot && cell) {
    cell.style.backgroundImage = `url("${shot.url}")`
    DOM.add_class(cell, `shot`)
  }
}

// Show the token form
Control.show_login = (error) => {
  // An open address editor is gone with the dashboard; drawing must not wait for it
  Control.editing = ``
  DOM.show(`#login`)
  DOM.hide(`#dashboard`)
  DOM.el(`#login_error`).textContent = error
  Control.set_connection(error ? `down` : ``, error ? `Not connected` : `No token`)
}

// Set the connection pill in the header
Control.set_connection = (kind, text) => {
  let pill = DOM.el(`#connection`)
  pill.textContent = text
  pill.className = `pill ${kind}`
}

// Show a short message at the bottom for a few seconds
Control.toast = (text) => {
  let toast = DOM.el(`#toast`)
  toast.textContent = text
  DOM.show(toast)
  clearTimeout(Control.toast_timer)
  Control.toast_timer = setTimeout(() => DOM.hide(toast), 4000)
}

// Make an element with classes and text. Text from pages (titles, URLs) only ever goes
// in as text, never as HTML.
Control.el = (type, cls = ``, text = ``) => {
  let el = DOM.create(type, cls)
  el.textContent = text
  return el
}

// Make a button that runs `on_click`
Control.button = (text, on_click, cls = ``, title = ``) => {
  let el = Control.el(`button`, `button ${cls}`, text)
  el.type = `button`
  el.title = title
  DOM.ev(el, `click`, on_click)
  return el
}

// Draw everything, unless an address is being edited
Control.render = () => {
  let status = Control.status

  if (!status || Control.editing) {
    return
  }

  DOM.hide(`#login`)
  DOM.show(`#dashboard`)
  DOM.el(`#version`).textContent = `v${status.version}`
  document.documentElement.style.setProperty(`--theme`, status.theme)
  Control.render_presets(status.presets)
  let box = DOM.el(`#spaces`)
  DOM.empty(box)

  for (let space of status.spaces) {
    box.append(Control.space_card(space))
  }
}

// The preset buttons. A preset already open in a space is shown; else it opens in a new one.
Control.render_presets = (presets) => {
  let box = DOM.el(`#presets`)
  DOM.empty(box)
  DOM.toggle_class(`#presets_box`, `hidden`, presets.length === 0)

  for (let name of presets) {
    box.append(Control.button(name, () => Control.command(`preset`, { name }), `chip`, `Show this preset`))
  }
}

// One space: its name, a small map of its layout, and its tiles
Control.space_card = (space) => {
  let card = Control.el(`div`, `card ${space.current ? `current` : ``}`)
  let head = Control.el(`div`, `card_head`)
  let title = Control.el(`div`, `card_title`)
  title.append(Control.el(`span`, `space_num`, space.num), Control.el(`span`, ``, space.name || `Space ${space.num}`))
  head.append(title)

  if (space.maximized) {
    head.append(Control.button(`Show all tiles`, () => Control.command(`maximize`, { space_id: space.id }), ``, `One tile fills this space; show the whole layout again`))
  }

  if (space.current) {
    head.append(Control.el(`span`, `badge on`, `On screen`))
  }
  else {
    head.append(Control.button(`Show`, () => Control.command(`space`, { space_id: space.id }), `primary`))
  }

  card.append(head, Control.layout_map(space))
  let list = Control.el(`div`, `tiles`)

  for (let tile of space.tiles) {
    list.append(Control.tile_row(tile, space))
  }

  card.append(list)
  return card
}

// The layout as boxes in their real proportions, numbered like the tiles
Control.layout_map = (space) => {
  let map = Control.el(`div`, `layout_map`)

  for (let tile of space.tiles) {
    let cell = Control.el(`div`, `cell ${Control.tile_state(tile)}`)
    cell.dataset.tile = tile.id
    cell.append(Control.el(`span`, `cell_num`, tile.num))
    DOM.toggle_class(cell, `maximized`, space.maximized === tile.id)
    cell.style.left = `${tile.rect.x}%`
    cell.style.top = `${tile.rect.y}%`
    cell.style.width = `${tile.rect.width}%`
    cell.style.height = `${tile.rect.height}%`
    cell.title = tile.title || tile.url
    DOM.ev(cell, `click`, () => Control.start_edit(tile))
    map.append(cell)
  }

  // Previews are painted once the cells are in the page
  queueMicrotask(() => space.tiles.forEach((tile) => Control.paint_shot(tile.id)))

  return map
}

// The state class of a tile: failing (retrying or given up), unloaded or fine
Control.tile_state = (tile) => {
  if (tile.failing || tile.failed) {
    return `failing`
  }

  return tile.loaded ? `` : `unloaded`
}

// One tile: number, favicon, title and address, state, and its buttons or address editor
Control.tile_row = (tile, space) => {
  let row = Control.el(`div`, `tile ${Control.tile_state(tile)}`)
  row.dataset.tile = tile.id
  let num = Control.el(`span`, `tile_num`, tile.num)
  let icon = DOM.create(`img`, `favicon`)
  icon.alt = ``

  if (/^(https?:|data:image\/)/.test(tile.favicon)) {
    icon.src = tile.favicon
  }

  let text = Control.el(`div`, `tile_text`)
  text.append(Control.el(`div`, `tile_title`, tile.title || tile.url))

  // A page without a title already shows its address as the title
  if (tile.title) {
    text.append(Control.el(`div`, `tile_url`, tile.url))
  }

  let badges = Control.el(`div`, `badges`)

  if (tile.failing) {
    badges.append(Control.el(`span`, `badge bad`, `Retrying`))
  }
  else if (tile.failed) {
    badges.append(Control.el(`span`, `badge bad`, `Failed`))
  }
  else if (!tile.loaded) {
    badges.append(Control.el(`span`, `badge`, `Unloaded`))
  }
  else if (tile.loading) {
    badges.append(Control.el(`span`, `badge`, `Loading`))
  }

  if (tile.muted) {
    badges.append(Control.el(`span`, `badge`, `Muted`))
  }

  if (tile.refresh_seconds) {
    badges.append(Control.el(`span`, `badge`, `Every ${Control.duration(tile.refresh_seconds)}`))
  }

  let buttons = Control.el(`div`, `tile_buttons`)

  let maximize = space.maximized === tile.id ?
    Control.button(`⤡`, () => Control.command(`maximize`, { space_id: space.id }), `icon`, `Show every tile of this space`) :
    Control.button(`⤢`, () => Control.command(`maximize`, { tile_id: tile.id }), `icon`, `Let this tile fill its space`)

  buttons.append(
    maximize,
    Control.button(`↻`, () => Control.command(`reload`, { tile_id: tile.id }), `icon`, `Reload`),
    Control.button(`Change`, () => Control.start_edit(tile), ``, `Show another page in this tile`),
  )

  row.append(num, icon, text, badges, buttons)
  return row
}

// Open the address editor of a tile, in place of its row. The tile is named by its id,
// so the address goes to the same tile even if spaces change while it is typed.
Control.start_edit = (tile) => {
  if (Control.editing) {
    Control.stop_edit()
  }

  let row = DOM.el(`.tile[data-tile="${tile.id}"]`)

  if (!row) {
    return
  }

  Control.editing = tile.id
  let form = Control.el(`form`, `edit`)
  let input = Control.el(`input`, `url_input`)
  input.value = tile.url
  input.spellcheck = false
  input.autocapitalize = `off`
  input.placeholder = `An address or a search`
  let cancel = Control.button(`Cancel`, () => Control.stop_edit())
  let load = Control.el(`button`, `button primary`, `Load`)
  load.type = `submit`
  form.append(Control.el(`span`, `tile_num`, tile.num), input, load, cancel)

  DOM.ev(form, `submit`, async (e) => {
    e.preventDefault()
    let ok = await Control.send_url(tile.id, input.value.trim())

    if (ok) {
      Control.stop_edit()
    }
  })

  DOM.ev(input, `keydown`, (e) => {
    if (e.key === `Escape`) {
      Control.stop_edit()
    }
  })

  row.replaceWith(form)
  input.focus()
  input.select()
}

// Load an address in a tile. Returns true if Bone took it; if not, the editor stays open.
Control.send_url = async (tile_id, url) => {
  if (!url) {
    return false
  }

  return await Control.command(`url`, { tile_id, url })
}

// Close the address editor and draw the latest status
Control.stop_edit = () => {
  Control.editing = ``
  Control.render()
}

// Seconds as a short duration: 45s, 5m, 2h
Control.duration = (seconds) => {
  if (seconds % 3600 === 0) {
    return `${seconds / 3600}h`
  }

  return seconds % 60 === 0 ? `${seconds / 60}m` : `${seconds}s`
}

DOM.ready(Control.init)
