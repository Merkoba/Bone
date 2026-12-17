import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Layout } from '../src/main/layout.js'

const bounds = { x: 0, y: 36, width: 1200, height: 764 }

// Tiles must fill the bounds without overlapping, with exactly `gap` between neighbours
const check_cover = (rects, b, gap) => {
  let area = rects.tiles.reduce((sum, t) => sum + t.width * t.height, 0)
  let gaps = rects.handles.reduce((sum, h) => sum + h.width * h.height, 0)
  assert.equal(area + gaps, b.width * b.height)

  for (let t of rects.tiles) {
    assert.ok(t.x >= b.x && t.y >= b.y)
    assert.ok(t.x + t.width <= b.x + b.width && t.y + t.height <= b.y + b.height)
  }

  for (let h of rects.handles) {
    assert.equal(h.mode === `horizontal` ? h.width : h.height, gap)
  }
}

test(`every built-in layout builds and covers the bounds`, () => {
  for (let name of Layout.names) {
    let tree = Layout.builtin(name)
    assert.ok(tree, name)
    let count = Layout.leaves(tree).length
    let filled = Layout.assign(tree, Array.from({ length: count }, (_, i) => `t${i}`))
    let rects = Layout.compute_rects(filled, bounds, 8)
    assert.equal(rects.tiles.length, count, name)
    check_cover(rects, bounds, 8)
  }
})

test(`built-in layouts have the expected shapes`, () => {
  assert.equal(Layout.leaves(Layout.builtin(`single`)).length, 1)
  assert.equal(Layout.leaves(Layout.builtin(`4_column`)).length, 4)
  assert.equal(Layout.leaves(Layout.builtin(`2_top_2_bottom`)).length, 4)
  assert.equal(Layout.leaves(Layout.builtin(`3_left_1_right`)).length, 4)
  assert.equal(Layout.builtin(`1_top_3_bottom`).mode, `vertical`)
  assert.equal(Layout.builtin(`1_left_2_right`).mode, `horizontal`)
  assert.equal(Layout.builtin(`nope`), null)
})

test(`two columns split evenly around the gap`, () => {
  let tree = Layout.assign(Layout.builtin(`2_column`), [`a`, `b`])
  let rects = Layout.compute_rects(tree, { x: 0, y: 0, width: 1008, height: 500 }, 8)
  assert.deepEqual(rects.tiles[0], { id: `a`, x: 0, y: 0, width: 500, height: 500 })
  assert.deepEqual(rects.tiles[1], { id: `b`, x: 508, y: 0, width: 500, height: 500 })
  assert.equal(rects.handles.length, 1)
  assert.deepEqual(rects.handles[0].lengths, [500, 500])
  assert.equal(rects.handles[0].x, 500)
})

test(`odd sizes never leave a pixel uncovered`, () => {
  let tree = Layout.assign(Layout.builtin(`3_column`), [`a`, `b`, `c`])
  tree.items[0].size = 1.37

  for (let width of [301, 777, 1001, 1919]) {
    let b = { x: 0, y: 0, width, height: 333 }
    check_cover(Layout.compute_rects(tree, b, 7), b, 7)
  }
})

test(`resize moves only the two neighbours and keeps their total`, () => {
  let tree = Layout.assign(Layout.builtin(`3_column`), [`a`, `b`, `c`])
  let b = { x: 0, y: 0, width: 916, height: 400 }
  let rects = Layout.compute_rects(tree, b, 8)
  let resized = Layout.resize(tree, rects.handles[0], 100)
  let sizes = resized.items.map((item) => item.size)
  assert.equal(sizes[2], 1)
  assert.ok(Math.abs(sizes[0] + sizes[1] - 2) < 1e-9)
  let after = Layout.compute_rects(resized, b, 8)
  assert.equal(after.tiles[0].width, 400)
  assert.equal(after.tiles[1].width, 200)
  assert.equal(tree.items[0].size, 1, `original tree is unchanged`)
})

test(`resize clamps to the minimum length`, () => {
  let tree = Layout.assign(Layout.builtin(`2_row`), [`a`, `b`])
  let b = { x: 0, y: 0, width: 400, height: 408 }
  let rects = Layout.compute_rects(tree, b, 8)
  let resized = Layout.resize(tree, rects.handles[0], 10000, 40)
  let after = Layout.compute_rects(resized, b, 8)
  assert.equal(after.tiles[1].height, 40)
})

test(`resize works on nested containers`, () => {
  let tree = Layout.assign(Layout.builtin(`1_left_2_right`), [`a`, `b`, `c`])
  let b = { x: 0, y: 0, width: 808, height: 808 }
  let rects = Layout.compute_rects(tree, b, 8)
  let inner = rects.handles.find((h) => h.path.length === 1)
  assert.equal(inner.mode, `vertical`)
  let resized = Layout.resize(tree, inner, -100)
  let after = Layout.compute_rects(resized, b, 8)
  let by_id = Object.fromEntries(after.tiles.map((t) => [t.id, t]))
  assert.equal(by_id.b.height, 300)
  assert.equal(by_id.c.height, 500)
  assert.equal(by_id.a.width, 400)
})

test(`reset_handle equalises the two neighbours`, () => {
  let tree = Layout.assign(Layout.builtin(`2_column`), [`a`, `b`])
  tree.items[0].size = 1.6
  tree.items[1].size = 0.4
  let rects = Layout.compute_rects(tree, bounds, 8)
  let reset = Layout.reset_handle(tree, rects.handles[0])
  assert.deepEqual(reset.items.map((i) => i.size), [1, 1])
})

test(`proportions survive a window resize`, () => {
  let tree = Layout.assign(Layout.builtin(`2_column`), [`a`, `b`])
  tree.items[0].size = 1.5
  tree.items[1].size = 0.5
  let small = Layout.compute_rects(tree, { x: 0, y: 0, width: 408, height: 100 }, 8)
  let big = Layout.compute_rects(tree, { x: 0, y: 0, width: 1608, height: 100 }, 8)
  assert.equal(small.tiles[0].width, 300)
  assert.equal(big.tiles[0].width, 1200)
})

test(`swap exchanges two tiles and keeps sizes in place`, () => {
  let tree = Layout.assign(Layout.builtin(`1_top_2_bottom`), [`a`, `b`, `c`])
  tree.items[0].size = 2
  let swapped = Layout.swap(tree, `a`, `c`)
  assert.deepEqual(Layout.tile_ids(swapped), [`c`, `b`, `a`])
  assert.equal(swapped.items[0].size, 2)
})
