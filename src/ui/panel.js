// The top panel: menu, focused tile, back, reload, zoom and spaces. Wheel and middle-click
// shortcuts. While the mouse is on the panel the UI view is raised, so the other tiles dim and,
// with auto-hide, the panel can slide out over the tiles.
const Panel = {}
Panel.inside = false
Panel.hovering = false
Panel.timer = null
Panel.hide_delay = 1000
Panel.notice_timer = null
Panel.notice_ms = 4000

// Wire the panel buttons
Panel.init = () => {
  DOM.ev(`#panel_menu`, `click`, Popups.show_menu)
  DOM.ev(`#panel_menu`, `middle_click`, Popups.show_about)
  DOM.ev(`#panel_tile`, `click`, TileOptions.show)
  DOM.ev(`#panel_tile`, `middle_click`, () => bone.send(`toggle_maximize`))
  DOM.ev(`#panel_mute`, `click`, () => bone.send(`toggle_mute`))
  DOM.ev(`#panel`, `mouseenter`, Panel.on_enter)
  DOM.ev(`#panel`, `mouseleave`, Panel.on_leave)
  DOM.ev(`#panel_focused`, `click`, () => bone.send(`next_tile`))
  DOM.ev(`#panel_focused`, `middle_click`, Popups.show_swap)
  DOM.ev(`#panel_back`, `click`, Recent.show_tile_history)
  DOM.ev(`#panel_back`, `middle_click`, () => bone.send(`back`))
  DOM.ev(`#panel_recent`, `click`, Recent.show)
  DOM.ev(`#panel_reload`, `click`, () => Panel.reload(false))
  DOM.ev(`#panel_reload`, `middle_click`, () => Panel.reload(true))
  DOM.ev(`#panel_zoom_in`, `click`, () => bone.send(`zoom_in`))
  DOM.ev(`#panel_zoom_out`, `click`, () => bone.send(`zoom_out`))
  DOM.ev(`#panel_zoom`, `middle_click`, () => bone.send(`zoom_reset`))
  DOM.ev(`#panel_space_options`, `click`, Popups.show_space_options)
  DOM.ev(`#panel_space_options`, `middle_click`, () => bone.send(`new_space`))
  DOM.delegate(`#spaces`, `click`, `.space_item`, (e, el) => Panel.click_space(el.dataset.id))

  DOM.delegate(`#spaces`, `middle_click`, `.space_item`, (e, el) => {
    bone.send(`close_space`, { id: el.dataset.id, which: `this` })
  })

  DOM.ev(`#panel_left`, `wheel`, (e) => {
    bone.send(e.deltaY < 0 ? `prev_tile` : `next_tile`)
  })

  // Shift+wheel on a space moves it, a plain wheel cycles spaces
  DOM.ev(`#panel_right`, `wheel`, (e) => {
    let item = e.target.closest(`.space_item`)

    if (e.shiftKey && item) {
      bone.send(`move_space`, { id: item.dataset.id, dir: Panel.wheel_dir(e) })
    }
    else {
      bone.send(Panel.wheel_dir(e) < 0 ? `prev_space` : `next_space`)
    }
  })
}

// Wheel direction as -1 or 1. Shift+wheel may arrive as horizontal scroll.
Panel.wheel_dir = (e) => {
  let delta = e.deltaY || e.deltaX
  return delta < 0 ? -1 : 1
}

// Switch to a space, or open the preset popup when it is the current one
Panel.click_space = (id) => {
  if (id === App.state.current_space) {
    Popups.show_preset()
  }
  else {
    bone.send(`switch_space`, id)
  }
}

// Reload the focused tile and spin the icon
Panel.reload = (hard) => {
  bone.send(hard ? `hard_reload` : `reload`)
  let el = DOM.el(`#panel_reload`)
  DOM.remove_class(el, `spin`)

  // Reading offsetWidth forces a reflow, so the animation restarts on quick clicks
  void el.offsetWidth

  DOM.add_class(el, `spin`)
}

// The mouse came onto the panel: raise the UI if dimming or auto-hide want it
Panel.on_enter = () => {
  Panel.inside = true
  clearTimeout(Panel.timer)

  if (!Panel.hovering && (App.state.auto_hide_panel || App.state.settings.ghost_tiles)) {
    Panel.hovering = true
    bone.send(`hover_start`)
  }

  Panel.render_visibility()
}

