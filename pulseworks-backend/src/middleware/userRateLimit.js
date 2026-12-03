export function createUserRateLimiter({ limit, windowMs }) {
  const buckets = new Map()
  let lastCleanup = 0

  return (req, res, next) => {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication is required.',
        errors: [],
      })
    }

    const now = Date.now()
    if (now - lastCleanup >= windowMs) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key)
      }
      lastCleanup = now
    }

    let bucket = buckets.get(userId)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(userId, bucket)
    }

    if (bucket.count >= limit) {
      res.set('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)))
      return res.status(429).json({
        success: false,
        message: 'Too many summarization requests. Try again later.',
        errors: [],
      })
    }

    bucket.count += 1
    return next()
  }
}
