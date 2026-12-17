// Find in page. The find bar takes the URL bar's place in the panel, so no overlay is needed.
const Find = {}
Find.open = false
Find.tile = ``
Find.timer = null
Find.delay = 150

// Wire the find bar
Find.init = () => {
  let input = DOM.el(`#find_input`)

  DOM.ev(input, `input`, () => {
    clearTimeout(Find.timer)
    Find.timer = setTimeout(() => Find.search(true, false), Find.delay)
  })

  DOM.ev(input, `keydown`, (e) => {
    if (e.key === `Enter`) {
      Find.search(!e.shiftKey, true)
      e.preventDefault()
    }
    else if (e.key === `Escape`) {
      Find.close()
      e.preventDefault()
    }
  })

  // Like the URL bar, the find bar raises the UI view while it has focus
  DOM.ev(input, `focus`, () => bone.send(`url_focus`))

  DOM.ev(input, `blur`, () => {
    bone.send(`url_blur`)
    Panel.check_hover()
  })

  DOM.ev(`#find_next`, `click`, () => Find.search(true, true))
  DOM.ev(`#find_prev`, `click`, () => Find.search(false, true))
  DOM.ev(`#find_close`, `click`, Find.close)
  bone.on(`show_find`, Find.show)
  bone.on(`find_result`, Find.on_result)
}

// Swap the URL bar for the find bar and focus it
Find.show = () => {
  let input = DOM.el(`#find_input`)
  Find.open = true
  Find.tile = App.state.focused
  DOM.hide(`#url`)
  DOM.show(`#find`)
  input.focus()
  input.select()

  if (input.value) {
    Find.search(true, false)
  }
}

// Search the focused tile for the text in the find bar
Find.search = (forward, again) => {
  clearTimeout(Find.timer)
  let text = DOM.el(`#find_input`).value
  bone.send(`find_text`, { text, forward, again })
}

// Show the match count
Find.on_result = (result) => {
  let count = DOM.el(`#find_count`)
  let text = DOM.el(`#find_input`).value
  count.textContent = text ? `${result.active}/${result.total}` : ``
  DOM.toggle_class(count, `none`, Boolean(text) && result.total === 0)
}

// Put the URL bar back and clear the highlights
Find.close = () => {
  if (!Find.open) {
    return
  }

  Find.open = false
  Find.tile = ``
  clearTimeout(Find.timer)
  DOM.hide(`#find`)
  DOM.show(`#url`)
  DOM.el(`#find_count`).textContent = ``
  bone.send(`find_stop`)
}

// Close the find bar when another tile gets focus
Find.check_tile = () => {
  if (Find.open && App.state.focused !== Find.tile) {
    Find.close()
  }
}
