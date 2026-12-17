// The layout creator: start from the current layout, split tiles into columns or rows,
// remove tiles, then apply. Main tidies the tree after every change.
const Creator = {}
Creator.tree = null

// Create the popup
Creator.init = () => {
  Creator.popup = Popups.create({ id: `creator`, window_width: `640px` })
}

// Open the creator with the current space's layout
Creator.show = async () => {
  Creator.tree = await bone.invoke(`normalize_layout`, App.state.layout)
  Creator.popup.show()
  Creator.draw()
}

// The node at a path of item indexes
Creator.at = (tree, path) => {
  return path.reduce((node, i) => node.items[i], tree)
}

// Number of tiles in a tree
Creator.count = (node) => {
  return node.items ? node.items.reduce((sum, item) => sum + Creator.count(item), 0) : 1
}

// Draw the editor
Creator.draw = () => {
  let root = Popups.el(`div`, `creator`)
  let count = Creator.count(Creator.tree)
  let canvas = Popups.el(`div`, `creator_canvas`)
  Creator.num = 0
  canvas.append(Creator.render(Creator.tree, [], count))
  let info = Popups.el(`div`, `help center`, `${count} of ${App.info.max_tiles} tiles. Split a tile into columns or rows, or remove it.`)
  let buttons = Popups.el(`div`, `button_row`)

  buttons.append(
    Popups.button(`Clear`, () => Creator.change({ tile: null, size: 1 })),
    Popups.button(`Apply`, Creator.apply),
  )

  root.append(Popups.el(`div`, `popup_title`, `Create layout`), info, canvas, buttons)
  Creator.popup.set(``)
  Creator.popup.content.append(root)
}

// Draw one node: containers as flex boxes, tiles with their buttons
Creator.render = (node, path, count) => {
  if (node.items) {
    let box = Popups.el(`div`, `creator_box ${node.mode}`)

    for (let [i, item] of node.items.entries()) {
      box.append(Creator.render(item, [...path, i], count))
    }

    return box
  }

  Creator.num += 1
  let full = count >= App.info.max_tiles
  let leaf = Popups.el(`div`, `creator_leaf`)
  let buttons = Popups.el(`div`, `creator_buttons`)

  buttons.append(
    Popups.icon_button(`columns`, () => Creator.split(path, `horizontal`), full),
    Popups.icon_button(`rows`, () => Creator.split(path, `vertical`), full),
    Popups.icon_button(`close`, () => Creator.remove(path), count < 2),
  )

  leaf.append(Popups.el(`div`, `creator_num`, Creator.num), buttons)
  return leaf
}

// Split a tile in two. Inside a container of the same direction the new tile goes next
// to it; otherwise the tile becomes a container holding it and the new tile.
Creator.split = (path, mode) => {
  let tree = structuredClone(Creator.tree)
  let node = Creator.at(tree, path)
  let parent = path.length > 0 ? Creator.at(tree, path.slice(0, -1)) : null
  let i = path[path.length - 1]

  if (parent && parent.mode === mode) {
    parent.items.splice(i + 1, 0, { tile: null, size: 1 })
    Creator.change(tree)
    return
  }

  let pair = { mode, size: node.size, items: [{ tile: node.tile, size: 1 }, { tile: null, size: 1 }] }

  if (parent) {
    parent.items[i] = pair
    Creator.change(tree)
  }
  else {
    Creator.change(pair)
  }
}

// Remove a tile
Creator.remove = (path) => {
  let tree = structuredClone(Creator.tree)
  let parent = Creator.at(tree, path.slice(0, -1))
  parent.items.splice(path[path.length - 1], 1)
  Creator.change(tree)
}

// Tidy a changed tree in main and redraw
Creator.change = async (tree) => {
  Creator.tree = await bone.invoke(`normalize_layout`, tree)
  Creator.draw()
}

// Use the new layout in the current space
Creator.apply = () => {
  Creator.popup.close()
  bone.send(`apply_layout`, Creator.tree)
}
