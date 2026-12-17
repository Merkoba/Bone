// When and how soon to retry a failed page. Pure, so it can be tested.
export const RetryRules = {}
RetryRules.delays = [5, 15, 30, 60, 120, 300]
RetryRules.crash_delays = [1, 5, 30, 60, 300]

// Seconds to wait before retry number `attempt` (0 based)
RetryRules.delay = (attempt, delays = RetryRules.delays) => {
  return delays[Math.min(attempt, delays.length - 1)]
}

// True for load errors worth retrying: network and DNS trouble, timeouts and server errors.
// Not for aborted loads, blocked URLs or certificate problems, which a retry will not fix.
// Chromium net errors are negative; HTTP status codes are positive.
RetryRules.should_retry = (code) => {
  if (code >= 500 && code <= 599) {
    return true
  }

  if (code === -3 || code === -20 || code === -27) {
    return false
  }

  // -200 to -299 are certificate errors
  if (code <= -200 && code > -300) {
    return false
  }

  // -1 to -199: connection, DNS and timeout errors; -300 to -399: HTTP protocol errors
  return (code < 0 && code > -200) || (code <= -300 && code > -400)
}
