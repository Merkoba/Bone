import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Navigation } from '../src/main/navigation.js'

const search = `https://search.example/?q=%s`
const check = (text) => Navigation.check_url(text, search)

test(`URLs with a scheme are kept`, () => {
  assert.equal(check(`https://example.com/a?b=c`), `https://example.com/a?b=c`)
  assert.equal(check(`http://192.168.1.5:8080`), `http://192.168.1.5:8080`)
  assert.equal(check(`  about:blank `), `about:blank`)
})

test(`localhost and IP addresses get http`, () => {
  assert.equal(check(`localhost`), `http://localhost`)
  assert.equal(check(`localhost:3000/path`), `http://localhost:3000/path`)
  assert.equal(check(`127.0.0.1:8080`), `http://127.0.0.1:8080`)
  assert.equal(check(`192.168.1.20`), `http://192.168.1.20`)
  assert.equal(check(`[::1]:8080`), `http://[::1]:8080`)
  assert.equal(check(`app.localhost`), `http://app.localhost`)
})

test(`one word with a dot gets https`, () => {
  assert.equal(check(`example.com`), `https://example.com`)
  assert.equal(check(`example.com:8443/x`), `https://example.com:8443/x`)
})

test(`a single-label host with a port gets http`, () => {
  assert.equal(check(`nas:5000`), `http://nas:5000`)
})

test(`anything else is a search, encoded`, () => {
  assert.equal(check(`hello world`), `https://search.example/?q=hello%20world`)
  assert.equal(check(`cats`), `https://search.example/?q=cats`)
  assert.equal(check(`a&b=c d`), `https://search.example/?q=a%26b%3Dc%20d`)
  assert.equal(check(`what is example.com`), `https://search.example/?q=what%20is%20example.com`)
})

test(`a search page without %s gets the query appended`, () => {
  assert.equal(Navigation.check_url(`x y`, `https://s.example/?q=`), `https://s.example/?q=x%20y`)
})

test(`empty input gives an empty string`, () => {
  assert.equal(check(`   `), ``)
})

test(`tiles may only load http, https and about:blank`, () => {
  assert.ok(Navigation.is_allowed(`https://example.com`))
  assert.ok(Navigation.is_allowed(`http://localhost:3000`))
  assert.ok(Navigation.is_allowed(`about:blank`))
  assert.ok(!Navigation.is_allowed(`file:///etc/passwd`))
  assert.ok(!Navigation.is_allowed(`javascript:alert(1)`))
  assert.ok(!Navigation.is_allowed(`chrome://gpu`))
  assert.ok(!Navigation.is_allowed(`not a url`))
})
