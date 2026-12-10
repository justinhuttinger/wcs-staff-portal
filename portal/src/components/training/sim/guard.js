// Wraps an async function so a second call while one is still running is
// dropped (returns undefined). Used for Submit: two fast clicks land before
// React re-renders the disabled button.
export function singleFlight(fn) {
  let pending = false
  return async (...args) => {
    if (pending) return undefined
    pending = true
    try {
      return await fn(...args)
    } finally {
      pending = false
    }
  }
}

// For loads where only the newest request matters (switching GHL/ABC, Reset):
// latest(promise) resolves { current, value }. `current` is false when a newer
// request started meanwhile, so the caller ignores the stale result. Errors
// from a stale request are swallowed; errors from the latest one are thrown.
export function latestOnly() {
  let seq = 0
  return async (promise) => {
    const mine = ++seq
    try {
      const value = await promise
      return { current: mine === seq, value }
    } catch (err) {
      if (mine !== seq) return { current: false, value: undefined }
      throw err
    }
  }
}
