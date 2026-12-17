// The recent list (global history with a filter) and the focused tile's own history
const Recent = {}
Recent.items = []
Recent.selected = 0
Recent.request = 0
Recent.timer = null
Recent.delay = 120

// Create the popups and listen for the shortcuts
Recent.init = () => {
  Recent.popup = Popups.create({ id: `recent`, window_width: `640px` })
  Recent.history_popup = Popups.create({ id: `tile_history`, window_width: `560px` })
  bone.on(`show_recent`, Recent.show)
  bone.on(`show_tile_history`, Recent.show_tile_history)
}

// Make a list row for a page: favicon, title and URL
Recent.make_item = (item, cls) => {
  let el = DOM.create(`div`, `page_item ${cls}`)
  let icon = DOM.create(`div`, `page_icon`)

  if (item.favicon) {
    let img = DOM.create(`img`)
    img.src = item.favicon
    DOM.ev(img, `error`, () => img.remove())
    icon.append(img)
  }

  let text = DOM.create(`div`, `page_text`)
  let title = Popups.el(`div`, `page_title`, item.title || item.url)
  let url = Popups.el(`div`, `page_url`, item.url)
  text.append(title, url)
  el.append(icon, text)
  el.title = item.url
  return el
}

// Show the recent list with a filter input
Recent.show = () => {
  let root = Popups.el(`div`, `recent`)
  let input = DOM.create(`input`, `text_input`)
  input.placeholder = `Filter recent pages`
  input.spellcheck = false
  let list = Popups.el(`div`, `page_list`)
  root.append(Popups.el(`div`, `popup_title`, `Recent`), input, list)
  Popups.show(Recent.popup, root)
  input.focus()

  DOM.ev(input, `input`, () => {
    clearTimeout(Recent.timer)
    Recent.timer = setTimeout(Recent.load, Recent.delay)
  })

  DOM.ev(input, `keydown`, (e) => {
    if (e.key === `ArrowDown` || e.key === `ArrowUp`) {
      Recent.move(e.key === `ArrowDown` ? 1 : -1)
      e.preventDefault()
    }
    else if (e.key === `Enter` && Recent.items[Recent.selected]) {
      Recent.choose(Recent.items[Recent.selected].url)
      e.preventDefault()
    }
  })

  DOM.delegate(list, `click`, `.page_item`, (e, el) => {
    Recent.choose(Recent.items[parseInt(el.dataset.index)].url)
  })

  Recent.load()
}

// Load matches for the filter text and draw them
Recent.load = async () => {
  let input = DOM.el(`.recent .text_input`)

  if (!input) {
    return
  }

  let request = ++Recent.request
  let items = await bone.invoke(`recent`, input.value)

  if (request !== Recent.request) {
    return
  }

  let list = DOM.el(`.recent .page_list`)
  Recent.items = items
  Recent.selected = 0
  DOM.empty(list)

  if (items.length === 0) {
    list.append(Popups.el(`div`, `help`, input.value ? `Nothing matches.` : `No pages visited yet.`))
    return
  }

  for (let [i, item] of items.entries()) {
    let el = Recent.make_item(item, `recent_item`)
    el.dataset.index = i
    DOM.toggle_class(el, `selected`, i === 0)
    list.append(el)
  }
}

// Move the selection in the recent list
Recent.move = (dir) => {
  let next = Recent.selected + dir

  if (next < 0 || next >= Recent.items.length) {
    return
  }

  Recent.selected = next

  for (let el of DOM.els(`.recent .page_item`)) {
    let on = parseInt(el.dataset.index) === next
    DOM.toggle_class(el, `selected`, on)

    if (on) {
      el.scrollIntoView({ block: `nearest` })
    }
  }
}

// Open a page from the list. If another tile already shows it, offer to go there.
Recent.choose = async (url) => {
  let where = await bone.invoke(`find_open`, url)
  Recent.popup.close()

  if (!where) {
    bone.send(`open_url`, url)
    return
  }

  let place = where.current ? `tile ${where.num}` : `tile ${where.num} of space ${where.label}`

  Popups.ask(`This page is already open in ${place}.`, [
    { text: `Go there`, run: () => bone.send(`go_to_tile`, { space: where.space, tile: where.tile }) },
    { text: `Open here`, run: () => bone.send(`open_url`, url) },
  ])
}

// Show the focused tile's history, newest first
Recent.show_tile_history = async () => {
  let entries = await bone.invoke(`tile_history`)
  let root = Popups.el(`div`, `tile_history`)
  let list = Popups.el(`div`, `page_list`)
  root.append(Popups.el(`div`, `popup_title`, `History of this tile`), list)

  for (let entry of entries) {
    let el = Recent.make_item(entry, `history_item`)
    DOM.toggle_class(el, `current`, entry.current)

    DOM.ev(el, `click`, () => {
      Recent.history_popup.close()

      if (!entry.current) {
        bone.send(`history_go`, entry.index)
      }
    })

    list.append(el)
  }

  Popups.show(Recent.history_popup, root)
}
