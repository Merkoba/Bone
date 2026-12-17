// Global history: every page visited, with title and favicon, for URL suggestions and
// the recent list. Stored in history.json.
import { Storage } from './storage.js'

export const History = {}
History.items = []
History.version = 1
History.max_items = 2000
History.max_url_length = 500
History.max_title_length = 200

// Load history, dropping broken items
History.load = () => {
  let data = Storage.load(`history`, { version: History.version, items: [] })
  History.items = data.items.filter((item) => item && typeof item.url === `string`)
}

// Save history to disk (debounced by Storage)
History.save = () => {
  Storage.save(`history`, { version: History.version, items: History.items })
}

// True for URLs worth remembering
History.wanted = (url) => {
  return /^https?:\/\//.test(url) && url.length <= History.max_url_length
}

// Record a visit
History.add = (url, title = ``) => {
  if (!History.wanted(url)) {
    return
  }

  let item = History.items.find((i) => i.url === url)

  if (item) {
    item.count += 1
    item.date = Date.now()
  }
  else {
    item = { url, title: ``, favicon: ``, date: Date.now(), count: 1 }
    History.items.push(item)
  }

  if (title) {
    item.title = title.slice(0, History.max_title_length)
  }

  History.trim()
  History.save()
}

// Drop the oldest items over the limit
History.trim = () => {
  if (History.items.length <= History.max_items) {
    return
  }

  History.items.sort((a, b) => b.date - a.date)
  History.items.length = History.max_items
}

// Set the title of a visited page
History.set_title = (url, title) => {
  let item = History.items.find((i) => i.url === url)

  if (item && title && item.title !== title) {
    item.title = title.slice(0, History.max_title_length)
    History.save()
  }
}

// Set the favicon of a visited page
History.set_favicon = (url, favicon) => {
  let item = History.items.find((i) => i.url === url)

  if (item && typeof favicon === `string` && /^(https?|data):/.test(favicon) && item.favicon !== favicon) {
    item.favicon = favicon
    History.save()
  }
}

// URL without scheme and www, for prefix matching
History.bare = (url) => {
  return url.replace(/^https?:\/\//, ``).replace(/^www\./, ``).toLowerCase()
}

// Find items whose URL or title contain every word of `text`, best first:
// address starts with the text, then title or address contain the whole text as typed,
// then the rest. Ties go to the most visited, then the most recent. Pure.
History.search = (items, text, max = 20) => {
  let query = text.trim().toLowerCase()

  if (!query) {
    return [...items].sort((a, b) => b.date - a.date).slice(0, max)
  }

  let words = query.split(/\s+/)
  let prefix = History.bare(query)

  let matches = items.filter((item) => {
    let haystack = `${item.url} ${item.title || ``}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })

  // Higher is better
  let rank = (item) => {
    if (History.bare(item.url).startsWith(prefix)) {
      return 3
    }

    if ((item.title || ``).toLowerCase().includes(query)) {
      return 2
    }

    return item.url.toLowerCase().includes(query) ? 1 : 0
  }

  matches.sort((a, b) => {
    return (rank(b) - rank(a)) || (b.count - a.count) || (b.date - a.date)
  })

  return matches.slice(0, max)
}

// Remove every item
History.clear = () => {
  History.items = []
  History.save()
}
