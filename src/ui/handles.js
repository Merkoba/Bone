// Resize handles in the gaps, the focus frame and the ghost dimming.
// The UI view sits below the tiles, so all of this only shows in the gaps, unless raised.
const Handles = {}
Handles.drag = null
Handles.last_click = null
Handles.last_json = ``
Handles.double_click_ms = 350
Handles.min_length = 40

// Wire handle dragging
Handles.init = () => {
  DOM.delegate(`#handles`, `pointerdown`, `.handle`, (e, el) => {
    if (e.button === 0) {
      Handles.on_down(e, el)
    }
  })
}

// Draw handles, frame and ghosts from the state
Handles.render = () => {
  Handles.render_handles()
  Handles.render_frame()
  Handles.render_ghosts()
}

// Draw the handles. Skipped while dragging or when nothing moved, so pointer capture survives.
Handles.render_handles = () => {
  let json = JSON.stringify(App.state.handles)

  if (Handles.drag || json === Handles.last_json) {
    return
  }

  Handles.last_json = json
  let root = DOM.el(`#handles`)
  DOM.empty(root)

  for (let h of App.state.handles) {
    let el = DOM.create(`div`, `handle ${h.mode}`)
    el.dataset.id = h.id
    Handles.place(el, h)
    root.append(el)
  }
}

// Draw a frame around the focused tile; only the part in the gaps shows
Handles.render_frame = () => {
  let frame = DOM.el(`#frame`)
  let tile = App.focused_tile()

  if (!tile || !tile.rect || App.state.tiles.length < 2 || App.state.gap < 2) {
    DOM.hide(frame)
    return
  }

  let pad = Math.min(3, Math.floor(App.state.gap / 2))
  let r = tile.rect
  Handles.place(frame, { x: r.x - pad, y: r.y - pad, width: r.width + pad * 2, height: r.height + pad * 2 })
  frame.style.borderWidth = `${pad}px`
  DOM.show(frame)
}

// Dim every tile except the focused one while the panel or a popup is in use (1.0's ghost effect)
Handles.render_ghosts = () => {
  let root = DOM.el(`#ghosts`)
  DOM.empty(root)

  if (!App.state.ghost) {
    return
  }

  for (let tile of App.state.tiles) {
    if (tile.id === App.state.focused || !tile.rect) {
      continue
    }

    let el = DOM.create(`div`, `ghost`)
    Handles.place(el, tile.rect)
    root.append(el)
  }
}

// Position an element at a rectangle
Handles.place = (el, rect) => {
  el.style.left = `${rect.x}px`
  el.style.top = `${rect.y}px`
  el.style.width = `${rect.width}px`
  el.style.height = `${rect.height}px`
}

// Start a drag, or reset the handle on a double click
Handles.on_down = (e, el) => {
  let handle = App.state.handles.find((h) => h.id === el.dataset.id)

  if (!handle) {
    return
  }

  let now = Date.now()
  let last = Handles.last_click

  if (last && last.id === handle.id && now - last.time < Handles.double_click_ms) {
    Handles.last_click = null
    bone.send(`reset_handle`, handle.id)
    return
  }

  Handles.last_click = { id: handle.id, time: now }
  el.setPointerCapture(e.pointerId)
  let horizontal = handle.mode === `horizontal`
  let start = horizontal ? e.clientX : e.clientY

  // How far the handle may move before an item gets smaller than the minimum
  let low = Math.min(Handles.min_length, (handle.lengths[0] + handle.lengths[1]) / 2)
  let min = -(handle.lengths[0] - low)
  let max = handle.lengths[1] - low

  Handles.drag = { handle, el, start, min, max, delta: 0 }
  DOM.add_class(el, `active`)
  DOM.add_class(document.body, `dragging_${handle.mode}`)
  Handles.draw_line()
  DOM.show(`#drag_line`)
  bone.send(`drag_start`)

  let off_move = DOM.ev(el, `pointermove`, (ev) => {
    let pos = horizontal ? ev.clientX : ev.clientY
    Handles.drag.delta = Math.min(max, Math.max(min, pos - start))
    Handles.draw_line()
  })

  let off_up = DOM.evs(el, `pointerup pointercancel`, () => {
    off_move()
    off_up()
    Handles.end_drag()
  })
}

// Draw the preview line where the handle would land
Handles.draw_line = () => {
  let { handle, delta } = Handles.drag
  let line = DOM.el(`#drag_line`)

  if (handle.mode === `horizontal`) {
    Handles.place(line, { x: handle.x + delta, y: handle.y, width: handle.width, height: handle.height })
  }
  else {
    Handles.place(line, { x: handle.x, y: handle.y + delta, width: handle.width, height: handle.height })
  }
}

// Apply the new size on release, like 1.0
Handles.end_drag = () => {
  let { handle, el, delta } = Handles.drag
  Handles.drag = null
  DOM.remove_class(el, `active`)
  DOM.remove_class(document.body, `dragging_horizontal dragging_vertical`)
  DOM.hide(`#drag_line`)

  if (delta !== 0) {
    Handles.last_click = null
    bone.send(`resize`, { id: handle.id, delta: Math.round(delta) })
  }

  bone.send(`drag_end`)
}
