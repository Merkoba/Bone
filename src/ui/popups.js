// Msg popups. Every popup raises the UI view above the tiles while open.
const Popups = {}

// Create a Msg instance that tells main when the UI must be raised or lowered
Popups.create = (options = {}) => {
  return Msg.factory({
    class: `bone`,
    ...options,
    after_show: (instance) => {
      bone.send(`overlay_open`)
      Panel.render_visibility()

      if (options.after_show) {
        options.after_show(instance)
      }
    },
    after_last_closed: (instance) => {
      bone.send(`overlay_closed`)
      Panel.check_hover()

      if (options.after_last_closed) {
        options.after_last_closed(instance)
      }
    },
  })
}

// Create the popups
Popups.init = () => {
  Popups.menu = Popups.create({ id: `menu`, window_width: `560px` })
  Popups.swap = Popups.create({ id: `swap`, window_width: `480px` })
  Popups.space_options = Popups.create({ id: `space_options`, window_width: `440px` })
  Popups.preset = Popups.create({ id: `preset`, window_width: `420px` })
  Popups.presets = Popups.create({ id: `presets`, window_width: `520px` })
  Popups.about = Popups.create({ id: `about`, window_width: `440px` })
  Popups.confirm_box = Popups.create({ id: `confirm`, window_width: `400px`, zStack_level: 2 })
}

// True if any popup is open
Popups.any_open = () => {
  return Boolean(Msg.msg) && Msg.msg.any_open()
}

// Redraw popups whose content follows the state
Popups.refresh = () => {
  if (Popups.presets.is_open()) {
    Popups.render_presets()
  }

  Prefs.refresh()
}

// Show a popup with a DOM element as its content
Popups.show = (popup, el) => {
  popup.show()
  popup.set(``)
  popup.content.append(el)
}

// Make an element with a class and text
Popups.el = (type, cls, text = ``) => {
  let el = DOM.create(type, cls)
  el.textContent = text
  return el
}

// Make a button
Popups.button = (text, on_click, cls = ``) => {
  let el = Popups.el(`div`, `button ${cls}`, text)
  DOM.ev(el, `click`, on_click)
  return el
}

// Make a labelled checkbox
Popups.checkbox = (text, checked, on_change) => {
  let label = Popups.el(`label`, `checkbox`)
  let box = DOM.create(`input`)
  box.type = `checkbox`
  box.checked = checked
  DOM.ev(box, `change`, () => on_change(box.checked))
  label.append(box, document.createTextNode(text))
  return { label, box }
}

// Ask a question with buttons. `choices` is [{text, run}]; a Cancel button is added.
Popups.ask = (message, choices) => {
  let root = Popups.el(`div`, `confirm`)
  root.append(Popups.el(`div`, `confirm_text`, message))
  let row = Popups.el(`div`, `button_row`)

  for (let choice of choices) {
    row.append(Popups.button(choice.text, () => {
      Popups.confirm_box.close()
      choice.run()
    }))
  }

  row.append(Popups.button(`Cancel`, () => Popups.confirm_box.close(), `quiet`))
  root.append(row)
  Popups.show(Popups.confirm_box, root)
}

// Ask a yes/no question
Popups.confirm = (message, yes_text, on_yes) => {
  Popups.ask(message, [{ text: yes_text, run: on_yes }])
}

// Show the main menu: layouts, the layout creator, presets, settings, about and exit
Popups.show_menu = () => {
  let root = Popups.el(`div`, `menu`)
  root.append(Popups.el(`div`, `popup_title`, `Layout`))
  let grid = Popups.el(`div`, `layout_grid`)

  for (let item of App.info.layouts) {
    let button = Popups.el(`div`, `layout_item`)
    button.title = item.name.replace(/_/g, ` `)
    button.append(Popups.layout_preview(item.tree))
    DOM.ev(button, `click`, () => Popups.pick_layout(item.name))
    grid.append(button)
  }

  // Each button closes the menu, then opens its popup
  let open = (text, fn) => {
    return Popups.button(text, () => {
      Popups.menu.close()
      fn()
    })
  }

  let bottom = Popups.el(`div`, `menu_bottom`)
  bottom.append(Popups.el(`div`, `menu_version`, `Bone ${App.info.version}`))
  let buttons = Popups.el(`div`, `button_row`)

  buttons.append(
    open(`Create`, Creator.show),
    open(`Presets`, Popups.show_presets),
    open(`Settings`, Prefs.show),
    open(`About`, Popups.show_about),
    Popups.button(`Exit`, () => bone.send(`quit`)),
  )

  bottom.append(buttons)
  root.append(grid, bottom)
  Popups.show(Popups.menu, root)
}

