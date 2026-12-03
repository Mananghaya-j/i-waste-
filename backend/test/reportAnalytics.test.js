import assert from 'node:assert/strict'
import test from 'node:test'
import { analyticsRange } from '../src/services/reportService.js'

test('analytics date ranges cover the selected weekly, monthly, and annual periods', () => {
  const now = new Date('2026-12-03T17:00:00.000Z')

  assert.deepEqual(analyticsRange('weekly', now), {
    unit: 'day',
    from: new Date('2026-11-27T00:00:00.000Z'),
    to: new Date('2026-12-04T00:00:00.000Z'),
  })
  assert.deepEqual(analyticsRange('monthly', now), {
    unit: 'month',
    from: new Date('2026-01-01T00:00:00.000Z'),
    to: new Date('2027-01-01T00:00:00.000Z'),
  })
  assert.deepEqual(analyticsRange('annually', now), {
    unit: 'year',
    from: new Date('2022-01-01T00:00:00.000Z'),
    to: new Date('2027-01-01T00:00:00.000Z'),
  })
  assert.throws(() => analyticsRange('daily', now), /Unsupported analytics period/)
})
