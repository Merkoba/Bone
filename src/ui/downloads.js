// Downloads: an indicator in the panel, the downloads list, and the "save to" chooser
// for links, images and videos from the context menu
const Downloads = {}

// Create the popups and wire the panel indicator
Downloads.init = () => {
  Downloads.popup = Popups.create({ id: `downloads`, window_width: `520px` })
  Downloads.chooser = Popups.create({ id: `choose_download`, window_width: `480px` })
  DOM.ev(`#panel_downloads`, `click`, Downloads.show)
  DOM.ev(`#panel_downloads`, `middle_click`, () => bone.send(`downloads_clear`))
  bone.on(`choose_download`, Downloads.choose)
}

// Show the indicator while there are downloads: overall progress, or how many finished
Downloads.render = () => {
  let items = App.state.downloads
  let indicator = DOM.el(`#panel_downloads`)

  if (items.length === 0) {
    DOM.hide(indicator)
    return
  }

  let active = items.filter((d) => d.state === `progressing`)
  let text = DOM.el(`#panel_downloads_text`)

  if (active.length > 0) {
    let total = active.reduce((sum, d) => sum + d.total, 0)
    let received = active.reduce((sum, d) => sum + d.received, 0)
    text.textContent = total > 0 ? `${Math.floor(received / total * 100)}%` : `…`
  }
  else {
    text.textContent = `${items.length}`
  }

  DOM.toggle_class(indicator, `active`, active.length > 0)
  DOM.show(indicator)

  if (Downloads.popup.is_open()) {
    Downloads.draw()
  }
}

// Show the downloads list
Downloads.show = () => {
  Downloads.popup.show()
  Downloads.draw()
}

// Draw the downloads list
Downloads.draw = () => {
  let root = Popups.el(`div`, `downloads`)
  root.append(Popups.el(`div`, `popup_title`, `Downloads`))

  for (let d of App.state.downloads) {
    let item = Popups.el(`div`, `list_item`)
    let text = Popups.el(`div`, `list_text`)
    text.append(Popups.el(`div`, `download_name`, d.name), Popups.el(`div`, `list_info`, Downloads.status(d)))
    let row = Popups.el(`div`, `button_row small`)

    if (d.state === `progressing`) {
      row.append(Popups.button(`Cancel`, () => bone.send(`download_cancel`, d.id)))
    }
    else if (d.state === `completed`) {
      row.append(Popups.button(`Show`, () => bone.send(`download_show`, d.id)))
    }

    item.append(text, row)
    root.append(item)
  }

  let bottom = Popups.el(`div`, `button_row`)
  bottom.append(Popups.button(`Clear finished`, () => bone.send(`downloads_clear`)))
  root.append(bottom)
  Downloads.popup.set(``)
  Downloads.popup.content.append(root)
}

// One line about a download's state
Downloads.status = (d) => {
  if (d.state === `progressing`) {
    let size = d.total > 0 ? ` of ${Downloads.size(d.total)}` : ``
    let percent = d.total > 0 ? `${Math.floor(d.received / d.total * 100)}% · ` : ``
    return `${percent}${Downloads.size(d.received)}${size}`
  }

  return { completed: `Done · ${Downloads.size(d.received)}`, cancelled: `Cancelled`, interrupted: `Failed` }[d.state] || d.state
}

// Human readable size
Downloads.size = (bytes) => {
  let units = [`B`, `KB`, `MB`, `GB`]
  let value = bytes
  let unit = 0

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }

  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

// Ask where to save a URL from the context menu: a remembered folder, the Downloads
// folder, or the Save As dialog
Downloads.choose = (args) => {
  let root = Popups.el(`div`, `choose_download`)
  let name = args.url.split(/[?#]/)[0].split(`/`).pop() || args.url
  root.append(Popups.el(`div`, `popup_title`, `Save`), Popups.el(`div`, `help center`, name))

  // Each choice closes the popup, then starts the download
  let save = (extra) => {
    Downloads.chooser.close()
    bone.send(`download_save`, { tile: args.tile, url: args.url, ...extra })
  }

  let folders = [...App.state.download_locations]

  if (!folders.includes(App.info.downloads_dir)) {
    folders.push(App.info.downloads_dir)
  }

  for (let dir of folders) {
    let item = Popups.el(`div`, `list_item clickable`)
    let text = Popups.el(`span`, `list_text path_text`)

    // Paths are cut at the start, so the folder names at the end stay readable
    text.append(Popups.el(`bdi`, ``, dir))

    item.title = dir
    item.append(text)
    DOM.ev(item, `click`, () => save({ dir }))
    root.append(item)
  }

  let row = Popups.el(`div`, `button_row`)
  row.append(Popups.button(`Save As…`, () => save({ dialog: true })))

  if (App.state.download_locations.length > 0) {
    row.append(Popups.button(`Forget folders`, () => {
      Downloads.chooser.close()
      bone.send(`download_locations_clear`)
    }, `quiet`))
  }

  root.append(row)
  Popups.show(Downloads.chooser, root)
}
