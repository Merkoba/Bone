// The settings popup. Main checks every value; refused values are marked in red.
const Prefs = {}

// Permissions a site can be allowed, with a short explanation for the list
Prefs.permission_names = {
  media: `Camera and microphone`,
  notifications: `Notifications`,
  geolocation: `Location`,
  'clipboard-read': `Read the clipboard`,
  'display-capture': `Screen sharing`,
  midi: `MIDI devices`,
  pointerLock: `Lock the mouse pointer`,
  keyboardLock: `Capture the keyboard`,
  'idle-detection': `Know when you are idle`,
  'window-management': `Window placement`,
}

// Create the popup
Prefs.init = () => {
  Prefs.popup = Popups.create({ id: `settings`, window_width: `560px` })
}

// Show the settings
Prefs.show = () => {
  let s = App.state.settings
  let root = Popups.el(`div`, `settings`)
  root.append(Popups.el(`div`, `popup_title`, `Settings`))
  root.append(Popups.el(`div`, `section_title`, `Look`))

  let theme = Prefs.row(`Theme colour`, Prefs.input(`color`, s.theme, (el) => Prefs.set(`theme`, el.value, el), `input`))
  let handle = Prefs.input(`number`, s.resize_handle_size, (el) => Prefs.set(`resize_handle_size`, parseInt(el.value), el))
  handle.min = 1
  handle.max = 40

  root.append(
    theme,
    Prefs.check(`Auto-hide the panel`, `auto_hide_panel`),
    Prefs.check(`Dim other tiles while using the panel`, `ghost_tiles`),
    Prefs.row(`Gap between tiles (px)`, handle),
    Popups.el(`div`, `section_title`, `Behaviour`),
    Prefs.check(`Wrap around when cycling tiles`, `wrap_on_tile_cycle`),
    Prefs.check(`Wrap around when cycling spaces`, `wrap_on_space_cycle`),
  )

  let zoom = Prefs.input(`number`, Math.round(s.zoom_step * 100), (el) => Prefs.set(`zoom_step`, parseInt(el.value) / 100, el))
  zoom.min = 1
  zoom.max = 100
  root.append(Prefs.row(`Zoom step (%)`, zoom))
  root.append(Prefs.text(`Start page`, `startpage`, `https://…`))
  root.append(Prefs.text(`Search page`, `searchpage`, `https://…?q=%s`))
  root.append(Popups.el(`div`, `help`, `In the search page, %s is replaced by what you search for.`))
  root.append(Popups.el(`div`, `section_title`, `Blocking`))
  let adblock = DOM.create(`select`, `setting_input`)

  for (let [value, text] of [[`full`, `Ads, trackers and empty ad boxes`], [`network`, `Ads and trackers`], [`off`, `Nothing`]]) {
    let option = DOM.create(`option`)
    option.value = value
    option.textContent = text
    option.selected = s.adblock === value
    adblock.append(option)
  }

  DOM.ev(adblock, `change`, () => Prefs.set(`adblock`, adblock.value, adblock))
  root.append(Prefs.row(`Block`, adblock))
  root.append(Popups.el(`div`, `help`, `Uses Ghostery's filter lists, updated weekly. Hiding empty ad boxes adds a small isolated script to pages; changes apply as pages reload.`))
  root.append(Popups.el(`div`, `section_title`, `Display`))
  let rotate = Prefs.input(`number`, s.rotate_seconds, (el) => Prefs.set(`rotate_seconds`, parseInt(el.value) || 0, el))
  rotate.min = 0
  let suspend = Prefs.input(`number`, s.suspend_minutes, (el) => Prefs.set(`suspend_minutes`, parseInt(el.value) || 0, el))
  suspend.min = 0
  root.append(Prefs.check(`Keep the screen awake`, `keep_awake`))
  root.append(Prefs.row(`Show the next space every (seconds, 0 = off)`, rotate))
  root.append(Prefs.row(`Unload background spaces after (minutes, 0 = never)`, suspend))
  root.append(Popups.el(`div`, `help`, `Rotation waits while you use Bone. A space can be kept loaded in its tile options.`))
  root.append(Popups.el(`div`, `section_title`, `Site permissions`))
  Prefs.permission_box = Popups.el(`div`, `permission_list`)
  root.append(Prefs.permission_box, Prefs.permission_form())
  Prefs.render_permissions()
  let buttons = Popups.el(`div`, `button_row settings_buttons`)

  buttons.append(
    Popups.button(`Clear history`, () => {
      Popups.confirm(`Forget every page in the history?`, `Clear`, () => bone.send(`history_clear`))
    }),
    Popups.button(`Reset settings`, () => {
      Popups.confirm(`Put these settings back to their defaults? Permissions and shortcuts stay.`, `Reset`, () => {
        Prefs.popup.close()
        bone.send(`reset_settings`)
      })
    }, `danger`),
  )

  root.append(buttons)
  Popups.show(Prefs.popup, root)
}

