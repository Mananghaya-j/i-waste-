import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'

const reportQueries = {
  pickup: (where) => prisma.pickupRequest.findMany({
    where, take: 5000, orderBy: { createdAt: 'desc' },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, purpose: true, createdAt: true } } },
  }),
  land: (where) => prisma.treeRequest.findMany({
    where, take: 5000, orderBy: { createdAt: 'desc' },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, purpose: true, createdAt: true } } },
  }),
  water: (where) => prisma.waterwayRequest.findMany({
    where, take: 5000, orderBy: { createdAt: 'desc' },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, purpose: true, createdAt: true } } },
  }),
  environmental: (where) => prisma.environmentalReport.findMany({
    where, take: 5000, orderBy: { createdAt: 'desc' },
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, purpose: true, createdAt: true } } },
  }),
  trips: (where) => prisma.tripTicket.findMany({
    where, take: 5000, orderBy: { startedAt: 'desc' },
    include: { truck: { select: { truckId: true, plateNumber: true } }, route: { select: { name: true } }, checkpoints: true },
  }),
}

function monthBounds(month) {
  const [year, monthNumber] = month.split('-').map(Number)
  const start = new Date(Date.UTC(year, monthNumber - 1, 1))
  const end = new Date(Date.UTC(year, monthNumber, 1))
  return { gte: start, lt: end }
}

export function analyticsRange(period, now = new Date()) {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth()
  const today = Date.UTC(year, month, now.getUTCDate())
  if (period === 'weekly') {
    return {
      unit: 'day',
      from: new Date(today - 6 * 24 * 60 * 60 * 1000),
      to: new Date(today + 24 * 60 * 60 * 1000),
    }
  }
  if (period === 'monthly') {
    return {
      unit: 'month',
      from: new Date(Date.UTC(year, month - 11, 1)),
      to: new Date(Date.UTC(year, month + 1, 1)),
    }
  }
  if (period === 'annually') {
    return {
      unit: 'year',
      from: new Date(Date.UTC(year - 4, 0, 1)),
      to: new Date(Date.UTC(year + 1, 0, 1)),
    }
  }
  throw new TypeError('Unsupported analytics period.')
}

export async function requestAnalytics(period, now = new Date()) {
  const range = analyticsRange(period, now)
  const buckets = await prisma.$queryRaw`
    SELECT
      to_char(date_trunc(${range.unit}, created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS date,
      COUNT(*)::int AS requests
    FROM (
      SELECT created_at FROM pickup_requests
      UNION ALL SELECT created_at FROM tree_requests
      UNION ALL SELECT created_at FROM waterway_requests
      UNION ALL SELECT created_at FROM environmental_reports
      UNION ALL SELECT created_at FROM recyclables_requests
    ) AS service_requests
    WHERE created_at >= ${range.from} AND created_at < ${range.to}
    GROUP BY 1
    ORDER BY 1
  `
  return {
    period,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    buckets,
  }
}

function kilograms(value) {
  return Number(value || 0)
}

export function summarizeJunkshopReports(reports) {
  const materials = new Map()
  const householdWeights = new Map()
  const truckWeights = new Map()
  let totalWeightKg = 0
  let totalVolumeM3 = 0

  for (const report of reports) {
    for (const entry of report.materials) {
      const weightKg = kilograms(entry.weightKg)
      const volumeM3 = Number(entry.volumeM3 || 0)
      const materialName = entry.category === 'OTHER' ? entry.otherMaterial : entry.category
      const key = [report.junkshopId, entry.category, materialName, entry.unit, entry.otherUnit || ''].join(':')
      const row = materials.get(key) || {
        junkshopName: report.junkshop.name,
        accreditationNumber: report.junkshop.accreditationNumber,
        category: entry.category,
        materialName,
        quantity: 0,
        unit: entry.unit,
        otherUnit: entry.otherUnit,
        weightKg: 0,
        volumeM3: 0,
      }
      row.quantity += Number(entry.quantity)
      row.weightKg += weightKg
      row.volumeM3 += volumeM3
      materials.set(key, row)
      totalWeightKg += weightKg
      totalVolumeM3 += volumeM3
      if (report.householdAddress) {
        householdWeights.set(report.householdAddress, (householdWeights.get(report.householdAddress) || 0) + weightKg)
      }
      if (report.truckId) {
        truckWeights.set(report.truckId, (truckWeights.get(report.truckId) || 0) + weightKg)
      }
    }
  }

  return {
    totalWeightKg,
    totalVolumeM3,
    materials: [...materials.values()],
    householdWeights,
    truckWeights,
  }
}