// Show the About popup: icon, maker, versions and the 1.0 story
Popups.show_about = () => {
  let root = Popups.el(`div`, `about`)
  let icon = DOM.create(`img`, `about_icon`)
  icon.src = `../../assets/icon.png`
  root.append(icon, Popups.el(`div`, `popup_title`, `Bone ${App.info.version}`))
  root.append(Popups.el(`div`, `help center`, `Made by Merkoba`))
  root.append(Popups.el(`div`, `help center`, `Electron ${App.info.electron} · Chromium ${App.info.chrome}`))

  let story = [
    `It’s lonely at the top said Istma to a picture of himself.`,
    `Why said the picture, you have me and the others.`,
    `You wouldn’t understand, you come alive when needed.`,
    `A four legged car arrived and took Istma for a ride.`,
    `Do you feel like flying today asked the car.`,
    `They both laughed at the old joke.`,
  ]

  let text = Popups.el(`div`, `about_story`)

  for (let line of story) {
    text.append(Popups.el(`div`, ``, line))
  }

  root.append(text)
  Popups.show(Popups.about, root)
}

// Apply a layout and close the menu
Popups.pick_layout = (name) => {
  Popups.menu.close()
  bone.send(`set_layout`, name)
}

// Draw a small preview of a layout tree with nested flex boxes
Popups.layout_preview = (node) => {
  if (!node.items) {
    return DOM.create(`div`, `preview_leaf`)
  }

  let box = DOM.create(`div`, `preview_box ${node.mode}`)

  for (let item of node.items) {
    box.append(Popups.layout_preview(item))
  }

  return box
}

// Show the list of tiles the focused tile can swap places with
Popups.show_swap = () => {
  let focused = App.focused_tile()
  let others = App.state.tiles.filter((tile) => tile.id !== App.state.focused)

  if (!focused || others.length === 0) {
    return
  }

  let root = Popups.el(`div`, `swap`)
  root.append(Popups.el(`div`, `popup_title`, `Swap tile ${focused.num} with`))

  for (let tile of others) {
    let item = Popups.el(`div`, `list_item`)
    item.append(Popups.el(`span`, `list_num`, tile.num), Popups.el(`span`, `list_text`, tile.title || tile.url))

    DOM.ev(item, `click`, () => {
      Popups.swap.close()
      bone.send(`swap_tiles`, { a: focused.id, b: tile.id })
    })

    root.append(item)
  }

  Popups.show(Popups.swap, root)
}

// Show the space options: new, duplicate, presets and the close actions
Popups.show_space_options = () => {
  let id = App.state.current_space
  let root = Popups.el(`div`, `space_options`)

  // Each button closes the popup, then runs its command
  let action = (text, cmd, args) => {
    return Popups.button(text, () => {
      Popups.space_options.close()
      bone.send(cmd, args)
    })
  }

  let make = Popups.el(`div`, `space_grid`)

  make.append(
    action(`New space`, `new_space`),
    action(`Duplicate`, `duplicate_space`),
    Popups.button(`Presets`, () => {
      Popups.space_options.close()
      Popups.show_presets()
    }),
  )

  let close = Popups.el(`div`, `space_grid five`)

  close.append(
    action(`This`, `close_space`, { id, which: `this` }),
    action(`Left`, `close_space`, { id, which: `left` }),
    action(`Right`, `close_space`, { id, which: `right` }),
    action(`Others`, `close_space`, { id, which: `others` }),
    action(`All`, `close_space`, { id, which: `all` }),
  )

  root.append(Popups.el(`div`, `popup_title`, `Space`), make, Popups.el(`div`, `section_title`, `Close`), close)
  Popups.show(Popups.space_options, root)
}

// Show the preset form for the current space: save it as a preset, or manage its preset
Popups.show_preset = () => {
  let preset = App.state.preset
  let root = Popups.el(`div`, `preset_form`)
  let title = preset ? `Preset` : `Save space as preset`
  let input = DOM.create(`input`, `text_input`)
  input.placeholder = `Preset name`
  input.value = preset ? preset.name : ``
  input.spellcheck = false

  // For a linked space the switches change the preset right away; otherwise they go with Save
  let flag = (text, key) => {
    let value = preset ? preset[key] : false

    return Popups.checkbox(text, value, (checked) => {
      if (preset) {
        bone.send(`preset_flag`, { name: preset.name, key, value: checked })
      }
    })
  }

  let autostart = flag(`Autostart`, `autostart`)
  let autoupdate = flag(`Autoupdate`, `autoupdate`)
  let flags = Popups.el(`div`, `flags`)
  flags.append(autostart.label, autoupdate.label)
  let buttons = Popups.el(`div`, `button_row`)
  let save = () => Popups.save_preset(input.value.trim(), autostart.box.checked, autoupdate.box.checked)
  buttons.append(Popups.button(preset ? `Save` : `Save preset`, save))

  if (preset) {
    buttons.append(
      Popups.button(`Delete`, () => {
        Popups.confirm(`Delete preset "${preset.name}"?`, `Delete`, () => {
          Popups.preset.close()
          bone.send(`delete_preset`, preset.name)
        })
      }, `danger`),
    )
  }

  DOM.ev(input, `keydown`, (e) => {
    if (e.key === `Enter`) {
      save()
    }
  })

  let help = Popups.el(`div`, `help`, preset ?
    `Save stores this space in the preset. Change the name to rename it or save a new preset.` :
    `Autostart opens the preset when Bone starts. Autoupdate saves changes back to the preset.`)

  root.append(Popups.el(`div`, `popup_title`, title), input, flags, buttons, help)
  Popups.show(Popups.preset, root)
  input.focus()
  input.select()
}

