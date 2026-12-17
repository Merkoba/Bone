import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FileNames } from '../src/main/file_names.js'
import { History } from '../src/main/history.js'
import { Navigation } from '../src/main/navigation.js'
import { Permissions } from '../src/main/permissions.js'

const items = [
  { url: `https://news.example.com/`, title: `Example News`, date: 100, count: 3 },
  { url: `https://www.example.com/docs`, title: `Docs`, date: 300, count: 1 },
  { url: `https://other.org/example`, title: `Other`, date: 200, count: 9 },
  { url: `http://nas.local:5000/`, title: `NAS dashboard`, date: 50, count: 1 },
]

test(`empty search lists the most recent first`, () => {
  assert.deepEqual(History.search(items, ``, 2).map((i) => i.date), [300, 200])
})

test(`address prefix first, then phrase in the title, then phrase in the address`, () => {
  let urls = History.search(items, `example`).map((i) => i.url)
  assert.deepEqual(urls, [`https://www.example.com/docs`, `https://news.example.com/`, `https://other.org/example`])
  assert.equal(History.search(items, `news.ex`)[0].url, `https://news.example.com/`)
})

test(`the whole phrase in a title beats loose word matches`, () => {
  let pages = [
    { url: `http://localhost/start`, title: `Page start`, date: 9, count: 9 },
    { url: `http://localhost/c`, title: `Page c`, date: 1, count: 1 },
  ]

  assert.equal(History.search(pages, `page c`)[0].title, `Page c`)
})

test(`every word must match the URL or the title`, () => {
  assert.deepEqual(History.search(items, `nas dash`).map((i) => i.url), [`http://nas.local:5000/`])
  assert.deepEqual(History.search(items, `nas news`), [])
  assert.equal(History.search(items, `DOCS`).length, 1)
})

test(`only http and https pages are remembered`, () => {
  assert.ok(History.wanted(`https://example.com`))
  assert.ok(!History.wanted(`about:blank`))
  assert.ok(!History.wanted(`data:text/html,hi`))
  assert.ok(!History.wanted(`https://example.com/${`x`.repeat(600)}`))
})

test(`permissions: always allowed, allow list, and default deny`, () => {
  let list = { 'https://meet.example': [`media`] }
  assert.ok(Permissions.decide({}, `https://any.example`, `fullscreen`))
  assert.ok(Permissions.decide(list, `https://meet.example`, `media`))
  assert.ok(!Permissions.decide(list, `https://meet.example`, `geolocation`))
  assert.ok(!Permissions.decide(list, `https://evil.example`, `media`))
  assert.ok(!Permissions.decide(undefined, `https://meet.example`, `notifications`))
  assert.equal(Permissions.origin_of(`https://meet.example/room?x=1`), `https://meet.example`)
})

test(`http fallback only for local hosts typed without a scheme`, () => {
  let check = (text) => Navigation.http_fallback(text, Navigation.check_url(text, `https://s/?q=%s`))
  assert.equal(check(`nas.local`), `http://nas.local`)
  assert.equal(check(`router.lan/admin`), `http://router.lan/admin`)
  assert.equal(check(`printer.home.arpa:631`), `http://printer.home.arpa:631`)
  assert.equal(check(`example.com`), ``)
  assert.equal(check(`https://nas.local`), ``)
  assert.equal(check(`localhost:3000`), ``, `already http`)
  assert.equal(check(`hello world`), ``, `a search`)
  assert.equal(check(`cats`), ``, `a one-word search`)
})

test(`unique download paths never overwrite`, () => {
  let taken = new Set([`/d/photo.jpg`, `/d/photo (1).jpg`, `/d/notes`])
  let exists = (file) => taken.has(file)
  assert.equal(FileNames.unique_path(`/d`, `new.png`, exists), `/d/new.png`)
  assert.equal(FileNames.unique_path(`/d`, `photo.jpg`, exists), `/d/photo (2).jpg`)
  assert.equal(FileNames.unique_path(`/d`, `notes`, exists), `/d/notes (1)`)
})

test(`file names from URLs are safe`, () => {
  assert.equal(FileNames.from_url(`https://x.example/img/cat%20pic.jpg?size=2`), `cat pic.jpg`)
  assert.equal(FileNames.from_url(`https://x.example/a/..%2F..%2Fetc%2Fpasswd`), `.._.._etc_passwd`.replace(/^\.+/, ``))
  assert.equal(FileNames.from_url(`https://x.example/`), `download`)
  assert.equal(FileNames.from_url(`not a url`), `download`)
})