// The mouse left the panel: end the hover, after a short delay when the panel auto-hides
Panel.on_leave = () => {
  Panel.inside = false
  Panel.check_hover()
}

// End the hover when nothing keeps the panel in use
Panel.check_hover = () => {
  clearTimeout(Panel.timer)

  if (!Panel.hovering) {
    Panel.render_visibility()
    return
  }

  let delay = App.state.auto_hide_panel ? Panel.hide_delay : 0
  Panel.timer = setTimeout(() => Panel.end_hover(false), delay)
}

// Lower the UI after a hover. `force` ends it even if the mouse is still on the panel.
Panel.end_hover = (force) => {
  if (!Panel.hovering || (!force && (Panel.inside || Panel.busy()))) {
    Panel.render_visibility()
    return
  }

  Panel.hovering = false
  bone.send(`hover_end`)
  Panel.render_visibility()
}

// True while something on the panel is in use: a focused text field or an open popup
Panel.busy = () => {
  let active = DOM.active()
  let typing = document.hasFocus() && active && (active.id === `url` || active.id === `find_input`)
  return Boolean(typing) || Popups.any_open()
}

// With auto-hide, tuck the panel away unless the mouse is on it or it is in use. A hidden
// panel (--hide-panel, kiosk) goes away completely and only shows while it is in use.
Panel.render_visibility = () => {
  let away = !Panel.hovering && !Panel.busy()
  DOM.toggle_class(`#panel`, `tucked`, App.state.auto_hide_panel && !App.state.panel_hidden && away)
  DOM.toggle_class(`#panel`, `gone`, App.state.panel_hidden && away)

  // A message that waited for the panel to come out starts its time now
  if (!Panel.out_of_sight() && !Panel.notice_timer && DOM.class(`#panel_notice`, `visible`)) {
    Panel.start_notice_timer()
  }
}

// True while the panel is tucked away or hidden
Panel.out_of_sight = () => {
  return DOM.class(`#panel`, `tucked gone`)
}

// Show a short message in the panel for a few seconds. While the panel is tucked away
// the message waits, and its time starts when the panel comes out.
Panel.notice = (text) => {
  let el = DOM.el(`#panel_notice`)
  el.textContent = text
  el.title = text
  DOM.add_class(el, `visible`)
  clearTimeout(Panel.notice_timer)
  Panel.notice_timer = null

  if (!Panel.out_of_sight()) {
    Panel.start_notice_timer()
  }
}

// Hide the message after a few seconds
Panel.start_notice_timer = () => {
  Panel.notice_timer = setTimeout(() => {
    Panel.notice_timer = null
    DOM.remove_class(`#panel_notice`, `visible`)
  }, Panel.notice_ms)
}

// Draw the panel from the state
Panel.render = () => {
  let tile = App.focused_tile()
  let count = App.state.tiles.length
  let focused = DOM.el(`#panel_focused`)
  focused.textContent = tile ? `${tile.num}/${count}` : `-`
  DOM.toggle_class(focused, `single`, count < 2)
  DOM.toggle_class(focused, `maximized`, Boolean(App.state.maximized))
  DOM.toggle_class(`#panel_back`, `disabled`, !tile || !tile.can_go_back)
  let zoom = tile ? tile.zoom : 1
  DOM.el(`#panel_zoom_label`).textContent = zoom === 1 ? `` : `${Math.round(zoom * 100)}%`
  Panel.render_spaces()
  Panel.render_mute(tile)
  Panel.render_visibility()
}

// Show the mute button while the focused tile is muted or playing sound
Panel.render_mute = (tile) => {
  let el = DOM.el(`#panel_mute`)

  if (!tile || (!tile.muted && !tile.audible)) {
    DOM.hide(el)
    return
  }

  let icon = tile.muted ? `volume_off` : `volume`

  if (el.dataset.icon !== icon) {
    el.dataset.icon = icon
    el.innerHTML = Icons.svg(icon)
  }

  DOM.toggle_class(el, `muted`, tile.muted)
  DOM.show(el)
}

// Draw the list of spaces
Panel.render_spaces = () => {
  let root = DOM.el(`#spaces`)
  DOM.empty(root)

  for (let space of App.state.spaces) {
    let el = DOM.create(`div`, `space_item`)
    el.dataset.id = space.id
    el.textContent = space.label
    DOM.toggle_class(el, `current`, space.id === App.state.current_space)
    DOM.toggle_class(el, `preset`, Boolean(space.preset_name))
    root.append(el)
  }
}