export function calculateLandfillKg(totalWasteKg, recyclablesKg) {
  const difference = Number(totalWasteKg) - Number(recyclablesKg)
  return {
    landfillKg: Math.max(0, difference),
    reconciliationExcessKg: Math.max(0, -difference),
  }
}

export async function monthlyVolumeReport({ month, truckId, household }) {
  const completedAt = monthBounds(month)
  const pickupWhere = {
    status: 'COMPLETED',
    completedAt,
    measuredWasteKg: { not: null },
    ...(truckId ? { assignedTruckId: truckId } : {}),
    ...(household ? { address: { contains: household, mode: 'insensitive' } } : {}),
  }
  const recyclablesWhere = {
    status: 'COMPLETED',
    completedAt,
    actualCollectedKg: { not: null },
    ...(truckId ? { assignedTruckId: truckId } : {}),
    ...(household ? { pickupAddress: { contains: household, mode: 'insensitive' } } : {}),
  }
  const [householdGroups, truckGroups, pickupTotals, recyclableTotal, recyclablesByHousehold, recyclablesByTruck, junkshopReports] = await Promise.all([
    prisma.pickupRequest.groupBy({
      by: ['address'],
      where: pickupWhere,
      _sum: { measuredWasteKg: true, measuredRecyclablesKg: true, measuredCompostKg: true },
      orderBy: { address: 'asc' },
    }),
    prisma.pickupRequest.groupBy({
      by: ['assignedTruckId'],
      where: { ...pickupWhere, assignedTruckId: truckId || { not: null } },
      _sum: { measuredWasteKg: true, measuredRecyclablesKg: true, measuredCompostKg: true },
    }),
    prisma.pickupRequest.aggregate({
      where: pickupWhere,
      _sum: { measuredWasteKg: true, measuredRecyclablesKg: true, measuredCompostKg: true },
    }),
    prisma.recyclablesRequest.aggregate({ where: recyclablesWhere, _sum: { actualCollectedKg: true } }),
    prisma.recyclablesRequest.groupBy({
      by: ['pickupAddress'],
      where: recyclablesWhere,
      _sum: { actualCollectedKg: true },
      orderBy: { pickupAddress: 'asc' },
    }),
    prisma.recyclablesRequest.groupBy({
      by: ['assignedTruckId'],
      where: { ...recyclablesWhere, assignedTruckId: truckId || { not: null } },
      _sum: { actualCollectedKg: true },
    }),
    prisma.junkshopMonthlyReport.findMany({
      where: {
        reportMonth: completedAt,
        ...(truckId ? { truckId } : {}),
        ...(household ? { householdAddress: { contains: household, mode: 'insensitive' } } : {}),
      },
      include: {
        junkshop: { select: { name: true, accreditationNumber: true } },
        materials: true,
      },
    }),
  ])
  const junkshopSummary = summarizeJunkshopReports(junkshopReports)
  const truckIds = [...new Set([
    ...truckGroups.map(({ assignedTruckId }) => assignedTruckId),
    ...recyclablesByTruck.map(({ assignedTruckId }) => assignedTruckId),
    ...junkshopSummary.truckWeights.keys(),
  ].filter(Boolean))]
  const truckRecords = await prisma.truck.findMany({
    where: { id: { in: truckIds } },
    select: { id: true, truckId: true, plateNumber: true },
  })
  const truckNames = new Map(truckRecords.map((truck) => [truck.id, truck]))
  const householdVolumes = new Map(householdGroups.map(({ address, _sum }) => [address, {
    address,
    totalWasteKg: kilograms(_sum.measuredWasteKg),
    recyclablesKg: kilograms(_sum.measuredRecyclablesKg),
    compostingKg: kilograms(_sum.measuredCompostKg),
  }]))
  for (const { pickupAddress, _sum } of recyclablesByHousehold) {
    const householdVolume = householdVolumes.get(pickupAddress) || {
      address: pickupAddress, totalWasteKg: 0, recyclablesKg: 0, compostingKg: 0,
    }
    const weight = kilograms(_sum.actualCollectedKg)
    householdVolume.totalWasteKg += weight
    householdVolume.recyclablesKg += weight
    householdVolumes.set(pickupAddress, householdVolume)
  }
  const truckVolumes = new Map(truckGroups.map(({ assignedTruckId, _sum }) => [assignedTruckId, {
    ...(truckNames.get(assignedTruckId) || { id: assignedTruckId, truckId: 'Unknown', plateNumber: '' }),
    totalWasteKg: kilograms(_sum.measuredWasteKg),
    recyclablesKg: kilograms(_sum.measuredRecyclablesKg),
    compostingKg: kilograms(_sum.measuredCompostKg),
  }]))
  for (const { assignedTruckId, _sum } of recyclablesByTruck) {
    const truckVolume = truckVolumes.get(assignedTruckId) || {
      ...(truckNames.get(assignedTruckId) || { id: assignedTruckId, truckId: 'Unknown', plateNumber: '' }),
      totalWasteKg: 0, recyclablesKg: 0, compostingKg: 0,
    }
    const weight = kilograms(_sum.actualCollectedKg)
    truckVolume.totalWasteKg += weight
    truckVolume.recyclablesKg += weight
    truckVolumes.set(assignedTruckId, truckVolume)
  }
  for (const [address, weight] of junkshopSummary.householdWeights) {
    const householdVolume = householdVolumes.get(address) || {
      address, totalWasteKg: 0, recyclablesKg: 0, compostingKg: 0,
    }
    householdVolume.recyclablesKg += weight
    householdVolumes.set(address, householdVolume)
  }
  for (const [assignedTruckId, weight] of junkshopSummary.truckWeights) {
    const truckVolume = truckVolumes.get(assignedTruckId) || {
      ...(truckNames.get(assignedTruckId) || { id: assignedTruckId, truckId: 'Unknown', plateNumber: '' }),
      totalWasteKg: 0, recyclablesKg: 0, compostingKg: 0,
    }
    truckVolume.recyclablesKg += weight
    truckVolumes.set(assignedTruckId, truckVolume)
  }
  const households = [...householdVolumes.values()].map((row) => ({
    ...row,
    ...calculateLandfillKg(row.totalWasteKg, row.recyclablesKg),
  }))
  const trucks = [...truckVolumes.values()].map((row) => ({
    ...row,
    ...calculateLandfillKg(row.totalWasteKg, row.recyclablesKg),
  }))
  const junkshopRecyclablesKg = junkshopSummary.totalWeightKg
  const totalWasteKg = kilograms(pickupTotals._sum.measuredWasteKg)
    + kilograms(recyclableTotal._sum.actualCollectedKg)
  const recyclablesKg = kilograms(pickupTotals._sum.measuredRecyclablesKg)
    + kilograms(recyclableTotal._sum.actualCollectedKg)
    + junkshopRecyclablesKg
  const landfill = calculateLandfillKg(totalWasteKg, recyclablesKg)
  return {
    month,
    filters: { truckId: truckId || null, household: household || null },
    summary: {
      totalWasteKg,
      recyclablesKg,
      compostingKg: kilograms(pickupTotals._sum.measuredCompostKg),
      ...landfill,
      junkshopRecyclablesKg,
      junkshopRecyclablesM3: junkshopSummary.totalVolumeM3,
    },
    households,
    trucks,
    junkshopMaterials: junkshopSummary.materials,
  }
}

