import Database from 'better-sqlite3'
import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { env } from '../config/env.js'

const DAY_MS = 24 * 60 * 60 * 1000
const LIVE_WINDOW_MS = 10 * 60 * 1000
const CACHE_TTL_MS = 4000

export function createGuideLiveStore(filePath = env.GUIDE_LIVE_DB_PATH || './data/guide-live.sqlite', { scheduleCleanup = true } = {}) {
  const resolvedPath = filePath === ':memory:' ? filePath : path.resolve(filePath)
  if (resolvedPath !== ':memory:') mkdirSync(path.dirname(resolvedPath), { recursive: true, mode: 0o700 })

  const db = new Database(resolvedPath)
  if (resolvedPath !== ':memory:' && process.platform !== 'win32') chmodSync(resolvedPath, 0o600)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  db.pragma('busy_timeout = 5000')
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS guide_live (
      guide_id TEXT PRIMARY KEY,
      route_id TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      speed REAL DEFAULT 0,
      heading REAL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS guide_pings (
      ping_id TEXT PRIMARY KEY,
      guide_id TEXT NOT NULL,
      route_id TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      recorded_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_guide_pings_lookup
      ON guide_pings (guide_id, recorded_at);
  `)

  const insertPing = db.prepare(`
    INSERT OR IGNORE INTO guide_pings (ping_id, guide_id, route_id, lat, lng, recorded_at)
    VALUES (@ping_id, @guide_id, @route_id, @lat, @lng, @recorded_at)
  `)
  const upsertLive = db.prepare(`
    INSERT INTO guide_live (guide_id, route_id, lat, lng, speed, heading, updated_at)
    VALUES (@guide_id, @route_id, @lat, @lng, @speed, @heading, @recorded_at)
    ON CONFLICT(guide_id) DO UPDATE SET
      route_id = excluded.route_id,
      lat = excluded.lat,
      lng = excluded.lng,
      speed = excluded.speed,
      heading = excluded.heading,
      updated_at = excluded.updated_at
    WHERE excluded.updated_at >= guide_live.updated_at
  `)
  const writeBatch = db.transaction((guideId, pings) => {
    let accepted = 0
    for (const ping of pings) {
      const row = {
        ping_id: ping.ping_id,
        guide_id: guideId,
        route_id: ping.route_id ?? null,
        lat: ping.lat,
        lng: ping.lng,
        speed: ping.speed ?? 0,
        heading: ping.heading ?? 0,
        recorded_at: ping.recorded_at,
      }
      if (insertPing.run(row).changes) {
        accepted += 1
        upsertLive.run(row)
      }
    }
    return accepted
  })
  const readActive = db.prepare(`
    SELECT guide_id, route_id, lat, lng, speed, heading, updated_at
    FROM guide_live
    WHERE updated_at >= ?
    ORDER BY updated_at DESC
  `)
  const prunePings = db.prepare('DELETE FROM guide_pings WHERE recorded_at < ?')

  let cachedJson = ''
  let cacheExpiresAt = 0
  let cleanupTimer

  function prune(now = Date.now()) {
    prunePings.run(now - 30 * DAY_MS)
  }

  function getActiveJson(now = Date.now()) {
    if (now < cacheExpiresAt) return cachedJson
    cachedJson = JSON.stringify({ data: readActive.all(now - LIVE_WINDOW_MS) })
    cacheExpiresAt = now + CACHE_TTL_MS
    return cachedJson
  }

  function savePings(guideId, pings) {
    const accepted = writeBatch(guideId, pings)
    cacheExpiresAt = 0
    return accepted
  }

  if (scheduleCleanup) {
    prune()
    cleanupTimer = setInterval(() => {
      try {
        prune()
      } catch (error) {
        console.error('Guide ping cleanup failed.', { name: error.name, code: error.code })
      }
    }, DAY_MS)
    cleanupTimer.unref()
  }

  return {
    savePings,
    getActiveJson,
    healthCheck: () => db.prepare('SELECT 1').get(),
    close() {
      if (cleanupTimer) clearInterval(cleanupTimer)
      db.close()
    },
  }
}

export const guideLiveStore = createGuideLiveStore()
