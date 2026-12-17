// DOM v4.0.0
const DOM = {}
DOM.dataset_map = new WeakMap()

// Select a single element
DOM.el = (query, root = document) => {
  root = DOM.element(root)

  if (!root || !root.querySelector) {
    return null
  }

  return root.querySelector(query)
}

// Select an array of elements
DOM.els = (query, root = document) => {
  root = DOM.element(root)

  if (!root || !root.querySelectorAll) {
    return []
  }

  return Array.from(root.querySelectorAll(query))
}

// Select a single element or self
DOM.el_or_self = (query, root = document) => {
  root = DOM.element(root)

  if (!root) {
    return null
  }

  if (root.matches && root.matches(query)) {
    return root
  }

  if (!root.querySelector) {
    return null
  }

  return root.querySelector(query)
}

// Select an array of elements or self
DOM.els_or_self = (query, root = document) => {
  root = DOM.element(root)

  if (!root) {
    return []
  }

  let els = root.querySelectorAll ? Array.from(root.querySelectorAll(query)) : []

  if (root.matches && root.matches(query)) {
    els.unshift(root)
  }

  return els
}

// Clone element
DOM.clone = (el, deep = true) => {
  el = DOM.element(el)

  if (!el) {
    return null
  }

  return el.cloneNode(deep)
}

// Clone element children
DOM.clone_children = (el) => {
  el = DOM.element(el)

  if (!el) {
    return []
  }

  let children = Array.from(el.children)
  let items = []

  for (let c of children) {
    items.push(DOM.clone(c))
  }

  return items
}

// Get or set arbitrary data associated with an element
DOM.dataset = (el, key, value) => {
  el = DOM.element(el)

  if (!el || typeof el !== `object`) {
    return undefined
  }

  let data = DOM.dataset_map.get(el)

  if (!data) {
    if (value === undefined) {
      return undefined
    }

    data = {}
    DOM.dataset_map.set(el, data)
  }

  if (value !== undefined) {
    data[key] = value
    return
  }

  if (key === undefined) {
    return data
  }

  return data[key]
}

// Remove a key (or all data) associated with an element
DOM.dataset_remove = (el, key) => {
  el = DOM.element(el)

  if (!el || typeof el !== `object`) {
    return
  }

  if (key === undefined) {
    DOM.dataset_map.delete(el)
    return
  }

  let data = DOM.dataset_map.get(el)

  if (data) {
    delete data[key]
  }
}

// Create an HTML element
DOM.create = (type, classes = ``, id = ``) => {
  let el = document.createElement(type)
  let classlist = DOM.split_tokens(classes, true)

  if (classlist.length > 0) {
    el.classList.add(...classlist)
  }

  if (id) {
    el.id = id
  }

  return el
}

// Create an element from an HTML string
DOM.from_html = (html) => {
  let template = document.createElement(`template`)
  template.innerHTML = html.trim()
  return template.content.firstElementChild
}

// Remove an element from the DOM
DOM.remove = (el) => {
  el = DOM.element(el)

  if (el) {
    el.remove()
  }
}

// Remove all child nodes from an element
DOM.empty = (el) => {
  el = DOM.element(el)

  if (el) {
    el.replaceChildren()
  }
}

// Attach an event listener and return an unsubscribe function
DOM.add_event_listener = (el, event, callback, extra) => {
  if (!el || !el.addEventListener) {
    return () => {}
  }

  let fn = callback
  let opts = extra

  if (event === `middle_click`) {
    event = `auxclick`
    let is_once = Boolean(extra && typeof extra === `object` && extra.once)

    if (is_once) {
      opts = { ...extra, once: false }
    }

    fn = (e) => {
      if (e.button !== 1) {
        return
      }

      // Remove manually so non-middle auxclick events do not consume once
      if (is_once) {
        el.removeEventListener(event, fn, opts)
      }

      callback(e)
    }
  }

  el.addEventListener(event, fn, opts)
  return () => el.removeEventListener(event, fn, opts)
}

// Add an event listener
DOM.ev = (el, event, callback, extra) => {
  el = DOM.element(el)
  return DOM.add_event_listener(el, event, callback, extra)
}

// Add multiple event listeners
DOM.evs = (el, events, callback, extra) => {
  el = DOM.element(el)
  let list = DOM.split_tokens(events)
  let removers = []

  for (let event of list) {
    removers.push(DOM.add_event_listener(el, event, callback, extra))
  }

  return () => {
    for (let remove of removers) {
      remove()
    }
  }
}