function dateBounds(from, to) {
  const bounds = {}
  if (from) {
    const start = new Date(from)
    start.setUTCHours(0, 0, 0, 0)
    bounds.gte = start
  }
  if (to) {
    const end = new Date(to)
    end.setUTCHours(0, 0, 0, 0)
    end.setUTCDate(end.getUTCDate() + 1)
    bounds.lt = end
  }
  return Object.keys(bounds).length ? bounds : undefined
}

function dateFilter(field, range) {
  const bounds = dateBounds(range.from, range.to)
  return bounds ? { [field]: bounds } : {}
}

function countRows(service, groups) {
  return groups.map(({ status, _count }) => ({
    service,
    status,
    requestCount: _count._all,
  }))
}

export async function cityHallReport(range = {}) {
  const requestDate = dateFilter('createdAt', range)
  const collectionDate = dateFilter('completedAt', range)
  const tripDate = dateFilter('startedAt', range)
  const materialDateBounds = dateBounds(range.from, range.to)
  const materialDate = materialDateBounds
    ? { report: { is: { reportMonth: materialDateBounds } } }
    : {}
  const [
    pickupsByStatus,
    treesByStatus,
    waterwaysByStatus,
    recyclablesByStatus,
    environmentalByTypeAndStatus,
    completedPickups,
    completedRecyclables,
    junkshopMaterials,
    junkshopReportCount,
    tripsByRouteAndStatus,
  ] = await Promise.all([
    prisma.pickupRequest.groupBy({ by: ['status'], where: requestDate, _count: { _all: true } }),
    prisma.treeRequest.groupBy({ by: ['status'], where: requestDate, _count: { _all: true } }),
    prisma.waterwayRequest.groupBy({ by: ['status'], where: requestDate, _count: { _all: true } }),
    prisma.recyclablesRequest.groupBy({ by: ['status'], where: requestDate, _count: { _all: true } }),
    prisma.environmentalReport.groupBy({
      by: ['type', 'status'],
      where: requestDate,
      _count: { _all: true },
    }),
    prisma.pickupRequest.aggregate({
      where: { status: 'COMPLETED', ...collectionDate },
      _sum: { measuredWasteKg: true, measuredRecyclablesKg: true, measuredCompostKg: true },
      _count: { _all: true },
    }),
    prisma.recyclablesRequest.aggregate({
      where: { status: 'COMPLETED', ...collectionDate },
      _sum: { actualCollectedKg: true, salePricePhp: true },
      _count: { _all: true },
    }),
    prisma.junkshopMaterialEntry.groupBy({
      by: ['category', 'otherMaterial', 'unit', 'otherUnit'],
      where: materialDate,
      _sum: { quantity: true, weightKg: true, volumeM3: true },
      orderBy: [{ category: 'asc' }, { unit: 'asc' }],
    }),
    prisma.junkshopMonthlyReport.count({
      where: materialDateBounds ? { reportMonth: materialDateBounds } : {},
    }),
    prisma.tripTicket.groupBy({
      by: ['routeId', 'status'],
      where: tripDate,
      _count: { _all: true },
    }),
  ])
  const routeIds = [...new Set(tripsByRouteAndStatus.map(({ routeId }) => routeId).filter(Boolean))]
  const routes = routeIds.length
    ? await prisma.route.findMany({ where: { id: { in: routeIds } }, select: { id: true, name: true } })
    : []
  const routeNames = new Map(routes.map((route) => [route.id, route.name]))
  const serviceRequests = [
    ...countRows('Pickup collection', pickupsByStatus),
    ...countRows('Tree service', treesByStatus),
    ...countRows('Waterway service', waterwaysByStatus),
    ...countRows('Recyclables collection', recyclablesByStatus),
    ...[...new Set(environmentalByTypeAndStatus.map(({ status }) => status))].map((status) => ({
      service: 'Environmental report',
      status,
      requestCount: environmentalByTypeAndStatus
        .filter((entry) => entry.status === status)
        .reduce((total, entry) => total + entry._count._all, 0),
    })),
  ]
  const totalRequests = serviceRequests.reduce((total, row) => total + row.requestCount, 0)
  const completedRequests = serviceRequests
    .filter(({ status }) => status === 'COMPLETED')
    .reduce((total, row) => total + row.requestCount, 0)
  const pickupWasteKg = kilograms(completedPickups._sum.measuredWasteKg)
  const pickupRecyclablesKg = kilograms(completedPickups._sum.measuredRecyclablesKg)
  const pickupCompostKg = kilograms(completedPickups._sum.measuredCompostKg)
  const recyclableRequestKg = kilograms(completedRecyclables._sum.actualCollectedKg)
  const recyclableSalePhp = kilograms(completedRecyclables._sum.salePricePhp)
  const materialRows = junkshopMaterials.map(({ category, otherMaterial, unit, otherUnit, _sum }) => ({
    materialCategory: category,
    material: category === 'OTHER' ? otherMaterial || 'Other' : category,
    quantity: kilograms(_sum.quantity),
    unit: otherUnit || unit,
    weightKg: kilograms(_sum.weightKg),
    volumeM3: kilograms(_sum.volumeM3),
  }))
  const junkshopRecyclablesKg = materialRows.reduce((total, row) => total + row.weightKg, 0)
  const tripRows = tripsByRouteAndStatus.map(({ routeId, status, _count }) => ({
    route: routeNames.get(routeId) || 'Unassigned',
    status,
    tripCount: _count._all,
  }))
  const period = {
    from: range.from ? new Date(range.from).toISOString().slice(0, 10) : 'Beginning of available records',
    to: range.to ? new Date(range.to).toISOString().slice(0, 10) : 'Most recent records',
  }
  const collectionRows = [
    {
      collectionStream: 'Pickup requests',
      recordCount: completedPickups._count._all,
      totalWasteKg: pickupWasteKg,
      recyclablesKg: pickupRecyclablesKg,
      compostingKg: pickupCompostKg,
      landfillKg: calculateLandfillKg(pickupWasteKg, pickupRecyclablesKg).landfillKg,
      saleAmountPhp: 0,
    },
    {
      collectionStream: 'Recyclables requests',
      recordCount: completedRecyclables._count._all,
      totalWasteKg: recyclableRequestKg,
      recyclablesKg: recyclableRequestKg,
      compostingKg: 0,
      landfillKg: 0,
      saleAmountPhp: recyclableSalePhp,
    },
    {
      collectionStream: 'Junkshop reports',
      recordCount: junkshopReportCount,
      totalWasteKg: 0,
      recyclablesKg: junkshopRecyclablesKg,
      compostingKg: 0,
      landfillKg: 0,
      saleAmountPhp: 0,
      volumeM3: materialRows.reduce((total, row) => total + row.volumeM3, 0),
    },
  ]
  const overviewRows = [
    { metric: 'Reporting period start', value: period.from },
    { metric: 'Reporting period end', value: period.to },
    { metric: 'Generated at', value: new Date().toISOString() },
    { metric: 'Total service requests', value: totalRequests },
    { metric: 'Completed service requests', value: completedRequests },
    { metric: 'Completed pickup waste (kg)', value: pickupWasteKg },
    { metric: 'Resident recyclables collected (kg)', value: recyclableRequestKg },
    { metric: 'Junkshop recyclables recorded (kg)', value: junkshopRecyclablesKg },
    { metric: 'Recorded recyclable sale amount (PHP)', value: recyclableSalePhp },
  ]
  const environmentalRows = environmentalByTypeAndStatus.map(({ type, status, _count }) => ({
    reportType: type,
    status,
    reportCount: _count._all,
  }))

  return {
    sheets: [
      { name: 'Overview', rows: overviewRows },
      { name: 'Service Requests', rows: serviceRequests },
      { name: 'Collection Volumes', rows: collectionRows },
      { name: 'Fleet Activity', rows: tripRows },
      { name: 'Environmental', rows: environmentalRows },
      { name: 'Recycling Materials', rows: materialRows },
    ],
  }
}

