// Layout trees and their geometry. Pure functions, no Electron, so they can be tested.
// Container: {mode: `horizontal` | `vertical`, size, items: [...]}
// Leaf: {tile: id, size}
// `horizontal` places items left to right, `vertical` top to bottom.
export const Layout = {}

Layout.names = [
  `single`, `2_column`, `3_column`, `4_column`, `2_row`, `3_row`, `4_row`,
  `1_top_2_bottom`, `1_top_3_bottom`, `2_top_1_bottom`, `3_top_1_bottom`,
  `2_top_2_bottom`, `1_left_2_right`, `1_left_3_right`, `2_left_1_right`, `3_left_1_right`,
]

Layout.max_tiles = 12
Layout.min_length = 40

// Make an empty leaf
Layout.leaf = (tile = null) => {
  return { tile, size: 1 }
}

// Make a container with `num` empty leaves, or a single leaf when `num` is 1
Layout.group = (mode, num) => {
  if (num === 1) {
    return Layout.leaf()
  }

  let items = Array.from({ length: num }, () => Layout.leaf())
  return { mode, size: 1, items }
}

// Build a built-in layout by name, with empty leaves
Layout.builtin = (name) => {
  if (name === `single`) {
    return Layout.leaf()
  }

  let match = name.match(/^(\d)_(column|row)$/)

  if (match) {
    return Layout.group(match[2] === `column` ? `horizontal` : `vertical`, parseInt(match[1]))
  }

  match = name.match(/^(\d)_(top|left)_(\d)_(bottom|right)$/)

  if (!match) {
    return null
  }

  // Top/bottom stacks rows vertically, left/right puts columns side by side
  let outer = match[2] === `top` ? `vertical` : `horizontal`
  let inner = outer === `vertical` ? `horizontal` : `vertical`

  return {
    mode: outer,
    size: 1,
    items: [Layout.group(inner, parseInt(match[1])), Layout.group(inner, parseInt(match[3]))],
  }
}

// Deep copy a tree
Layout.clone = (tree) => {
  return JSON.parse(JSON.stringify(tree))
}

// Leaves in reading order (depth first)
Layout.leaves = (tree) => {
  if (!tree.items) {
    return [tree]
  }

  return tree.items.flatMap(Layout.leaves)
}

// Tile ids in reading order
Layout.tile_ids = (tree) => {
  return Layout.leaves(tree).map((leaf) => leaf.tile)
}

// Fill the leaves with tile ids, in order. Returns a new tree.
Layout.assign = (tree, ids) => {
  let copy = Layout.clone(tree)

  for (let [i, leaf] of Layout.leaves(copy).entries()) {
    leaf.tile = ids[i] === undefined ? null : ids[i]
  }

  return copy
}

// Get the node at a path of item indexes
Layout.at = (tree, path) => {
  let node = tree

  for (let i of path) {
    node = node.items[i]
  }

  return node
}

// Size weight of a node, defaulting to 1
Layout.size_of = (node) => {
  return node.size > 0 ? node.size : 1
}