// Send a setting to main and mark the field if it was refused
Prefs.set = async (key, value, el) => {
  let ok = await bone.invoke(`set_setting`, { key, value })

  if (el) {
    DOM.toggle_class(el, `invalid`, !ok)
  }
}

// An input that calls `on_change` with itself when it changes
Prefs.input = (type, value, on_change, event = `change`) => {
  let el = DOM.create(`input`, `setting_input`)
  el.type = type
  el.value = value
  el.spellcheck = false
  DOM.ev(el, event, () => on_change(el))
  return el
}

// A row with a label on the left and a control on the right
Prefs.row = (text, control) => {
  let row = Popups.el(`label`, `setting_row`)
  row.append(Popups.el(`span`, ``, text), control)
  return row
}

// A checkbox row for a boolean setting
Prefs.check = (text, key) => {
  let box = DOM.create(`input`)
  box.type = `checkbox`
  box.checked = App.state.settings[key]
  DOM.ev(box, `change`, () => Prefs.set(key, box.checked, box))
  return Prefs.row(text, box)
}

// A text setting with its label above a full-width input, saved on Enter or when leaving it
Prefs.text = (text, key, placeholder) => {
  let block = Popups.el(`label`, `setting_block`)
  let input = Prefs.input(`text`, App.state.settings[key], (el) => Prefs.set(key, el.value, el))
  input.placeholder = placeholder
  block.append(Popups.el(`span`, ``, text), input)
  return block
}

// Draw the allowed permissions, one row per site and permission
Prefs.render_permissions = () => {
  let box = Prefs.permission_box
  DOM.empty(box)
  let entries = Object.entries(App.state.settings.permissions || {})

  if (entries.length === 0) {
    box.append(Popups.el(`div`, `help`, `Sites get nothing except fullscreen and copying. Allow more for a site below.`))
    return
  }

  for (let [origin, list] of entries) {
    for (let permission of list) {
      let item = Popups.el(`div`, `list_item`)
      let text = Popups.el(`span`, `list_text`, origin)
      let info = Popups.el(`span`, `list_info`, Prefs.permission_names[permission] || permission)
      let remove = Popups.icon_button(`close`, () => bone.invoke(`permission_remove`, { origin, permission }))
      item.append(text, info, remove)
      box.append(item)
    }
  }
}

// The row that adds a permission for a site
Prefs.permission_form = () => {
  let form = Popups.el(`div`, `permission_form`)
  let origin = DOM.create(`input`, `setting_input`)
  origin.placeholder = `https://example.com`
  origin.spellcheck = false
  let select = DOM.create(`select`, `setting_input`)

  for (let [name, text] of Object.entries(Prefs.permission_names)) {
    let option = DOM.create(`option`)
    option.value = name
    option.textContent = text
    select.append(option)
  }

  let add = Popups.button(`Allow`, async () => {
    let ok = await bone.invoke(`permission_add`, { origin: origin.value, permission: select.value })
    DOM.toggle_class(origin, `invalid`, !ok)

    if (ok) {
      origin.value = ``
    }
  })

  form.append(origin, select, add)
  return form
}

// Redraw the permission list when the state changes while the popup is open
Prefs.refresh = () => {
  if (Prefs.popup.is_open() && Prefs.permission_box) {
    Prefs.render_permissions()
  }
}
