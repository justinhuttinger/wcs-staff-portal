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
