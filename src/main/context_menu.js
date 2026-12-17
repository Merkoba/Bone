// Native right-click menus for tiles and for the UI view's text fields
import { clipboard, Menu } from 'electron'
import { Navigation } from './navigation.js'
import { Settings } from './settings.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const ContextMenu = {}
ContextMenu.max_label = 30

// Build and show the menu for a right click in a tile
ContextMenu.tile = (id, wc, params) => {
  let groups = []
  let flags = params.editFlags || {}

  // Ask the UI where to save a URL; it offers remembered folders and Save As
  let save = (url) => () => Win.send(`choose_download`, { tile: id, url })

  if (params.linkURL) {
    groups.push([
      { label: `Copy link address`, click: () => clipboard.writeText(params.linkURL) },
      { label: `Save link as…`, click: save(params.linkURL) },
    ])
  }

  if (params.mediaType === `image` && params.srcURL) {
    groups.push([
      { label: `Copy image`, click: () => wc.copyImageAt(params.x, params.y) },
      { label: `Copy image address`, click: () => clipboard.writeText(params.srcURL) },
      { label: `Save image as…`, click: save(params.srcURL) },
    ])
  }

  if ((params.mediaType === `video` || params.mediaType === `audio`) && params.srcURL) {
    let kind = params.mediaType

    groups.push([
      { label: `Copy ${kind} address`, click: () => clipboard.writeText(params.srcURL) },
      { label: `Save ${kind} as…`, click: save(params.srcURL) },
    ])
  }

  if (params.isEditable) {
    groups.push(ContextMenu.edit_items(wc, flags))
  }
  else if (params.selectionText.trim()) {
    let text = params.selectionText.trim()
    let short = text.length > ContextMenu.max_label ? `${text.slice(0, ContextMenu.max_label)}…` : text

    groups.push([
      { label: `Copy`, click: () => wc.copy() },
      { label: `Search for “${short}”`, click: () => Views.load(id, Navigation.search_url(text, Settings.data.searchpage)) },
    ])
  }

  let history = wc.navigationHistory

  groups.push([
    { label: `Back`, enabled: history.canGoBack(), click: () => history.goBack() },
    { label: `Forward`, enabled: history.canGoForward(), click: () => history.goForward() },
    { label: `Reload`, click: () => wc.reload() },
  ])

  groups.push([{ label: `Inspect`, click: () => wc.inspectElement(params.x, params.y) }])
  ContextMenu.popup(groups)
}

// Cut, copy, paste and select all, enabled as the page says
ContextMenu.edit_items = (wc, flags) => {
  return [
    { label: `Cut`, enabled: Boolean(flags.canCut), click: () => wc.cut() },
    { label: `Copy`, enabled: Boolean(flags.canCopy), click: () => wc.copy() },
    { label: `Paste`, enabled: Boolean(flags.canPaste), click: () => wc.paste() },
    { label: `Select all`, enabled: Boolean(flags.canSelectAll), click: () => wc.selectAll() },
  ]
}

// Menu for the UI view: only text fields get one
ContextMenu.ui = (wc, params) => {
  if (params.isEditable) {
    ContextMenu.popup([ContextMenu.edit_items(wc, params.editFlags || {})])
  }
}

// Join groups with separators and show the menu at the cursor
ContextMenu.popup = (groups) => {
  let template = []

  for (let group of groups) {
    if (template.length > 0) {
      template.push({ type: `separator` })
    }

    template.push(...group)
  }

  Menu.buildFromTemplate(template).popup({ window: Win.window })
}
