// URL input rules and which URLs tiles may load. Pure functions, no Electron.
export const Navigation = {}

Navigation.allowed_schemes = [`http:`, `https:`]

// Turn what the user typed into a URL.
// Has a scheme: use it. Localhost or an IP: http. One word with a dot: https.
// A single-label host with a port (nas:5000): http. Anything else: search.
Navigation.check_url = (text, searchpage) => {
  let value = text.trim()

  if (!value) {
    return ``
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^about:/i.test(value)) {
    return value
  }

  if (/\s/.test(value)) {
    return Navigation.search_url(value, searchpage)
  }

  if (Navigation.is_local_host(value)) {
    return `http://${value}`
  }

  if (value.includes(`.`)) {
    return `https://${value}`
  }

  if (/^[a-z0-9-]+:\d+([/?#].*)?$/i.test(value)) {
    return `http://${value}`
  }

  return Navigation.search_url(value, searchpage)
}

// Build a search URL. `%s` in the search page is replaced, otherwise the query is appended.
Navigation.search_url = (query, searchpage) => {
  let encoded = encodeURIComponent(query)

  if (searchpage.includes(`%s`)) {
    return searchpage.replace(`%s`, encoded)
  }

  return searchpage + encoded
}

// Get the host part of a typed address, without port, path or brackets
Navigation.host_of = (value) => {
  let host = value.split(/[/?#]/)[0]

  if (host.startsWith(`[`)) {
    return host.slice(1, host.indexOf(`]`))
  }

  return host.replace(/:\d+$/, ``)
}

// True for localhost and IP addresses
Navigation.is_local_host = (value) => {
  let host = Navigation.host_of(value).toLowerCase()

  if (host === `localhost` || host.endsWith(`.localhost`)) {
    return true
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return true
  }

  return host.includes(`:`) && /^[0-9a-f:.]+$/.test(host)
}

// Endings of host names that only exist on a local network
Navigation.private_suffixes = [`.local`, `.lan`, `.home`, `.internal`, `.home.arpa`, `.localdomain`, `.intranet`, `.corp`]

// True for host names that only make sense on a local network
Navigation.is_private_name = (host) => {
  let name = host.toLowerCase()
  return !name.includes(`.`) || Navigation.private_suffixes.some((suffix) => name.endsWith(suffix))
}

// The http URL to try if the https one from check_url fails, or empty string.
// Only for addresses typed without a scheme whose host is local, never a silent
// downgrade for public sites.
Navigation.http_fallback = (text, url) => {
  let value = text.trim()

  // Only when check_url just put https:// in front of an address (not a search)
  if (url !== `https://${value}`) {
    return ``
  }

  if (!Navigation.is_private_name(Navigation.host_of(value))) {
    return ``
  }

  return `http://${url.slice(`https://`.length)}`
}

// True if a tile may load this URL
Navigation.is_allowed = (url) => {
  if (url === `about:blank`) {
    return true
  }

  try {
    return Navigation.allowed_schemes.includes(new URL(url).protocol)
  }
  catch (err) {
    return false
  }
}