// Save from the preset form: update, rename, save as new, or overwrite after asking
Popups.save_preset = (name, autostart, autoupdate) => {
  let preset = App.state.preset

  if (!name) {
    return
  }

  let done = (cmd, args) => {
    Popups.preset.close()
    bone.send(cmd, args)
  }

  let save_new = () => done(`save_preset`, { name, autostart, autoupdate })
  let taken = App.state.presets.some((p) => p.name === name)

  if (preset && name === preset.name) {
    done(`update_preset`)
  }
  else if (preset && !taken) {
    Popups.ask(`Rename "${preset.name}" to "${name}", or save a new preset?`, [
      { text: `Rename`, run: () => done(`rename_preset`, { old_name: preset.name, name }) },
      { text: `New preset`, run: save_new },
    ])
  }
  else if (taken) {
    Popups.confirm(`A preset named "${name}" exists. Replace it with this space?`, `Replace`, save_new)
  }
  else {
    save_new()
  }
}

// Show the presets list
Popups.show_presets = () => {
  Popups.presets.show()
  Popups.render_presets()
}

// Draw the presets list: open here or in a new space, and the autostart order
Popups.render_presets = () => {
  let root = Popups.el(`div`, `presets`)
  let presets = App.state.presets
  root.append(Popups.el(`div`, `popup_title`, `Presets`))

  if (presets.length === 0) {
    root.append(Popups.el(`div`, `help`, `No presets yet. Click the current space in the panel to save it as one.`))
  }

  // Each action closes the popup, then opens the preset
  let open = (name, new_space) => {
    Popups.presets.close()
    bone.send(`open_preset`, { name, new_space })
  }

  for (let preset of presets) {
    let item = Popups.el(`div`, `list_item`)
    let text = Popups.el(`span`, `list_text`, preset.name)
    let info = Popups.el(`span`, `list_info`, `${preset.tiles} tile${preset.tiles === 1 ? `` : `s`}`)
    let row = Popups.el(`div`, `button_row small`)
    row.append(Popups.button(`Here`, () => open(preset.name, false)), Popups.button(`New space`, () => open(preset.name, true)))
    item.append(text, info, row)
    root.append(item)
  }

  let files = Popups.el(`div`, `button_row presets_files`)

  files.append(
    Popups.button(`Import`, () => bone.send(`presets_import`), `quiet`),
    Popups.button(`Export`, () => bone.send(`presets_export`), `quiet`),
  )

  root.append(files)
  let autostart = presets.filter((p) => p.autostart).sort((a, b) => a.autostart_order - b.autostart_order)

  if (autostart.length > 0) {
    root.append(Popups.el(`div`, `section_title`, `Autostart order`))

    for (let [i, preset] of autostart.entries()) {
      let item = Popups.el(`div`, `list_item`)
      let up = Popups.icon_button(`up`, () => bone.send(`move_autostart`, { name: preset.name, dir: -1 }), i === 0)
      let down = Popups.icon_button(`down`, () => bone.send(`move_autostart`, { name: preset.name, dir: 1 }), i === autostart.length - 1)
      item.append(Popups.el(`span`, `list_num`, i + 1), Popups.el(`span`, `list_text`, preset.name), up, down)
      root.append(item)
    }
  }

  Popups.presets.set(``)
  Popups.presets.content.append(root)
}

// Make a small icon button, optionally disabled
Popups.icon_button = (icon, on_click, disabled = false) => {
  let el = Popups.el(`div`, `icon_button`)
  el.innerHTML = Icons.svg(icon)
  DOM.toggle_class(el, `disabled`, disabled)

  if (!disabled) {
    DOM.ev(el, `click`, on_click)
  }

  return el
}