function volumeReportRows(report) {
  const summary = report.summary
  return [
    { recordType: 'MONTHLY SUMMARY', month: report.month, ...summary },
    ...report.households.map((row) => ({ recordType: 'HOUSEHOLD', month: report.month, ...row })),
    ...report.trucks.map((row) => ({
      recordType: 'TRUCK',
      month: report.month,
      truckId: row.truckId,
      plateNumber: row.plateNumber,
      totalWasteKg: row.totalWasteKg,
      recyclablesKg: row.recyclablesKg,
      compostingKg: row.compostingKg,
      landfillKg: row.landfillKg,
    })),
    ...report.junkshopMaterials.map((row) => ({
      recordType: 'JUNKSHOP MATERIAL',
      month: report.month,
      ...row,
    })),
  ]
}

function scalar(value) {
  if (value instanceof Date) return value.toISOString()
  if (value == null) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function safeCell(value) {
  let text = scalar(value)
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`
  return text
}

function columnsFor(data) {
  return data.length
    ? [...new Set(data.flatMap((record) => Object.keys(record)))]
      .filter((key) => !['requesterId', 'passwordHash', 'qrCodeValue'].includes(key))
    : []
}

export function renderCsv(data, columns) {
  if (!data.length) return 'No records\n'
  const rows = [columns.map((key) => `"${key}"`).join(',')]
  for (const record of data) {
    rows.push(columns.map((key) => `"${safeCell(record[key]).replaceAll('"', '""')}"`).join(','))
  }
  return `${rows.join('\r\n')}\r\n`
}