// Compute tile and handle rectangles for a tree inside `bounds`, with `gap` px between items.
// Handles sit in the gaps and carry what `resize` needs: the container path, the index of
// the item before the gap, and the current lengths of the two items.
Layout.compute_rects = (tree, bounds, gap) => {
  let tiles = []
  let handles = []

  let walk = (node, rect, path) => {
    if (!node.items) {
      tiles.push({ id: node.tile, ...rect })
      return
    }

    let horizontal = node.mode === `horizontal`
    let start = horizontal ? rect.x : rect.y
    let length = horizontal ? rect.width : rect.height
    let count = node.items.length
    let available = Math.max(0, length - gap * (count - 1))
    let total = node.items.reduce((sum, item) => sum + Layout.size_of(item), 0)
    let spans = []
    let used = 0

    // Round edges from running sums so rounding errors never pile up
    for (let [i, item] of node.items.entries()) {
      let a = Math.round(start + used + gap * i)
      used += available * Layout.size_of(item) / total
      let b = i === count - 1 ? start + length : Math.round(start + used + gap * i)
      spans.push([a, Math.max(a, b)])
    }

    for (let [i, item] of node.items.entries()) {
      let [a, b] = spans[i]

      let child = horizontal ?
        { x: a, y: rect.y, width: b - a, height: rect.height } :
        { x: rect.x, y: a, width: rect.width, height: b - a }

      walk(item, child, [...path, i])

      if (i === count - 1) {
        continue
      }

      let next = spans[i + 1]
      let lengths = [b - a, next[1] - next[0]]

      let handle = horizontal ?
        { x: b, y: rect.y, width: next[0] - b, height: rect.height } :
        { x: rect.x, y: b, width: rect.width, height: next[0] - b }

      handles.push({ id: `${path.join(`.`)}:${i}`, path, index: i, mode: node.mode, lengths, ...handle })
    }
  }

  walk(tree, { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, [])
  return { tiles, handles }
}

// Move a handle by `delta` px. Only the two items next to the handle change, and their
// combined size stays the same. Returns a new tree.
Layout.resize = (tree, handle, delta, min = Layout.min_length) => {
  let copy = Layout.clone(tree)
  let node = Layout.at(copy, handle.path)
  let a = node.items[handle.index]
  let b = node.items[handle.index + 1]
  let [len_a, len_b] = handle.lengths
  let sum = len_a + len_b

  if (sum <= 0) {
    return copy
  }

  let low = Math.min(min, sum / 2)
  let new_a = Math.min(sum - low, Math.max(low, len_a + delta))
  let weight = Layout.size_of(a) + Layout.size_of(b)
  a.size = Layout.round(weight * new_a / sum)
  b.size = Layout.round(weight - a.size)
  return copy
}

// Give the two items next to a handle equal sizes. Returns a new tree.
Layout.reset_handle = (tree, handle) => {
  let copy = Layout.clone(tree)
  let node = Layout.at(copy, handle.path)
  let a = node.items[handle.index]
  let b = node.items[handle.index + 1]
  let half = Layout.round((Layout.size_of(a) + Layout.size_of(b)) / 2)
  a.size = half
  b.size = half
  return copy
}

// Swap the places of two tiles. Returns a new tree.
Layout.swap = (tree, id_a, id_b) => {
  let copy = Layout.clone(tree)

  for (let leaf of Layout.leaves(copy)) {
    if (leaf.tile === id_a) {
      leaf.tile = id_b
    }
    else if (leaf.tile === id_b) {
      leaf.tile = id_a
    }
  }

  return copy
}

// Tidy a tree from the layout creator: containers with one item become that item,
// empty containers go away, and a container inside one of the same direction is merged
// into it (its items keep their share of space). Returns a new tree, or null if nothing
// is left.
Layout.normalize = (node) => {
  if (!node || typeof node !== `object`) {
    return null
  }

  let size = node.size > 0 ? node.size : 1

  if (!Array.isArray(node.items)) {
    return { tile: node.tile === undefined ? null : node.tile, size }
  }

  let mode = node.mode === `vertical` ? `vertical` : `horizontal`
  let items = []

  for (let child of node.items.map(Layout.normalize).filter(Boolean)) {
    if (child.items && child.mode === mode) {
      // Spread the child's own size over its items, in proportion
      let total = child.items.reduce((sum, item) => sum + item.size, 0)

      for (let item of child.items) {
        items.push({ ...item, size: Layout.round(child.size * item.size / total) })
      }
    }
    else {
      items.push(child)
    }
  }

  if (items.length === 0) {
    return null
  }

  if (items.length === 1) {
    return { ...items[0], size }
  }

  return { mode, size, items }
}

// Give every node size 1
Layout.reset_sizes = (node) => {
  if (!node.items) {
    return { ...node, size: 1 }
  }

  return { ...node, size: 1, items: node.items.map(Layout.reset_sizes) }
}

// Round a size weight to 4 decimals
Layout.round = (num) => {
  return Math.round(num * 10000) / 10000
}
