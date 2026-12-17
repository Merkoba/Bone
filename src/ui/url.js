// The URL bar: shows the focused tile's URL, Enter loads what was typed, and a dropdown
// suggests pages from history. While the URL bar has focus the UI view is raised above the
// tiles, so the dropdown can cover them and the other tiles dim.
const Url = {}
Url.select_on_mouseup = false
Url.items = []
Url.selected = -1
Url.open = false
Url.request = 0

// Wire the URL input and the suggestions
Url.init = () => {
  let input = DOM.el(`#url`)
  let box = DOM.el(`#suggest`)
  DOM.ev(input, `keydown`, Url.on_key)
  DOM.ev(input, `input`, Url.update)

  // Select everything on focus, and keep the selection when focus came from a click
  DOM.ev(input, `focus`, () => {
    input.select()
    Url.select_on_mouseup = true
    bone.send(`url_focus`)
    Url.update()
  })

  DOM.ev(input, `mouseup`, (e) => {
    if (Url.select_on_mouseup) {
      Url.select_on_mouseup = false
      e.preventDefault()
    }
  })

  DOM.ev(input, `blur`, () => {
    Url.hide()
    Url.render(true)
    bone.send(`url_blur`)
    Panel.check_hover()
  })

  // Wheel over the left half of the panel cycles tiles, over the right half spaces, like 1.0
  DOM.ev(input, `wheel`, (e) => {
    let left = e.clientX < DOM.el(`#panel`).clientWidth / 2
    let back = Panel.wheel_dir(e) < 0

    if (left) {
      bone.send(back ? `prev_tile` : `next_tile`)
    }
    else {
      bone.send(back ? `prev_space` : `next_space`)
    }
  })

  // Keep focus in the input while clicking a suggestion
  DOM.ev(box, `mousedown`, (e) => e.preventDefault())

  DOM.delegate(box, `click`, `.suggest_item`, (e, el) => {
    Url.go(Url.items[parseInt(el.dataset.index)].url, true)
  })

  bone.on(`focus_url`, () => {
    input.focus()
    input.select()
  })
}

// Keys in the URL input: arrows move through suggestions, Enter opens, Escape backs out
Url.on_key = (e) => {
  if (e.key === `ArrowDown` || e.key === `ArrowUp`) {
    Url.move(e.key === `ArrowDown` ? 1 : -1)
    e.preventDefault()
  }
  else if (e.key === `Enter`) {
    let item = Url.items[Url.selected]

    if (item) {
      Url.go(item.url, true)
    }
    else {
      Url.go(DOM.el(`#url`).value, false)
    }

    e.preventDefault()
  }
  else if (e.key === `Escape`) {
    if (Url.open) {
      Url.hide()
    }
    else {
      bone.send(`focus_tile`, App.state.focused)
    }

    e.preventDefault()
  }
}

// Load a suggestion (an exact URL) or what was typed
Url.go = (value, exact) => {
  Url.hide()
  bone.send(exact ? `open_url` : `navigate`, value)
}

// Ask main for suggestions for the current text. Late answers to old text are dropped.
Url.update = async () => {
  let input = DOM.el(`#url`)
  let request = ++Url.request
  let items = await bone.invoke(`suggest`, input.value)

  if (request !== Url.request || DOM.active() !== input) {
    return
  }

  Url.items = items
  Url.selected = -1
  Url.draw()
}

// Draw the dropdown, or hide it when there is nothing to suggest
Url.draw = () => {
  let box = DOM.el(`#suggest`)
  let input = DOM.el(`#url`)

  if (Url.items.length === 0) {
    Url.hide()
    return
  }

  DOM.empty(box)

  for (let [i, item] of Url.items.entries()) {
    let el = Recent.make_item(item, `suggest_item`)
    el.dataset.index = i
    DOM.toggle_class(el, `selected`, i === Url.selected)
    box.append(el)
  }

  box.style.left = `${input.offsetLeft}px`
  box.style.width = `${input.offsetWidth}px`
  DOM.show(box)
  Url.open = true
}

// Move the selection; going above the first item returns to the typed text
Url.move = (dir) => {
  if (!Url.open) {
    return
  }

  let next = Url.selected + dir

  if (next < -1 || next >= Url.items.length) {
    return
  }

  Url.selected = next

  for (let el of DOM.els(`.suggest_item`)) {
    DOM.toggle_class(el, `selected`, parseInt(el.dataset.index) === next)
  }
}

// Close the dropdown and drop its selection, so Enter loads what was typed
Url.hide = () => {
  DOM.hide(`#suggest`)
  Url.request += 1
  Url.open = false
  Url.selected = -1
}

// Show the focused tile's URL, unless the user is typing
Url.render = (force = false) => {
  let input = DOM.el(`#url`)

  // The field stays the active element after focus moves to a tile, so also check
  // that the UI view itself has focus
  if (!force && DOM.active() === input && document.hasFocus()) {
    return
  }

  let tile = App.focused_tile()
  input.value = tile ? tile.url : ``
  input.title = tile ? tile.title : ``
}
