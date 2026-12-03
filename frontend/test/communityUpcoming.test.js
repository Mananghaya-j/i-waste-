import assert from 'node:assert/strict'
import test from 'node:test'
import { getUpcomingWeekItems } from '../src/utils/communityUpcoming.js'

test('upcoming sidebar items include events and holidays only in the next seven days', () => {
  const now = new Date(2026, 11, 3, 12)
  const items = getUpcomingWeekItems([
    { id: 'cleanup', title: 'Community cleanup', startsAt: new Date(2026, 11, 6, 9).toISOString() },
    { id: 'later', title: 'Community meeting', startsAt: new Date(2026, 11, 12, 9).toISOString() },
    { id: 'undated', title: 'Unscheduled activity', startsAt: 'invalid' },
  ], now)

  assert.ok(items.some((item) => item.kind === 'event' && item.id === 'cleanup'))
  assert.ok(items.some((item) => item.kind === 'holiday' && item.name === 'Feast of the Immaculate Conception'))
  assert.ok(!items.some((item) => item.id === 'later' || item.id === 'undated'))
})

test('upcoming sidebar handles events and holidays across New Year', () => {
  const now = new Date(2026, 11, 30, 12)
  const items = getUpcomingWeekItems([
    { id: 'new-year-drive', title: 'New Year cleanup', startsAt: new Date(2027, 0, 2, 9).toISOString() },
  ], now)

  assert.ok(items.some((item) => item.kind === 'event' && item.id === 'new-year-drive'))
  assert.ok(items.some((item) => item.kind === 'holiday' && item.name === 'New Year’s Day'))
})
