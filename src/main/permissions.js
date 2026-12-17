// Permission requests from pages. Everything is denied unless it is always allowed or the
// page's origin is in the allow list in settings.json:
//   "permissions": {"https://meet.example.com": ["media", "notifications"]}
import { Settings } from './settings.js'

export const Permissions = {}
Permissions.sessions = new WeakSet()
Permissions.logged = new Set()

// Called with (origin, permission) the first time something is denied; set by index.js
Permissions.on_denied = null

// Harmless permissions every page gets: HTML fullscreen and writing to the clipboard
Permissions.always = [`fullscreen`, `clipboard-sanitized-write`]

// Decide one request. Pure, so it can be tested.
Permissions.decide = (allow_list, origin, permission) => {
  if (Permissions.always.includes(permission)) {
    return true
  }

  let allowed = allow_list && allow_list[origin]
  return Array.isArray(allowed) && allowed.includes(permission)
}

// Origin of a URL, or empty string
Permissions.origin_of = (url) => {
  try {
    return new URL(url).origin
  }
  catch (err) {
    return ``
  }
}

// True if the setting allows it
Permissions.allowed = (origin, permission) => {
  return Permissions.decide(Settings.data.permissions, origin, permission)
}

// Install the handlers on a tile session, once per session
Permissions.setup = (ses) => {
  if (Permissions.sessions.has(ses)) {
    return
  }

  Permissions.sessions.add(ses)

  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    let origin = Permissions.origin_of(details.requestingUrl || (wc ? wc.getURL() : ``))
    let ok = Permissions.allowed(origin, permission)

    if (!ok) {
      Permissions.log_denied(origin, permission)
    }

    callback(ok)
  })

  ses.setPermissionCheckHandler((wc, permission, origin) => {
    return Permissions.allowed(Permissions.origin_of(origin) || origin, permission)
  })
}

// Allow a permission for an origin in the settings. Returns false for a bad origin.
Permissions.add = (origin_text, permission) => {
  let text = String(origin_text || ``).trim()
  let origin = Permissions.origin_of(/^https?:\/\//.test(text) ? text : `https://${text}`)

  if (!origin || origin === `null` || typeof permission !== `string` || !permission) {
    return false
  }

  let list = { ...Settings.data.permissions }
  let current = Array.isArray(list[origin]) ? list[origin] : []

  if (!current.includes(permission)) {
    list[origin] = [...current, permission]
  }

  Settings.set(`permissions`, list)
  return true
}

// Remove a permission from an origin in the settings
Permissions.remove = (origin, permission) => {
  let list = { ...Settings.data.permissions }
  let left = (list[origin] || []).filter((p) => p !== permission)

  if (left.length > 0) {
    list[origin] = left
  }
  else {
    delete list[origin]
  }

  Settings.set(`permissions`, list)
}

// Deny everything to the UI view's session
Permissions.lock = (ses) => {
  ses.setPermissionRequestHandler((wc, permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
}

// Log a denial once, so the user can see what to add to the allow list
Permissions.log_denied = (origin, permission) => {
  let key = `${origin} ${permission}`

  if (!Permissions.logged.has(key)) {
    Permissions.logged.add(key)
    console.info(`Permission denied: ${permission} for ${origin}`)

    if (Permissions.on_denied) {
      Permissions.on_denied(origin, permission)
    }
  }
}
