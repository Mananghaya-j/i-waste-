const FIXED_HOLIDAYS = [
  { month: 0, day: 1, name: 'New Year’s Day', type: 'Regular holiday' },
  { month: 1, day: 25, name: 'EDSA People Power Revolution Anniversary', type: 'Special working holiday' },
  { month: 3, day: 9, name: 'Araw ng Kagitingan', type: 'Regular holiday' },
  { month: 4, day: 1, name: 'Labor Day', type: 'Regular holiday' },
  { month: 5, day: 12, name: 'Independence Day', type: 'Regular holiday' },
  { month: 7, day: 21, name: 'Ninoy Aquino Day', type: 'Special non-working holiday' },
  { month: 10, day: 1, name: 'All Saints’ Day', type: 'Special non-working holiday' },
  { month: 10, day: 2, name: 'All Souls’ Day', type: 'Special working holiday' },
  { month: 10, day: 30, name: 'Bonifacio Day', type: 'Regular holiday' },
  { month: 11, day: 8, name: 'Feast of the Immaculate Conception', type: 'Special non-working holiday' },
  { month: 11, day: 24, name: 'Christmas Eve', type: 'Special non-working holiday' },
  { month: 11, day: 25, name: 'Christmas Day', type: 'Regular holiday' },
  { month: 11, day: 30, name: 'Rizal Day', type: 'Regular holiday' },
  { month: 11, day: 31, name: 'New Year’s Eve', type: 'Special non-working holiday' },
]

function getEasterSunday(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month, day)
}

function getHolidaysForYear(year) {
  const holidays = FIXED_HOLIDAYS.map((holiday) => ({
    ...holiday,
    date: new Date(year, holiday.month, holiday.day),
  }))
  const easterSunday = getEasterSunday(year)
  const maundyThursday = new Date(easterSunday)
  maundyThursday.setDate(maundyThursday.getDate() - 3)
  const goodFriday = new Date(easterSunday)
  goodFriday.setDate(goodFriday.getDate() - 2)
  const blackSaturday = new Date(easterSunday)
  blackSaturday.setDate(blackSaturday.getDate() - 1)

  holidays.push(
    { date: maundyThursday, name: 'Maundy Thursday', type: 'Regular holiday' },
    { date: goodFriday, name: 'Good Friday', type: 'Regular holiday' },
    { date: blackSaturday, name: 'Black Saturday', type: 'Special non-working holiday' },
  )

  const heroesDay = new Date(year, 7, 31)
  while (heroesDay.getDay() !== 1) heroesDay.setDate(heroesDay.getDate() - 1)
  holidays.push({ date: heroesDay, name: 'National Heroes Day', type: 'Regular holiday' })

  return holidays.map((holiday) => ({ ...holiday, kind: 'holiday' }))
}

function getValidDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function getUpcomingWeekItems(events, now = new Date()) {
  const end = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
  const years = new Set([now.getFullYear(), end.getFullYear()])
  const holidays = [...years].flatMap(getHolidaysForYear)
  const eventItems = events.flatMap((event) => {
    const date = getValidDate(event.startsAt)
    return date ? [{ ...event, date, kind: 'event' }] : []
  })

  return [...eventItems, ...holidays]
    .filter((item) => item.date >= now && item.date <= end)
    .sort((a, b) => a.date - b.date)
}
