// Key shortcut parsing and matching against `before-input-event` input. Pure, no Electron.
// Combos look like `CmdOrCtrl+Shift+Tab`. CmdOrCtrl is Cmd on macOS and Ctrl elsewhere.
export const Shortcuts = {}

Shortcuts.key_names = {
  plus: `+`,
  minus: `-`,
  space: ` `,
  left: `arrowleft`,
  right: `arrowright`,
  up: `arrowup`,
  down: `arrowdown`,
  esc: `escape`,
  return: `enter`,
}

// Parse a combo string into required modifiers and a lowercase key
Shortcuts.parse = (combo, is_mac = false) => {
  let parts = combo.split(`+`).map((part) => part.trim())
  let key = parts.pop().toLowerCase()
  let result = { key: Shortcuts.key_names[key] || key, ctrl: false, shift: false, alt: false, meta: false }

  for (let part of parts) {
    let mod = part.toLowerCase()

    if (mod === `cmdorctrl` || mod === `commandorcontrol`) {
      result[is_mac ? `meta` : `ctrl`] = true
    }
    else if (mod === `ctrl` || mod === `control`) {
      result.ctrl = true
    }
    else if (mod === `cmd` || mod === `command` || mod === `meta` || mod === `super`) {
      result.meta = true
    }
    else if (mod === `shift`) {
      result.shift = true
    }
    else if (mod === `alt` || mod === `option`) {
      result.alt = true
    }
  }

  return result
}

// True if an input event matches a parsed combo. Letters and digits also match by
// physical key, so shortcuts keep working on non-Latin keyboard layouts.
Shortcuts.matches = (input, parsed) => {
  if (input.control !== parsed.ctrl || input.shift !== parsed.shift) {
    return false
  }

  if (input.alt !== parsed.alt || input.meta !== parsed.meta) {
    return false
  }

  let key = (input.key || ``).toLowerCase()

  if (key === parsed.key) {
    return true
  }

  if (/^[a-z]$/.test(parsed.key)) {
    return input.code === `Key${parsed.key.toUpperCase()}`
  }

  if (/^[0-9]$/.test(parsed.key)) {
    return input.code === `Digit${parsed.key}`
  }

  return false
}

// Build a lookup list from command defaults and user overrides: [{id, parsed}]
Shortcuts.build = (commands, overrides = {}, is_mac = false) => {
  let list = []

  for (let cmd of commands) {
    let keys = Array.isArray(overrides[cmd.id]) ? overrides[cmd.id] : (cmd.keys || [])

    for (let combo of keys) {
      list.push({ id: cmd.id, parsed: Shortcuts.parse(combo, is_mac) })
    }
  }

  return list
}

// Find the command id for a keyDown input, or empty string
Shortcuts.find = (input, list) => {
  if (input.type !== `keyDown`) {
    return ``
  }

  for (let item of list) {
    if (Shortcuts.matches(input, item.parsed)) {
      return item.id
    }
  }

  return ``
}
