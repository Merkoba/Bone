// Options of the focused tile: auto-refresh, mute, login and custom CSS, plus whether its
// space stays loaded in the background. Main checks every value.
const TileOptions = {}

// Create the popup
TileOptions.init = () => {
  TileOptions.popup = Popups.create({ id: `tile_options`, window_width: `540px` })
  bone.on(`show_tile_options`, TileOptions.show)
}

// Show the options of the focused tile
TileOptions.show = () => {
  let tile = App.focused_tile()

  if (!tile) {
    return
  }

  let root = Popups.el(`div`, `settings tile_options`)
  root.append(Popups.el(`div`, `popup_title`, `Tile ${tile.num}`), Popups.el(`div`, `help center`, tile.url))
  let set = (key, value, el) => TileOptions.set(tile.id, key, value, el)
  let refresh = Prefs.input(`number`, tile.refresh_seconds, (el) => set(`refresh_seconds`, parseInt(el.value) || 0, el))
  refresh.min = 0
  let muted = DOM.create(`input`)
  muted.type = `checkbox`
  muted.checked = tile.muted
  DOM.ev(muted, `change`, () => set(`muted`, muted.checked, muted))
  root.append(Prefs.row(`Reload every (seconds, 0 = never)`, refresh), Prefs.row(`Muted`, muted))
  root.append(Popups.el(`div`, `section_title`, `Login`))
  let login = Prefs.input(`text`, tile.partition, (el) => set(`partition`, el.value, el))
  login.placeholder = `Shared`
  let all = Popups.button(`Use for every tile in this space`, () => TileOptions.login_for_all(login))
  let row = Popups.el(`div`, `permission_form`)
  row.append(login, all)
  root.append(row, Popups.el(`div`, `help`, `Tiles with the same login name share cookies and sign-ins. Leave it empty for the shared login. Changing it reloads the tile.`))
  root.append(Popups.el(`div`, `section_title`, `Custom CSS`))
  let css = DOM.create(`textarea`, `setting_input css_input`)
  css.value = tile.css
  css.spellcheck = false
  css.placeholder = `header, .cookie-banner { display: none !important; }`
  let apply = Popups.button(`Apply CSS`, () => set(`css`, css.value, css))
  root.append(css, Popups.el(`div`, `help`, `Added to every page this tile loads. Useful to hide headers or banners.`))
  let buttons = Popups.el(`div`, `button_row`)
  buttons.append(apply)
  root.append(buttons, Popups.el(`div`, `section_title`, `Space`))
  let keep = DOM.create(`input`)
  keep.type = `checkbox`
  keep.checked = App.state.keep_alive
  DOM.ev(keep, `change`, () => bone.send(`keep_alive`, keep.checked))
  root.append(Prefs.row(`Keep this space loaded in the background`, keep))
  Popups.show(TileOptions.popup, root)
}

// Send an option to main and mark the field if it was refused
TileOptions.set = async (id, key, value, el) => {
  let ok = await bone.invoke(`set_tile_option`, { id, key, value })

  if (el) {
    DOM.toggle_class(el, `invalid`, !ok)
  }

  return ok
}

// Give every tile of the space the login typed in the field
TileOptions.login_for_all = async (input) => {
  for (let tile of App.state.tiles) {
    if (!await TileOptions.set(tile.id, `partition`, input.value, input)) {
      return
    }
  }

  Panel.notice(`Login set for all tiles`)
}
