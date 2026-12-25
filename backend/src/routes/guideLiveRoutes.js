import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../database/prisma.js'
import { guideLiveStore } from '../database/guideLiveStore.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../utils/errors.js'

const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000
const pingSchema = z.object({
  ping_id: z.string().uuid(),
  route_id: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speed: z.number().min(0).max(100).optional(),
  heading: z.number().min(0).max(360).optional(),
  recorded_at: z.number().int().positive(),
}).strict()
const payloadSchema = z.union([
  pingSchema,
  z.array(pingSchema).min(1).max(50),
])
const buckets = new Map()
const router = Router()
const activeGuidesRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})

function guideWriteRateLimit(req, res, next) {
  const now = Date.now()
  const key = req.user.id
  const burst = 4
  const bucket = buckets.get(key) || { tokens: burst, updatedAt: now, lastRequestAt: now }
  bucket.tokens = Math.min(burst, bucket.tokens + (now - bucket.updatedAt) / 5000)
  bucket.updatedAt = now

  if (bucket.tokens < 1) {
    const retrySeconds = Math.ceil((1 - bucket.tokens) * 5)
    res.set('Retry-After', String(retrySeconds))
    return next(new AppError(429, 'Location updates are arriving too quickly.', 'GUIDE_LOCATION_RATE_LIMIT'))
  }

  bucket.tokens -= 1
  bucket.lastRequestAt = now
  buckets.set(key, bucket)
  if (buckets.size > 1000) {
    for (const [guideId, entry] of buckets) {
      if (now - entry.lastRequestAt > 60 * 60 * 1000) buckets.delete(guideId)
    }
  }
  return next()
}

async function validateAssignedRoutes(guideId, pings, now) {
  const routeIds = [...new Set(pings.map((ping) => ping.route_id).filter(Boolean))]
  if (!routeIds.length) return
  const assignedTrips = await prisma.tripTicket.findMany({
    where: {
      guideId,
      routeId: { in: routeIds },
      OR: [
        { status: 'ACTIVE' },
        { startedAt: { gte: new Date(now - MAX_CLOCK_SKEW_MS) } },
      ],
    },
    select: { routeId: true },
  })
  const allowedRouteIds = new Set(assignedTrips.map((trip) => trip.routeId))
  if (routeIds.some((routeId) => !allowedRouteIds.has(routeId))) {
    throw new AppError(403, 'The route is not assigned to this Guide.', 'GUIDE_ROUTE_FORBIDDEN')
  }
}

router.get('/active', activeGuidesRateLimit, (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.type('application/json').send(guideLiveStore.getActiveJson())
})

router.post(
  '/location',
  authenticate,
  authorize('GUIDE'),
  guideWriteRateLimit,
  validate({ body: payloadSchema }),
  async (req, res) => {
    const pings = Array.isArray(req.body) ? req.body : [req.body]
    const now = Date.now()
    if (pings.some((ping) => Math.abs(now - ping.recorded_at) > MAX_CLOCK_SKEW_MS)) {
      throw new AppError(400, 'Ping timestamps must be within 24 hours of server time.', 'GUIDE_PING_TIMESTAMP_INVALID')
    }
    await validateAssignedRoutes(req.user.id, pings, now)
    res.json({ ok: true, accepted: guideLiveStore.savePings(req.user.id, pings) })
  },
)

export default router