// Add a delegated event listener matching a descendant selector
DOM.delegate = (el, event, selector, callback, extra) => {
  let root = DOM.element(el)

  if (!root || !root.addEventListener) {
    return () => {}
  }

  let is_once = Boolean(extra && typeof extra === `object` && extra.once)
  let opts = is_once ? { ...extra, once: false } : extra
  let off = () => {}

  let handler = (e) => {
    let target = e.target && !e.target.closest ? e.target.parentElement : e.target

    if (!target || !target.closest) {
      return
    }

    let match = target.closest(selector)

    if (match && (root === document || root === window || root.contains(match))) {
      // Remove manually so non-matching child events do not consume once
      if (is_once) {
        off()
      }

      callback(e, match)
    }
  }

  off = DOM.add_event_listener(root, event, handler, opts)
  return off
}

// Run a callback when the DOM is ready
DOM.ready = (callback) => {
  if (document.readyState !== `loading`) {
    callback()
    return
  }

  document.addEventListener(`DOMContentLoaded`, callback, { once: true })
}

// Get item index among its parent's element children
DOM.index = (el) => {
  el = DOM.element(el)

  if (!el || !el.parentNode || !el.parentNode.children) {
    return -1
  }

  return Array.from(el.parentNode.children).indexOf(el)
}

// Check if an element contains any of the given classes
DOM.class = (el, classes) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return false
  }

  for (let cls of DOM.split_tokens(classes, true)) {
    if (el.classList.contains(cls)) {
      return true
    }
  }

  return false
}

// Add one or more classes to an element
DOM.add_class = (el, classes) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  let list = DOM.split_tokens(classes, true)

  if (list.length > 0) {
    el.classList.add(...list)
  }
}

// Remove one or more classes from an element
DOM.remove_class = (el, classes) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  let list = DOM.split_tokens(classes, true)

  if (list.length > 0) {
    el.classList.remove(...list)
  }
}

// Toggle one or more classes on an element
DOM.toggle_class = (el, classes, force) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  for (let cls of DOM.split_tokens(classes, true)) {
    if (force === undefined) {
      el.classList.toggle(cls)
    }
    else {
      el.classList.toggle(cls, force)
    }
  }
}

// Find the closest ancestor (or self) matching any of the given queries
DOM.parent = (el, queries) => {
  el = DOM.element(el)

  if (!el || !el.closest) {
    return null
  }

  let list = Array.isArray(queries) ? queries : [queries]

  for (let query of list) {
    if (typeof query !== `string` || !query) {
      continue
    }

    let parent = el.closest(query)

    if (parent) {
      return parent
    }
  }

  return null
}

// Remove a leading dot from a class selector
DOM.clean_dot = (query) => {
  return query.replace(/^\./, ``)
}

// Split a string or array into clean whitespace-separated tokens
DOM.split_tokens = (tokens, strip_dot = false) => {
  if (!tokens) {
    return []
  }

  let list = Array.isArray(tokens) ? tokens : [tokens]
  let result = []

  for (let item of list) {
    if (typeof item !== `string`) {
      continue
    }

    for (let part of item.trim().split(/\s+/)) {
      if (strip_dot) {
        part = DOM.clean_dot(part)
      }

      if (part) {
        result.push(part)
      }
    }
  }

  return result
}

// Show an element
DOM.show = (el, num = 1) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  el.classList.remove(DOM.hidden(num))
}

// Hide an element
DOM.hide = (el, num = 1) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  el.classList.add(DOM.hidden(num))
}

// Toggle an element's visibility
DOM.toggle = (el, num = 1) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return
  }

  el.classList.toggle(DOM.hidden(num))
}

// Get hidden class name
DOM.hidden = (num = 1) => {
  let cls = `hidden`

  if (num > 1) {
    cls += `_${num}`
  }

  return cls
}

// Check if an element is hidden
DOM.is_hidden = (el, num = 1) => {
  el = DOM.element(el)

  if (!el || !el.classList) {
    return false
  }

  return el.classList.contains(DOM.hidden(num))
}

// Return the currently focused element
DOM.active = () => {
  return document.activeElement
}

// Resolve an element or CSS selector
DOM.element = (el) => {
  if (typeof el === `string`) {
    return DOM.el(el)
  }

  return el
}

if (typeof window !== `undefined`) {
  window.DOM = DOM
}

if (typeof module !== `undefined` && module.exports) {
  module.exports = DOM
}
