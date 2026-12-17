// Self-healing tiles: reload after a renderer crash, retry failed loads with growing delays,
// restart pages that hang, and retry everything that failed when the network comes back.
import { net } from 'electron'
import { RetryRules } from './retry_rules.js'
import { Views } from './views.js'
import { Win } from './window.js'

export const Recovery = {}
Recovery.failed = new Map()
Recovery.crashes = new Map()
Recovery.hangs = new Map()
Recovery.online = true
Recovery.poll_ms = 10000
Recovery.hang_ms = 30000
Recovery.crash_window_ms = 10 * 60 * 1000

// A main frame load failed (or answered with a 5xx): retry later
Recovery.on_fail = (id, code, url) => {
  if (!RetryRules.should_retry(code) || !url || url.startsWith(`chrome-error:`)) {
    return
  }

  let entry = Recovery.failed.get(id) || { attempt: 0, timer: null }
  clearTimeout(entry.timer)
  let seconds = RetryRules.delay(entry.attempt)
  entry.url = url
  entry.attempt += 1
  entry.timer = setTimeout(() => Recovery.retry(id), seconds * 1000)
  Recovery.failed.set(id, entry)
  console.info(`Load failed (${code}): ${url}, retry ${entry.attempt} in ${seconds}s`)
}

// Load a failed page again
Recovery.retry = (id) => {
  let entry = Recovery.failed.get(id)

  if (entry && Views.get(id)) {
    Views.load(id, entry.url)
  }
}

// A page loaded: forget its failures
Recovery.on_success = (id) => {
  let entry = Recovery.failed.get(id)

  if (entry) {
    clearTimeout(entry.timer)
    Recovery.failed.delete(id)
  }
}

// The renderer died. Reload, waiting longer if it keeps crashing.
Recovery.on_crash = (id, details) => {
  if (details.reason === `clean-exit`) {
    return
  }

  let now = Date.now()
  let recent = (Recovery.crashes.get(id) || []).filter((time) => now - time < Recovery.crash_window_ms)
  recent.push(now)
  Recovery.crashes.set(id, recent)
  let seconds = RetryRules.delay(recent.length - 1, RetryRules.crash_delays)
  console.info(`Tile renderer gone (${details.reason}), reloading in ${seconds}s`)
  Win.send(`notify`, `A tile crashed and will reload`)

  setTimeout(() => {
    let wc = Views.contents(id)

    if (wc && Views.get(id)) {
      wc.reload()
    }
  }, seconds * 1000)
}

// The page stopped responding. If it is still stuck after a while, kill its renderer;
// the crash handler then reloads it.
Recovery.on_unresponsive = (id) => {
  clearTimeout(Recovery.hangs.get(id))

  Recovery.hangs.set(id, setTimeout(() => {
    let wc = Views.contents(id)
    Recovery.hangs.delete(id)

    if (wc && Views.get(id)) {
      console.info(`Tile unresponsive for ${Recovery.hang_ms / 1000}s, restarting it`)
      wc.forcefullyCrashRenderer()
    }
  }, Recovery.hang_ms))
}

// The page responds again
Recovery.on_responsive = (id) => {
  clearTimeout(Recovery.hangs.get(id))
  Recovery.hangs.delete(id)
}

// A tile went away: drop its timers
Recovery.forget = (id) => {
  Recovery.on_success(id)
  Recovery.on_responsive(id)
  Recovery.crashes.delete(id)
}

// Watch the network; when it comes back, retry every failed tile right away
Recovery.start = () => {
  Recovery.online = net.isOnline()

  setInterval(() => {
    let online = net.isOnline()

    if (online && !Recovery.online) {
      console.info(`Network is back, retrying ${Recovery.failed.size} tile(s)`)

      for (let [id, entry] of Recovery.failed) {
        clearTimeout(entry.timer)
        entry.attempt = 0
        Recovery.retry(id)
      }
    }

    Recovery.online = online
  }, Recovery.poll_ms)
}
