// Rules of the remote control server: tokens, the static files of the control center, and
// how API requests turn into the same actions the command line sends. Pure, so it can be tested.
import crypto from 'node:crypto'

export const RemoteRules = {}

// Request bodies are small JSON objects; anything bigger is refused
RemoteRules.max_body = 16 * 1024

// Files of the control center page: request path -> [file relative to src/, content type]
RemoteRules.files = {
  '/': [`remote/index.html`, `text/html; charset=utf-8`],
  '/app.js': [`remote/app.js`, `text/javascript; charset=utf-8`],
  '/style.css': [`remote/style.css`, `text/css; charset=utf-8`],
  '/dom.js': [`ui/libs/dom.js`, `text/javascript; charset=utf-8`],
  '/icon.png': [`../assets/icon.png`, `image/png`],
}

// A new random token, 32 url-safe characters
RemoteRules.make_token = () => {
  return crypto.randomBytes(24).toString(`base64url`)
}

// True if an Authorization header carries the token. The comparison takes the same time
// whatever the header holds, so the token cannot be guessed one character at a time.
RemoteRules.authorized = (header, token) => {
  if (!token || typeof header !== `string`) {
    return false
  }

  let match = header.match(/^Bearer\s+(\S+)$/i)

  if (!match) {
    return false
  }

  let a = crypto.createHash(`sha256`).update(match[1]).digest()
  let b = crypto.createHash(`sha256`).update(token).digest()
  return crypto.timingSafeEqual(a, b)
}

// Read a JSON request body. Empty means no arguments. Returns null if it is not a JSON object.
RemoteRules.parse_body = (text) => {
  if (!text || !text.trim()) {
    return {}
  }

  try {
    let data = JSON.parse(text)
    return data && typeof data === `object` && !Array.isArray(data) ? data : null
  }
  catch (err) {
    return null
  }
}

// A space reference from a request: a number (1 based) or a preset name, or `` for the current one
RemoteRules.space_ref = (value) => {
  if (value === undefined || value === null || value === ``) {
    return ``
  }

  if (Number.isInteger(value) && value >= 1) {
    return String(value)
  }

  return typeof value === `string` && value.trim() ? value.trim() : null
}

// An id from a request (from the status), or `` when it is not there
RemoteRules.id_ref = (value) => {
  return typeof value === `string` && /^[\w-]{1,64}$/.test(value) ? value : ``
}

// Turn a POST to an API path into an action for Commands.cli.
// Returns {action} or {error} with a message for the caller.
// Spaces and tiles can be named by number (easy in scripts) or by the ids in the status,
// which keep pointing at the same space or tile when others are added, closed or moved.
RemoteRules.action = (route, body) => {
  let tile = body.tile
  let space = RemoteRules.space_ref(body.space)
  let space_id = RemoteRules.id_ref(body.space_id)
  let tile_id = RemoteRules.id_ref(body.tile_id)
  let good_tile = (Number.isInteger(tile) && tile >= 1) || Boolean(tile_id)

  if (space === null) {
    return { error: `space must be a number from 1 or a preset name` }
  }

  if (route === `space`) {
    if (!space && !space_id) {
      return { error: `space or space_id is missing` }
    }

    return { action: { cmd: `space`, value: space, space_id } }
  }

  if (route === `next-space` || route === `prev-space` || route === `reload-all`) {
    return { action: { cmd: route.replace(/-/g, `_`) } }
  }

  if (route === `preset`) {
    let name = typeof body.name === `string` ? body.name.trim() : ``
    return name ? { action: { cmd: `open_preset`, name } } : { error: `name is missing` }
  }

  if (route === `url`) {
    let url = typeof body.url === `string` ? body.url.trim() : ``

    if (!good_tile || !url) {
      return { error: `tile (a number from 1) or tile_id, and url are needed` }
    }

    return { action: { cmd: `url`, tile, tile_id, url, space } }
  }

  // With a tile it fills its space; without one the space shows its whole layout again
  if (route === `maximize`) {
    if (tile !== undefined && !(Number.isInteger(tile) && tile >= 0)) {
      return { error: `tile must be a number from 1, or 0 to restore the layout` }
    }

    return { action: { cmd: `maximize`, tile: tile || 0, tile_id, space, space_id } }
  }

  if (route === `reload`) {
    return good_tile ? { action: { cmd: `reload`, tile, tile_id, space } } : { error: `tile (a number from 1) or tile_id is needed` }
  }

  return { error: `unknown command: ${route}` }
}

// Screenshots are at most this wide; a smaller `width` scales them down
RemoteRules.max_shot_width = 3840

// Read the query of a screenshot request: which tile, how wide and in what format.
// Takes URLSearchParams. Returns {shot} or {error}.
RemoteRules.shot_query = (params) => {
  let tile_id = RemoteRules.id_ref(params.get(`tile_id`))
  let tile = parseInt(params.get(`tile`) || ``)
  let space = RemoteRules.space_ref(params.get(`space`) || ``)
  let width = parseInt(params.get(`width`) || `0`)
  let format = params.get(`format`) || `png`

  if (!tile_id && !(tile >= 1)) {
    return { error: `tile (a number from 1) or tile_id is needed` }
  }

  if (space === null) {
    return { error: `space must be a number from 1 or a preset name` }
  }

  if (!Number.isInteger(width) || width < 0 || width > RemoteRules.max_shot_width) {
    return { error: `width must be a number of pixels up to ${RemoteRules.max_shot_width}` }
  }

  if (format !== `png` && format !== `jpeg`) {
    return { error: `format must be png or jpeg` }
  }

  return { shot: { tile: tile_id ? 0 : tile, tile_id, space, width, format } }
}

// Names of virtual interfaces made by Docker, libvirt, VMware and VirtualBox. Other
// machines rarely reach Bone through them, so they are listed last.
RemoteRules.virtual_interface = /^(docker|br-|veth|virbr|vmnet|vboxnet)/

// How likely an address is the one other machines use: home and office networks first,
// then other private ranges, then the rest (VPNs like Tailscale), then virtual bridges
RemoteRules.address_rank = (ip, name) => {
  if (RemoteRules.virtual_interface.test(name)) {
    return 4
  }

  if (ip.startsWith(`192.168.`)) {
    return 0
  }

  if (ip.startsWith(`10.`)) {
    return 1
  }

  return /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3
}

// The IPv4 addresses of this machine that others can reach, best first, from the shape
// os.networkInterfaces() returns. Loopback and link-local (169.254.x.x) are left out.
RemoteRules.lan_addresses = (interfaces) => {
  let list = []

  for (let [name, items] of Object.entries(interfaces)) {
    for (let item of items || []) {
      if (item.family === `IPv4` && !item.internal && !item.address.startsWith(`169.254.`)) {
        list.push({ address: item.address, name })
      }
    }
  }

  return list.sort((a, b) => RemoteRules.address_rank(a.address, a.name) - RemoteRules.address_rank(b.address, b.name))
}

// Tile rectangles as percentages of the space, for the control center's small layout maps
RemoteRules.percent_rects = (rects) => {
  return rects.map((r) => ({ id: r.id, x: r.x / 10, y: r.y / 10, width: r.width / 10, height: r.height / 10 }))
}
