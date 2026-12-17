// Find in page for the focused tile. The find bar itself lives in the panel (UI view).
import { Spaces } from './spaces.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Find = {}
Find.tile = ``
Find.text = ``

// Open the find bar in the panel
Find.open = () => {
  Win.ui.webContents.focus()
  Win.send(`show_find`)
}

// Search the focused tile. A new text starts a new search; `again` moves to the next match.
Find.run = (args) => {
  let text = String(args.text || ``)
  let id = Spaces.current().focused_tile
  let wc = Views.contents(id)

  if (!wc) {
    return
  }

  if (!text) {
    Find.stop(false)
    Win.send(`find_result`, { active: 0, total: 0 })
    return
  }

  // A different tile or text means a new search session
  let fresh = id !== Find.tile || text !== Find.text || !args.again

  if (Find.tile && id !== Find.tile) {
    Find.stop(false)
  }

  Find.tile = id
  Find.text = text
  wc.findInPage(text, { forward: args.forward !== false, findNext: fresh })
}

// Search again from a shortcut (F3), only while a search is open
Find.again = (forward) => {
  if (Find.tile && Find.text) {
    Find.run({ text: Find.text, forward, again: true })
  }
}

// Clear the highlights, and give focus back to the tile if asked
Find.stop = (refocus = true) => {
  let wc = Views.contents(Find.tile)

  if (wc) {
    wc.stopFindInPage(`clearSelection`)
  }

  let id = Find.tile
  Find.tile = ``
  Find.text = ``

  if (refocus && id) {
    Views.focus(id)
  }
}

// Results from a tile. Only the final update of the search being shown counts.
Find.on_result = (id, result) => {
  if (id === Find.tile && result.finalUpdate) {
    Win.send(`find_result`, { active: result.activeMatchOrdinal, total: result.matches })
  }
}
