import test from 'node:test'
import assert from 'node:assert/strict'
import { pickupSchema, treeSchema, environmentalReportSchema, recyclablesSchema, statusUpdateSchema, referenceSchema } from '../src/validations/requests.js'
import { publicTracking } from '../src/services/requestService.js'
import { createReference } from '../src/utils/reference.js'
import { renderCsv, renderMultiSheetCsv, renderMultiSheetXlsx, renderPdf, renderXlsx } from '../src/services/reportService.js'
import ExcelJS from 'exceljs'
import { isAllowedOrigin } from '../src/utils/corsOrigin.js'
import { nativeRefreshTokenSchema, updateProfileSchema } from '../src/validations/auth.js'
import { publicTripListQuerySchema } from '../src/validations/trucks.js'
import { requestListQuerySchema } from '../src/routes/requestRoutes.js'

test('request list date filters accept real calendar dates only', () => {
  assert.equal(requestListQuerySchema.safeParse({ date: '2026-12-28' }).success, true)
  assert.equal(requestListQuerySchema.safeParse({ date: '2026-02-30' }).success, false)
  assert.equal(requestListQuerySchema.safeParse({ date: '2026-2-3' }).success, false)
})

test('profile updates accept name and optional contact details but reject empty changes', () => {
  assert.deepEqual(updateProfileSchema.parse({ fullName: 'Resident Example', contactNumber: '' }), {
    fullName: 'Resident Example',
    contactNumber: null,
  })
  assert.equal(updateProfileSchema.safeParse({}).success, false)
  assert.equal(updateProfileSchema.safeParse({ email: 'new@example.com' }).success, false)
})

test('public tracking filters validate truck ids and date ranges', () => {
  assert.equal(publicTripListQuerySchema.safeParse({ truckId: 'not-a-uuid' }).success, false)
  assert.equal(publicTripListQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success, false)
})

test('pickup validates special waste subtype and requires a description for Others', () => {
  const valid = pickupSchema.safeParse({
    contactNumber: '09171234567',
    address: 'Rizal Street, Barangay Central',
    category: 'SPECIAL',
    specialWasteType: 'Others',
    otherWaste: 'Broken ceramic tiles',
  })
  assert.equal(valid.success, true)

  const invalid = pickupSchema.safeParse({
    contactNumber: '09171234567',
    address: 'Rizal Street, Barangay Central',
    category: 'SPECIAL',
    specialWasteType: 'Others',
  })
  assert.equal(invalid.success, false)
})

test('cooking oil pickup requires a positive quantity', () => {
  const result = pickupSchema.safeParse({
    contactNumber: '09171234567',
    address: 'Rizal Street, Barangay Central',
    category: 'COOKING_OIL',
    oilQuantityLiters: '0',
  })
  assert.equal(result.success, false)
})

test('private-land tree requests accept missing documents and default the instruction flag', () => {
  const result = treeSchema.safeParse({
    contactNumber: '09171234567',
    location: 'Rizal Street, Barangay Central',
    landClassification: 'PRIVATE',
    requestType: 'PRUNING',
    hazardDescription: 'Branches are touching the overhead power line.',
  })
  assert.equal(result.success, true)
  assert.equal(result.data.instructionsAccepted, false)
})

test('anonymous environmental reports do not require reporter contact details', () => {
  const result = environmentalReportSchema.safeParse({
    anonymous: 'true',
    type: 'ILLEGAL_DUMPING',
    location: 'Creek access road, Barangay Central',
    description: 'Several bags of household waste were left beside the creek.',
  })
  assert.equal(result.success, true)
  assert.equal(result.data.anonymous, true)
})

test('identified environmental reports require phone or email contact', () => {
  const base = {
    anonymous: 'false',
    type: 'MISSED_COLLECTION',
    location: 'Rizal Street, Barangay Central',
    description: 'Garbage was not collected on the scheduled pickup day.',
  }
  assert.equal(environmentalReportSchema.safeParse(base).success, false)
  assert.equal(environmentalReportSchema.safeParse({ ...base, email: 'resident@example.com' }).success, true)
})

test('recyclables requests require a valid pickup address, fulfillment, and preferred date', () => {
  const result = recyclablesSchema.safeParse({
    contactNumber: '09171234567',
    materialType: 'Plastic',
    estimatedWeightKg: '4.5',
    pickupAddress: 'Rizal Street, Barangay Central',
    fulfillment: 'Pickup',
    preferredDate: '2026-12-01',
  })
  assert.equal(result.success, true)
  assert.equal(result.data.estimatedWeightKg, 4.5)
})

test('recyclables requests accept multi-material drop-off without pickup-only fields', () => {
  const result = recyclablesSchema.safeParse({
    contactNumber: '09171234567',
    materialType: 'Plastic',
    materials: JSON.stringify([
      { materialType: 'Plastic', otherMaterialType: '', volumeLiters: 12.5 },
      { materialType: 'Other', otherMaterialType: 'Textile', volumeLiters: 3 },
    ]),
    fulfillment: 'Drop-off',
    preferredDate: '2026-12-28',
  })
  assert.equal(result.success, true)
  assert.equal(result.data.pickupAddress, undefined)
  assert.equal(result.data.materials[1].otherMaterialType, 'Textile')

  assert.equal(recyclablesSchema.safeParse({
    contactNumber: '09171234567',
    materialType: 'Plastic',
    materials: [{ materialType: 'Plastic', volumeLiters: 12 }],
    fulfillment: 'Pickup',
    preferredDate: '2026-12-28',
  }).success, false)
})

