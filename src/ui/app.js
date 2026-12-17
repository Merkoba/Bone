// UI view entry: receives state from main and hands it to the parts that draw it
const App = {}
App.info = null
App.state = null
App.splash_ms = 900
App.splash_fade_ms = 500

// Start the UI
App.init = async () => {
  App.info = await bone.invoke(`get_info`)
  Icons.fill()
  Popups.init()
  Panel.init()
  Url.init()
  Handles.init()
  Find.init()
  Recent.init()
  Downloads.init()
  Prefs.init()
  Creator.init()
  TileOptions.init()
  bone.on(`state`, App.on_state)
  bone.on(`show_menu`, Popups.show_menu)
  bone.on(`notify`, Panel.notice)
  DOM.ev(document, `mousedown`, App.on_mousedown)
  bone.send(`ui_ready`)
  App.splash()
}

// Fade the splash out after a moment, then let main lower the UI view
App.splash = () => {
  setTimeout(() => {
    DOM.add_class(`#splash`, `fade`)

    setTimeout(() => {
      DOM.remove(`#splash`)
      bone.send(`splash_done`)
    }, App.splash_fade_ms)
  }, App.splash_ms)
}

// While the panel is in use the UI view covers the tiles, so a click on a (dimmed) tile
// lands here. Stop using the panel and focus that tile instead.
App.on_mousedown = (e) => {
  if (!App.state || e.target.closest(`#panel, #suggest, [class*="Msg-"]`) || Popups.any_open()) {
    return
  }

  let tile = App.tile_at(e.clientX, e.clientY)

  if (!tile) {
    return
  }

  let active = DOM.active()

  if (active && active.blur) {
    active.blur()
  }

  Panel.end_hover(true)
  bone.send(`focus_tile`, tile.id)
}

// Draw a new state from main
App.on_state = (state) => {
  let theme_changed = !App.state || App.state.theme !== state.theme
  App.state = state

  if (theme_changed) {
    App.apply_theme(state.theme)
  }

  document.documentElement.style.setProperty(`--panel_height`, `${state.panel_height}px`)
  Panel.render()
  Url.render()
  Handles.render()
  Downloads.render()
  Find.check_tile()
  Popups.refresh()
}

// The focused tile, or undefined
App.focused_tile = () => {
  return App.state.tiles.find((tile) => tile.id === App.state.focused)
}

// The tile under a point in the window, or undefined
App.tile_at = (x, y) => {
  return App.state.tiles.find((tile) => {
    let r = tile.rect
    return r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height
  })
}

// Set the theme colour and a readable text colour for it
App.apply_theme = (color) => {
  let root = document.documentElement
  root.style.setProperty(`--theme`, color)
  root.style.setProperty(`--text`, App.is_light(color) ? `#1b1b1f` : `#e8e8ee`)
}

// True if a #rrggbb colour is light, by relative luminance
App.is_light = (color) => {
  let hex = color.replace(`#`, ``)

  if (hex.length !== 6) {
    return false
  }

  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55
}

DOM.ready(App.init)