export async function renderXlsx(data, columns, type) {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'i-WASTE'
  const sheet = workbook.addWorksheet(type.slice(0, 31))
  sheet.columns = columns.map((key) => ({ header: key, key, width: Math.min(Math.max(key.length + 2, 14), 36) }))
  sheet.addRows(data.map((record) => Object.fromEntries(columns.map((key) => [key, safeCell(record[key])]))))
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.getRow(1).font = { bold: true }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export async function renderMultiSheetXlsx(sheets) {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'i-WASTE'
  for (const { name, rows } of sheets) {
    const sheet = workbook.addWorksheet(name.slice(0, 31))
    const columns = columnsFor(rows)
    sheet.columns = columns.map((key) => ({ header: key, key, width: Math.min(Math.max(key.length + 2, 14), 36) }))
    sheet.addRows(rows.map((record) => Object.fromEntries(columns.map((key) => [key, safeCell(record[key])]))))
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    sheet.getRow(1).font = { bold: true }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

export function renderMultiSheetCsv(sheets) {
  const output = []
  for (const { name, rows } of sheets) {
    output.push(`"${safeCell(name).replaceAll('"', '""')}"`)
    const columns = columnsFor(rows)
    output.push(renderCsv(rows, columns).trimEnd())
    output.push('')
  }
  return `${output.join('\r\n')}\r\n`
}

export async function renderPdf(data, columns, type) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: 'A4', margin: 40, bufferPages: false })
    const chunks = []
    document.on('data', (chunk) => chunks.push(chunk))
    document.on('end', () => resolve(Buffer.concat(chunks)))
    document.on('error', reject)
    document.fontSize(16).text(`i-WASTE ${type} report`, { align: 'left' })
    document.fontSize(8).text(`Generated ${new Date().toISOString()} | ${data.length} records`, { align: 'left' })
    document.moveDown()
    if (!data.length) document.fontSize(10).text('No records')
    for (const record of data) {
      const line = columns.map((key) => `${key}: ${safeCell(record[key])}`).join(' | ')
      document.fontSize(7).text(line, { width: 515, lineGap: 2 })
      document.moveDown(0.35)
    }
    document.end()
  })
}