test('pickup measurement validation prevents component weights exceeding total kilograms', () => {
  const result = statusUpdateSchema.safeParse({
    status: 'COMPLETED',
    measuredWasteKg: '10',
    measuredRecyclablesKg: '7',
    measuredCompostKg: '4',
  })
  assert.equal(result.success, false)
})

test('recyclables sale price is optional, accepts PHP totals to two decimals, and can be cleared', () => {
  assert.equal(statusUpdateSchema.safeParse({ status: 'SCHEDULED' }).success, true)
  assert.equal(statusUpdateSchema.parse({ status: 'SCHEDULED', salePricePhp: '1250.50' }).salePricePhp, 1250.5)
  assert.equal(statusUpdateSchema.parse({ status: 'SCHEDULED', salePricePhp: '' }).salePricePhp, '')
  assert.equal(statusUpdateSchema.safeParse({ status: 'SCHEDULED', salePricePhp: '-1' }).success, false)
  assert.equal(statusUpdateSchema.safeParse({ status: 'SCHEDULED', salePricePhp: '12.345' }).success, false)
})

test('public request tracking only exposes a set sale price for recyclable requests', () => {
  const record = {
    referenceNo: 'IW-RC-260101-ABCDEF123456',
    status: 'COMPLETED',
    createdAt: new Date('2026-01-01T10:00:00Z'),
    updatedAt: new Date('2026-01-02T10:00:00Z'),
    statusHistory: [],
    salePricePhp: '1250.50',
  }
  assert.equal(publicTracking(record, 'recyclables').salePricePhp, '1250.50')
  assert.equal('salePricePhp' in publicTracking({ ...record, salePricePhp: null }, 'recyclables'), false)
  assert.equal('salePricePhp' in publicTracking(record, 'pickup'), false)
})

test('reference numbers include the type prefix and random suffix', () => {
  const referenceNo = createReference('PU')
  assert.match(referenceNo, /^IW-PU-\d{6}-[A-F0-9]{16}$/)
  assert.equal(referenceSchema.safeParse({ referenceNo }).success, true)
  assert.equal(referenceSchema.safeParse({ referenceNo: 'IW-PU-260101-INVALID' }).success, false)
  assert.equal(referenceSchema.safeParse({ referenceNo: 'IW-RC-260101-ABCDEF123456' }).success, true)
  assert.equal(referenceSchema.safeParse({ referenceNo: 'DEMO-RC-1001' }).success, true)
  assert.equal(referenceSchema.safeParse({ referenceNo: 'DEMO-RC-ABC' }).success, false)
})

test('CSV export neutralizes formula cells', () => {
  const csv = renderCsv([{ description: '=1+1' }], ['description'])
  assert.match(csv, /"'=1\+1"/)
})

test('XLSX export is readable and stores user text as plain strings', async () => {
  const workbookBytes = await renderXlsx([{ description: '=1+1' }], ['description'], 'pickup')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(workbookBytes)
  assert.equal(workbook.worksheets[0].getCell('A2').value, "'=1+1")
})

test('City Hall export renders separate workbook sheets and labeled CSV sections', async () => {
  const sheets = [
    { name: 'Overview', rows: [{ metric: 'Requests', value: 12 }] },
    { name: 'Fleet Activity', rows: [{ route: 'North Route', tripCount: 3 }] },
  ]
  const workbookBytes = await renderMultiSheetXlsx(sheets)
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(workbookBytes)

  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['Overview', 'Fleet Activity'])
  assert.equal(workbook.getWorksheet('Overview').getCell('A2').value, 'Requests')

  const csv = renderMultiSheetCsv(sheets)
  assert.match(csv, /"Overview"/)
  assert.match(csv, /"Fleet Activity"/)
  assert.match(csv, /North Route/)
})

test('PDF export returns a PDF document', async () => {
  const pdf = await renderPdf([{ referenceNo: 'IW-PU-123456-ABCDEF123456' }], ['referenceNo'], 'pickup')
  assert.equal(pdf.toString('ascii', 0, 5), '%PDF-')
})

test('development CORS allows loopback and private LAN hosts only', () => {
  const allowedOrigins = ['http://localhost:5173']
  assert.equal(isAllowedOrigin('http://127.0.0.1:5182', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('http://localhost:5175', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('http://192.168.1.45:5173', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('http://10.0.0.8:5173', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('http://172.31.0.5:5173', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('http://[fd12::5]:5173', allowedOrigins, 'development'), true)
  assert.equal(isAllowedOrigin('https://localhost:5175', allowedOrigins, 'development'), false)
  assert.equal(isAllowedOrigin('http://8.8.8.8:5173', allowedOrigins, 'development'), false)
  assert.equal(isAllowedOrigin('https://untrusted.example', allowedOrigins, 'development'), false)
  assert.equal(isAllowedOrigin('http://127.0.0.1:5182', allowedOrigins, 'production'), false)
})

test('native app origins are accepted only when explicitly allowed', () => {
  const nativeOrigins = ['capacitor://localhost', 'https://localhost', 'http://localhost']
  for (const origin of nativeOrigins) {
    assert.equal(isAllowedOrigin(origin, nativeOrigins, 'production'), true)
  }
  assert.equal(isAllowedOrigin('capacitor://untrusted-app', nativeOrigins, 'production'), false)
  assert.equal(isAllowedOrigin('http://localhost:5173', nativeOrigins, 'production'), false)
})

test('native session requests require a refresh token and reject extra fields', () => {
  assert.equal(nativeRefreshTokenSchema.safeParse({ refreshToken: 'a'.repeat(32) }).success, true)
  assert.equal(nativeRefreshTokenSchema.safeParse({ refreshToken: 'short' }).success, false)
  assert.equal(nativeRefreshTokenSchema.safeParse({ refreshToken: 'a'.repeat(32), userId: 'extra' }).success, false)
})