export async function exportReport(type, format, range, req, filters = {}) {
  if (type === 'city-hall') {
    const report = await cityHallReport(range)
    const rows = report.sheets.flatMap(({ name, rows: sheetRows }) =>
      sheetRows.length
        ? sheetRows.map((row) => ({ section: name, ...row }))
        : [{ section: name, note: 'No records' }],
    )
    const columns = columnsFor(rows)
    const content = format === 'xlsx' ? await renderMultiSheetXlsx(report.sheets)
      : format === 'pdf' ? await renderPdf(rows, columns, 'city-hall')
        : Buffer.from(renderMultiSheetCsv(report.sheets), 'utf8')
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, req, {
        action: 'REPORT_EXPORTED',
        entityType: 'Report',
        metadata: {
          type,
          format,
          rowCount: rows.length,
          sheets: report.sheets.map(({ name }) => name),
          privacy: 'aggregated',
        },
      })
    })
    return content
  }
  if (type === 'volumes') {
    const report = await monthlyVolumeReport(filters)
    const rows = volumeReportRows(report)
    const columns = columnsFor(rows)
    const content = format === 'xlsx' ? await renderXlsx(rows, columns, type)
      : format === 'pdf' ? await renderPdf(rows, columns, type)
        : Buffer.from(renderCsv(rows, columns), 'utf8')
    await prisma.$transaction(async (tx) => {
      await writeAudit(tx, req, {
        action: 'REPORT_EXPORTED',
        entityType: 'Report',
        metadata: { type, format, rowCount: rows.length, month: filters.month },
      })
    })
    return content
  }
  const query = reportQueries[type]
  if (!query) throw new AppError(400, 'Unsupported report type.', 'INVALID_REPORT_TYPE')
  const dateField = type === 'trips' ? 'startedAt' : 'createdAt'
  const where = range.from || range.to ? {
    [dateField]: {
      ...(range.from ? { gte: range.from } : {}),
      ...(range.to ? { lte: range.to } : {}),
    },
  } : {}
  const rows = await query(where)
  const columns = columnsFor(rows)
  const content = format === 'xlsx' ? await renderXlsx(rows, columns, type)
    : format === 'pdf' ? await renderPdf(rows, columns, type)
      : Buffer.from(renderCsv(rows, columns), 'utf8')
  await prisma.$transaction(async (tx) => {
    await writeAudit(tx, req, {
      action: 'REPORT_EXPORTED', entityType: 'Report', metadata: { type, format, rowCount: rows.length },
    })
  })
  return content
}
