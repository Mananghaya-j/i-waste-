import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import {
  assertDemoDatabaseIdentity,
  validateDemoSeedConfig,
} from '../src/utils/demoSeedSafety.js'

const prisma = new PrismaClient()
const demoRouteName = 'DEMO ROUTE - FICTIONAL'
const demoTruckIds = new Set(['DEMO-TRUCK-01', 'DEMO-TRUCK-02'])
const demoAccounts = [
  { email: 'demo.resident@example.test', fullName: 'DEMO RESIDENT - FICTIONAL', role: 'RESIDENT' },
  { email: 'demo.admin@example.test', fullName: 'DEMO ADMIN - FICTIONAL', role: 'ADMIN' },
  { email: 'demo.superadmin@example.test', fullName: 'DEMO SUPERADMIN - FICTIONAL', role: 'SUPER_ADMIN' },
]
const requestRefs = {
  pickupActive: 'DEMO-PU-1001',
  pickupComplete: 'DEMO-PU-1002',
  pickupPending: 'DEMO-PU-1003',
  pickupRejected: 'DEMO-PU-1004',
  tree: 'DEMO-TR-1001',
  waterway: 'DEMO-WW-1001',
  environmental: 'DEMO-ER-1001',
  environmentalResolved: 'DEMO-ER-1002',
  recyclables: 'DEMO-RC-1001',
  recyclablesComplete: 'DEMO-RC-1002',
}
const monthlyRequestRefs = [1, 2, 3].map((month) => ({
  pickup: `DEMO-PU-M0${month}`,
  recyclables: `DEMO-RC-M0${month}`,
}))
const allRequestRefs = [
  ...Object.values(requestRefs),
  ...monthlyRequestRefs.flatMap(({ pickup, recyclables }) => [pickup, recyclables]),
]
const requestMarkerFields = {
  pickupRequest: 'description',
  treeRequest: 'hazardDescription',
  waterwayRequest: 'description',
  environmentalReport: 'description',
  recyclablesRequest: 'adminNotes',
}

function assertLocalDemoDatabase() {
  validateDemoSeedConfig({
    databaseUrl: process.env.DATABASE_URL,
    nodeEnv: process.env.NODE_ENV,
    confirmation: process.env.DEMO_SEED_CONFIRM,
    accountPassword: process.env.DEMO_ACCOUNT_PASSWORD,
  })
}

async function assertConnectedDemoDatabase() {
  await prisma.$connect()
  const [identity] = await prisma.$queryRaw`
    SELECT current_database() AS database_name, inet_server_addr()::text AS server_address
  `
  assertDemoDatabaseIdentity(identity)
}

async function upsertByReference(tx, model, data) {
  const markerField = requestMarkerFields[model]
  if (!markerField || !data.referenceNo.startsWith('DEMO-')) {
    throw new Error('Demo requests must use their reserved demo references.')
  }
  const existing = await tx[model].findUnique({
    where: { referenceNo: data.referenceNo },
    select: { id: true, [markerField]: true },
  })
  if (existing && !existing[markerField]?.startsWith('DEMO ONLY')) {
    throw new Error('A non-demo request already uses a reserved demo reference.')
  }
  return existing
    ? tx[model].update({ where: { id: existing.id }, data })
    : tx[model].create({ data })
}

async function upsertPersonnel(tx, fullName, position) {
  const existing = await tx.personnel.findFirst({ where: { fullName, position } })
  const data = { fullName, position, isActive: true }
  return existing
    ? tx.personnel.update({ where: { id: existing.id }, data })
    : tx.personnel.create({ data })
}

async function upsertDemoUser(tx, account, passwordHash, createdAt) {
  const existing = await tx.user.findUnique({
    where: { email: account.email },
    select: { id: true, fullName: true, role: true },
  })
  if (existing) {
    if (existing.fullName !== account.fullName || existing.role !== account.role) {
      throw new Error('A non-demo account already uses a reserved demo email.')
    }
    return existing
  }
  return tx.user.create({
    data: {
      ...account,
      contactNumber: '0000000000',
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: createdAt,
      permissions: [],
    },
    select: { id: true, fullName: true, role: true },
  })
}

async function upsertDemoAnnouncement(tx, data) {
  const existing = await tx.announcement.findFirst({
    where: { title: data.title, createdById: data.createdById },
    select: { id: true },
  })
  return existing
    ? tx.announcement.update({ where: { id: existing.id }, data })
    : tx.announcement.create({ data })
}

async function upsertDemoFeedback(tx, data) {
  const existing = await tx.communityFeedback.findFirst({
    where: { userId: data.userId, message: data.message },
    select: { id: true },
  })
  return existing
    ? tx.communityFeedback.update({ where: { id: existing.id }, data })
    : tx.communityFeedback.create({ data })
}

async function upsertDemoJunkshopReport(tx, data, materials) {
  const existing = await tx.junkshopMonthlyReport.findUnique({
    where: { referenceNo: data.referenceNo },
    select: { id: true, notes: true },
  })
  if (existing) {
    if (!existing.notes?.startsWith('DEMO ONLY')) {
      throw new Error('A non-demo report already uses a reserved demo reference.')
    }
    return tx.junkshopMonthlyReport.update({
      where: { id: existing.id },
      data: { ...data, materials: { deleteMany: {}, create: materials } },
    })
  }
  return tx.junkshopMonthlyReport.create({
    data: { ...data, materials: { create: materials } },
  })
}

async function completeLegacyDemoTrips(tx, now) {
  const legacyTrips = await tx.tripTicket.findMany({
    where: { tripNo: { in: ['DEMO-TRIP-ACTIVE-01', 'DEMO-TRIP-ACTIVE-02'] } },
    select: {
      id: true,
      tripNo: true,
      route: { select: { name: true } },
      truck: { select: { truckId: true } },
    },
    orderBy: { tripNo: 'asc' },
  })
  for (const [index, trip] of legacyTrips.entries()) {
    if (trip.route?.name !== demoRouteName || !demoTruckIds.has(trip.truck.truckId)) {
      throw new Error('A non-demo trip uses a reserved demo trip number.')
    }
    const historicalTripNo = `DEMO-TRIP-HIST-0${index + 3}`
    const existingHistoricalTrip = await tx.tripTicket.findUnique({
      where: { tripNo: historicalTripNo },
      select: { id: true },
    })
    await tx.tripTicket.update({
      where: { id: trip.id },
      data: {
        ...(!existingHistoricalTrip ? { tripNo: historicalTripNo } : {}),
        status: 'COMPLETED',
        completedAt: now,
        latitude: null,
        longitude: null,
        locationUpdatedAt: null,
        estimatedArrivalAt: null,
      },
    })
    await tx.tripCheckpoint.updateMany({
      where: { tripTicketId: trip.id },
      data: { completed: true, completedAt: now },
    })
  }
}

async function upsertTrip(tx, { tripNo, truckId, route, createdById, startedAt, completedAt, stopOffsets }) {
  const existing = await tx.tripTicket.findUnique({
    where: { tripNo },
    select: {
      id: true,
      route: { select: { name: true } },
      truck: { select: { truckId: true } },
    },
  })
  if (existing && (existing.route?.name !== demoRouteName || !demoTruckIds.has(existing.truck.truckId))) {
    throw new Error('A non-demo trip uses a reserved demo trip number.')
  }
  const data = {
    tripNo,
    truckId,
    routeId: route.id,
    createdById,
    status: 'COMPLETED',
    startedAt,
    completedAt,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    estimatedArrivalAt: null,
  }
  const trip = existing
    ? await tx.tripTicket.update({ where: { id: existing.id }, data })
    : await tx.tripTicket.create({ data })

  await tx.tripCheckpoint.deleteMany({ where: { tripTicketId: trip.id } })
  const checkpoints = stopOffsets.map((minutesAfterStart, index) => {
    const arrivedAt = new Date(startedAt.getTime() + minutesAfterStart * 60_000)
    return {
      tripTicketId: trip.id,
      routeCheckpointId: route.checkpoints[index].id,
      streetName: route.checkpoints[index].streetName,
      arrivedAt,
      completed: true,
      completedAt: new Date(arrivedAt.getTime() + 3 * 60_000),
    }
  })
  await tx.tripCheckpoint.createMany({ data: checkpoints })
  return trip
}

function statusHistory(referenceNo, requestKind, steps, actorId) {
  return steps.map((step, index) => ({
    requestKind,
    referenceNo,
    fromStatus: index ? steps[index - 1].status : null,
    toStatus: step.status,
    actorId: index ? actorId : null,
    createdAt: step.at,
  }))
}

function dateMonthsAgo(date, months) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 15, 9))
}

async function seedDemo() {
  assertLocalDemoDatabase()
  await assertConnectedDemoDatabase()

  const now = new Date()
  const passwordHash = await bcrypt.hash(process.env.DEMO_ACCOUNT_PASSWORD, 12)

  const result = await prisma.$transaction(async (tx) => {
    const [resident, admin, superadmin] = await Promise.all(
      demoAccounts.map((account) => upsertDemoUser(tx, account, passwordHash, now)),
    )
    await completeLegacyDemoTrips(tx, now)
    const routeCheckpoints = [
      { sequence: 1, streetName: 'DEMO STOP 1', latitude: 14.7164, longitude: 121.1510 },
      { sequence: 2, streetName: 'DEMO STOP 2', latitude: 14.7180, longitude: 121.1530 },
      { sequence: 3, streetName: 'DEMO STOP 3', latitude: 14.7200, longitude: 121.1550 },
      { sequence: 4, streetName: 'DEMO STOP 4', latitude: 14.7220, longitude: 121.1570 },
    ]
    let route = await tx.route.findFirst({ where: { name: demoRouteName } })
    if (route && !route.description?.startsWith('Fictional demo route.')) {
      throw new Error('A non-demo route already uses the reserved demo route name.')
    }
    const routeData = {
      name: demoRouteName,
      description: 'Fictional demo route. Map coordinates are approximate sample markers only.',
      isActive: true,
    }
    if (route) {
      await tx.route.update({
        where: { id: route.id },
        data: {
          ...routeData,
          checkpoints: { deleteMany: {}, create: routeCheckpoints },
        },
      })
      route = await tx.route.findUnique({
        where: { id: route.id },
        include: { checkpoints: { orderBy: { sequence: 'asc' } } },
      })
    } else {
      route = await tx.route.create({
        data: { ...routeData, checkpoints: { create: routeCheckpoints } },
        include: { checkpoints: { orderBy: { sequence: 'asc' } } },
      })
    }

    let truck = await tx.truck.findUnique({ where: { truckId: 'DEMO-TRUCK-01' } })
    if (truck && truck.plateNumber !== 'DEMO-PLATE-01') {
      throw new Error('A non-demo truck already uses the reserved demo truck ID.')
    }
    const truckData = {
      truckId: 'DEMO-TRUCK-01',
      plateNumber: 'DEMO-PLATE-01',
      vehicleType: 'Demo collection truck',
      capacityKg: 2500,
      driverName: 'DEMO DRIVER - FICTIONAL',
      crew: 'DEMO CREW - FICTIONAL',
      status: 'IDLE',
      currentStreet: null,
      adminId: admin.id,
    }
    truck = truck
      ? await tx.truck.update({ where: { id: truck.id }, data: truckData })
      : await tx.truck.create({ data: { ...truckData, qrCodeValue: randomUUID() } })
    let secondTruck = await tx.truck.findUnique({ where: { truckId: 'DEMO-TRUCK-02' } })
    if (secondTruck && secondTruck.plateNumber !== 'DEMO-PLATE-02') {
      throw new Error('A non-demo truck already uses the reserved demo truck ID.')
    }
    const secondTruckData = {
      truckId: 'DEMO-TRUCK-02',
      plateNumber: 'DEMO-PLATE-02',
      vehicleType: 'Demo collection truck',
      capacityKg: 1800,
      driverName: 'DEMO DRIVER 02 - FICTIONAL',
      crew: 'DEMO CREW 02 - FICTIONAL',
      status: 'IDLE',
      currentStreet: null,
      adminId: admin.id,
    }
    secondTruck = secondTruck
      ? await tx.truck.update({ where: { id: secondTruck.id }, data: secondTruckData })
      : await tx.truck.create({ data: { ...secondTruckData, qrCodeValue: randomUUID() } })

    const personnel = await Promise.all([
      upsertPersonnel(tx, 'DEMO PERSONNEL 01 - FICTIONAL', 'Collection crew'),
      upsertPersonnel(tx, 'DEMO PERSONNEL 02 - FICTIONAL', 'Route assistant'),
    ])

    const createdAt = (minutesAgo) => new Date(now.getTime() - minutesAgo * 60_000)
    const demoAddress = 'DEMO ONLY - fictional location; do not dispatch'
    const pickupActive = await upsertByReference(tx, 'pickupRequest', {
      referenceNo: requestRefs.pickupActive,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      email: null,
      address: demoAddress,
      category: 'NORMAL',
      specialWasteType: null,
      otherWaste: null,
      oilQuantityLiters: null,
      description: 'DEMO ONLY - household pickup walkthrough record.',
      status: 'IN_PROGRESS',
      adminNotes: 'DEMO ONLY - fictional request.',
      assignedTruckId: truck.id,
      createdAt: createdAt(70),
    })
    const pickupComplete = await upsertByReference(tx, 'pickupRequest', {
      referenceNo: requestRefs.pickupComplete,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      email: null,
      address: demoAddress,
      category: 'NORMAL',
      specialWasteType: null,
      otherWaste: null,
      oilQuantityLiters: null,
      measuredWasteKg: 35.5,
      measuredRecyclablesKg: 8.5,
      measuredCompostKg: 4,
      completedAt: now,
      description: 'DEMO ONLY - completed collection for the reporting walkthrough.',
      status: 'COMPLETED',
      adminNotes: 'DEMO ONLY - fictional request.',
      assignedTruckId: truck.id,
      createdAt: createdAt(180),
    })
    const pickupPending = await upsertByReference(tx, 'pickupRequest', {
      referenceNo: requestRefs.pickupPending,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      email: null,
      address: demoAddress,
      category: 'NORMAL',
      specialWasteType: null,
      otherWaste: null,
      oilQuantityLiters: null,
      description: 'DEMO ONLY - fictional request awaiting review.',
      status: 'SUBMITTED',
      adminNotes: null,
      assignedTruckId: null,
      createdAt: createdAt(25),
    })
    const pickupRejected = await upsertByReference(tx, 'pickupRequest', {
      referenceNo: requestRefs.pickupRejected,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      email: null,
      address: demoAddress,
      category: 'SPECIAL',
      specialWasteType: 'DEMO OVERSIZE ITEM',
      otherWaste: null,
      oilQuantityLiters: null,
      description: 'DEMO ONLY - fictional request rejected after review.',
      status: 'REJECTED',
      adminNotes: 'DEMO ONLY - sample rejection reason.',
      assignedTruckId: null,
      createdAt: createdAt(210),
    })
    const tree = await upsertByReference(tx, 'treeRequest', {
      referenceNo: requestRefs.tree,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      location: demoAddress,
      landClassification: 'PUBLIC',
      requestType: 'PRUNING',
      treeType: 'DEMO TREE',
      hazardDescription: 'DEMO ONLY - fictional tree request; no work should be dispatched.',
      denrDocumentReference: null,
      instructionsAccepted: true,
      status: 'UNDER_REVIEW',
      adminNotes: 'DEMO ONLY - fictional request.',
      createdAt: createdAt(130),
    })
    const waterway = await upsertByReference(tx, 'waterwayRequest', {
      referenceNo: requestRefs.waterway,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      location: demoAddress,
      issueType: 'DEMO CLOGGED DRAIN',
      description: 'DEMO ONLY - fictional waterway request.',
      status: 'SCHEDULED',
      adminNotes: 'DEMO ONLY - fictional request.',
      createdAt: createdAt(110),
    })
    const environmental = await upsertByReference(tx, 'environmentalReport', {
      referenceNo: requestRefs.environmental,
      requesterId: null,
      anonymous: true,
      fullName: null,
      contactNumber: null,
      email: null,
      type: 'MISSED_COLLECTION',
      location: demoAddress,
      description: 'DEMO ONLY - fictional missed-collection report.',
      status: 'UNDER_REVIEW',
      investigationNotes: 'DEMO ONLY - fictional report.',
      assignedInvestigatorId: admin.id,
      createdAt: createdAt(95),
    })
    const environmentalResolved = await upsertByReference(tx, 'environmentalReport', {
      referenceNo: requestRefs.environmentalResolved,
      requesterId: null,
      anonymous: true,
      fullName: null,
      contactNumber: null,
      email: null,
      type: 'ILLEGAL_DUMPING',
      location: demoAddress,
      description: 'DEMO ONLY - fictional report marked resolved for the walkthrough.',
      status: 'COMPLETED',
      investigationNotes: 'DEMO ONLY - fictional resolution.',
      assignedInvestigatorId: admin.id,
      createdAt: createdAt(250),
    })
    const recyclableDate = new Date(now)
    recyclableDate.setDate(recyclableDate.getDate() + 1)
    const recyclables = await upsertByReference(tx, 'recyclablesRequest', {
      referenceNo: requestRefs.recyclables,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      materialType: 'Plastic',
      materials: [
        { materialType: 'Plastic', volumeLiters: 30 },
        { materialType: 'Cardboard', volumeLiters: 15 },
      ],
      estimatedWeightKg: 12.5,
      actualCollectedKg: null,
      salePricePhp: 1250,
      pickupAddress: demoAddress,
      fulfillment: 'Pickup',
      preferredDate: recyclableDate,
      status: 'SCHEDULED',
      adminNotes: 'DEMO ONLY - fictional recyclable request.',
      assignedTruckId: truck.id,
      completedAt: null,
      createdAt: createdAt(85),
    })
    const recyclablesComplete = await upsertByReference(tx, 'recyclablesRequest', {
      referenceNo: requestRefs.recyclablesComplete,
      requesterId: resident.id,
      fullName: resident.fullName,
      contactNumber: '0000000000',
      materialType: 'Plastic',
      materials: [{ materialType: 'Plastic', volumeLiters: 24 }],
      estimatedWeightKg: 10,
      actualCollectedKg: 9.5,
      salePricePhp: 760,
      pickupAddress: demoAddress,
      fulfillment: 'Pickup',
      preferredDate: now,
      status: 'COMPLETED',
      adminNotes: 'DEMO ONLY - fictional recyclable collection.',
      assignedTruckId: truck.id,
      completedAt: now,
      createdAt: createdAt(300),
    })

    const monthlyRequestRecords = []
    const monthlyWeights = [
      { waste: 38, recycled: 7, compost: 4, recyclable: 8.5 },
      { waste: 44, recycled: 9, compost: 5, recyclable: 10 },
      { waste: 41, recycled: 8, compost: 4.5, recyclable: 9.25 },
    ]
    for (const [index, refs] of monthlyRequestRefs.entries()) {
      const completedAt = dateMonthsAgo(now, index + 1)
      const submittedAt = new Date(completedAt.getTime() - 3 * 60 * 60_000)
      const weights = monthlyWeights[index]
      const monthlyPickup = await upsertByReference(tx, 'pickupRequest', {
        referenceNo: refs.pickup,
        requesterId: resident.id,
        fullName: resident.fullName,
        contactNumber: '0000000000',
        email: null,
        address: demoAddress,
        category: 'NORMAL',
        specialWasteType: null,
        otherWaste: null,
        oilQuantityLiters: null,
        measuredWasteKg: weights.waste,
        measuredRecyclablesKg: weights.recycled,
        measuredCompostKg: weights.compost,
        completedAt,
        description: 'DEMO ONLY - historical fictional collection for reporting.',
        status: 'COMPLETED',
        adminNotes: 'DEMO ONLY - fictional monthly record.',
        assignedTruckId: truck.id,
        createdAt: submittedAt,
      })
      const monthlyRecyclables = await upsertByReference(tx, 'recyclablesRequest', {
        referenceNo: refs.recyclables,
        requesterId: resident.id,
        fullName: resident.fullName,
        contactNumber: '0000000000',
        materialType: 'Plastic',
        materials: [
          { materialType: 'Plastic', volumeLiters: 24 },
          { materialType: 'Paper', volumeLiters: 12 },
        ],
        estimatedWeightKg: weights.recyclable,
        actualCollectedKg: weights.recyclable,
        salePricePhp: weights.recyclable * 80,
        pickupAddress: demoAddress,
        fulfillment: 'Pickup',
        preferredDate: completedAt,
        status: 'COMPLETED',
        adminNotes: 'DEMO ONLY - historical fictional recyclable collection.',
        assignedTruckId: truck.id,
        completedAt,
        createdAt: submittedAt,
      })
      monthlyRequestRecords.push({ refs, monthlyPickup, monthlyRecyclables, submittedAt, completedAt })
    }

    await tx.requestStatusHistory.deleteMany({
      where: { referenceNo: { in: allRequestRefs } },
    })
    await tx.requestStatusHistory.createMany({
      data: [
        ...statusHistory(requestRefs.pickupActive, 'pickup', [
          { status: 'SUBMITTED', at: createdAt(70) },
          { status: 'UNDER_REVIEW', at: createdAt(55) },
          { status: 'SCHEDULED', at: createdAt(35) },
          { status: 'IN_PROGRESS', at: createdAt(15) },
        ], admin.id),
        ...statusHistory(requestRefs.pickupComplete, 'pickup', [
          { status: 'SUBMITTED', at: createdAt(180) },
          { status: 'UNDER_REVIEW', at: createdAt(150) },
          { status: 'SCHEDULED', at: createdAt(120) },
          { status: 'IN_PROGRESS', at: createdAt(60) },
          { status: 'COMPLETED', at: now },
        ], admin.id),
        ...statusHistory(requestRefs.pickupPending, 'pickup', [
          { status: 'SUBMITTED', at: createdAt(25) },
        ], admin.id),
        ...statusHistory(requestRefs.pickupRejected, 'pickup', [
          { status: 'SUBMITTED', at: createdAt(210) },
          { status: 'UNDER_REVIEW', at: createdAt(180) },
          { status: 'REJECTED', at: createdAt(150) },
        ], admin.id),
        ...statusHistory(requestRefs.tree, 'tree', [
          { status: 'SUBMITTED', at: createdAt(130) },
          { status: 'UNDER_REVIEW', at: createdAt(95) },
        ], admin.id),
        ...statusHistory(requestRefs.waterway, 'waterway', [
          { status: 'SUBMITTED', at: createdAt(110) },
          { status: 'UNDER_REVIEW', at: createdAt(80) },
          { status: 'SCHEDULED', at: createdAt(40) },
        ], admin.id),
        ...statusHistory(requestRefs.environmental, 'environmental', [
          { status: 'SUBMITTED', at: createdAt(95) },
          { status: 'UNDER_REVIEW', at: createdAt(50) },
        ], admin.id),
        ...statusHistory(requestRefs.environmentalResolved, 'environmental', [
          { status: 'SUBMITTED', at: createdAt(250) },
          { status: 'UNDER_REVIEW', at: createdAt(220) },
          { status: 'COMPLETED', at: createdAt(190) },
        ], admin.id),
        ...statusHistory(requestRefs.recyclables, 'recyclables', [
          { status: 'SUBMITTED', at: createdAt(85) },
          { status: 'UNDER_REVIEW', at: createdAt(60) },
          { status: 'SCHEDULED', at: createdAt(25) },
        ], admin.id),
        ...statusHistory(requestRefs.recyclablesComplete, 'recyclables', [
          { status: 'SUBMITTED', at: createdAt(300) },
          { status: 'UNDER_REVIEW', at: createdAt(260) },
          { status: 'COMPLETED', at: now },
        ], admin.id),
        ...monthlyRequestRecords.flatMap(({ refs, submittedAt, completedAt }) => {
          const underReviewAt = new Date(submittedAt.getTime() + 60 * 60_000)
          const scheduledAt = new Date(completedAt.getTime() - 30 * 60_000)
          const steps = [
            { status: 'SUBMITTED', at: submittedAt },
            { status: 'UNDER_REVIEW', at: underReviewAt },
            { status: 'SCHEDULED', at: scheduledAt },
            { status: 'COMPLETED', at: completedAt },
          ]
          return [
            ...statusHistory(refs.pickup, 'pickup', steps, admin.id),
            ...statusHistory(refs.recyclables, 'recyclables', steps, admin.id),
          ]
        }),
      ],
    })

    const assignmentRows = [
      ['pickup', pickupActive.id, personnel[0].id],
      ['pickup', pickupActive.id, personnel[1].id],
      ['tree', tree.id, personnel[1].id],
      ['waterway', waterway.id, personnel[0].id],
      ['recyclables', recyclables.id, personnel[0].id],
    ].map(([requestKind, requestId, personnelId]) => ({
      requestKind,
      requestId,
      personnelId,
      assignedById: admin.id,
    }))
    await tx.requestPersonnelAssignment.deleteMany({
      where: {
        requestId: {
          in: [
            pickupActive,
            pickupComplete,
            pickupPending,
            pickupRejected,
            tree,
            waterway,
            environmental,
            environmentalResolved,
            recyclables,
            recyclablesComplete,
            ...monthlyRequestRecords.flatMap(({ monthlyPickup, monthlyRecyclables }) => [
              monthlyPickup,
              monthlyRecyclables,
            ]),
          ].map(({ id }) => id),
        },
      },
    })
    await tx.requestPersonnelAssignment.createMany({ data: assignmentRows })

    const oldTrip1Start = new Date(now.getTime() - 48 * 60 * 60_000)
    const oldTrip2Start = new Date(now.getTime() - 24 * 60 * 60_000)
    const oldTrip3Start = new Date(now.getTime() - 7 * 24 * 60 * 60_000)
    const oldTrip4Start = new Date(now.getTime() - 4 * 24 * 60 * 60_000)
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-01',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip1Start,
      completedAt: new Date(oldTrip1Start.getTime() + 45 * 60_000),
      stopOffsets: [7, 15, 24, 34],
    })
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-02',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip2Start,
      completedAt: new Date(oldTrip2Start.getTime() + 48 * 60_000),
      stopOffsets: [8, 17, 26, 36],
    })
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-03',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip3Start,
      completedAt: new Date(oldTrip3Start.getTime() + 44 * 60_000),
      stopOffsets: [7, 15, 25],
    })
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-04',
      truckId: secondTruck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip4Start,
      completedAt: new Date(oldTrip4Start.getTime() + 46 * 60_000),
      stopOffsets: [8, 18, 30],
    })

    const announcementRows = [
      {
        title: 'DEMO ONLY - Community Clean-up Walkthrough',
        body: 'Fictional demonstration event. This is sample content, not an actual community notice.',
        category: 'COMMUNITY_EVENT',
        publishedAt: createdAt(60),
        startsAt: new Date(now.getTime() + 24 * 60 * 60_000),
        location: 'DEMO ONLY - fictional location',
        createdById: admin.id,
      },
      {
        title: 'DEMO ONLY - Recycling Initiative',
        body: 'Fictional sample announcement showing sorted recycling collection.',
        category: 'ANNOUNCEMENT',
        publishedAt: createdAt(180),
        startsAt: null,
        location: null,
        createdById: admin.id,
      },
      {
        title: 'DEMO ONLY - Waste Segregation Reminder',
        body: 'Fictional sample reminder: separate recyclables, compostables, and residual waste.',
        category: 'ANNOUNCEMENT',
        publishedAt: createdAt(360),
        startsAt: null,
        location: null,
        createdById: admin.id,
      },
    ]
    for (const announcement of announcementRows) {
      await upsertDemoAnnouncement(tx, announcement)
    }

    const junkshopName = 'DEMO ONLY - Fictional Materials Recovery Center'
    const accreditationNumber = 'DEMO-ACC-01'
    const existingJunkshop = await tx.junkshop.findUnique({
      where: { accreditationNumber },
      select: { id: true, name: true },
    })
    if (existingJunkshop && existingJunkshop.name !== junkshopName) {
      throw new Error('A non-demo junkshop already uses the reserved demo accreditation number.')
    }
    const junkshop = existingJunkshop
      ? await tx.junkshop.update({
        where: { id: existingJunkshop.id },
        data: {
          name: junkshopName,
          address: 'DEMO ONLY - fictional service area',
          contactPerson: 'DEMO CONTACT - FICTIONAL',
          contactNumber: '0000000000',
          isActive: true,
        },
      })
      : await tx.junkshop.create({
        data: {
          name: junkshopName,
          accreditationNumber,
          address: 'DEMO ONLY - fictional service area',
          contactPerson: 'DEMO CONTACT - FICTIONAL',
          contactNumber: '0000000000',
        },
      })
    const junkshopReports = []
    for (const [index, monthOffset] of [1, 2].entries()) {
      const reportMonth = dateMonthsAgo(now, monthOffset)
      const report = await upsertDemoJunkshopReport(tx, {
        referenceNo: `DEMO-JS-0${index + 1}`,
        junkshopId: junkshop.id,
        reportMonth,
        truckId: index ? secondTruck.id : truck.id,
        householdAddress: 'DEMO ONLY - fictional collection point',
        notes: 'DEMO ONLY - fictional monthly materials report.',
        createdById: admin.id,
      }, [
        { category: 'PLASTIC', quantity: index ? 28 : 32, unit: 'KG', weightKg: index ? 28 : 32, volumeM3: 0.42 },
        { category: 'PAPER', quantity: index ? 17 : 21, unit: 'KG', weightKg: index ? 17 : 21, volumeM3: 0.36 },
        { category: index ? 'GLASS' : 'METAL', quantity: index ? 5 : 8, unit: 'KG', weightKg: index ? 5 : 8, volumeM3: 0.08 },
      ])
      junkshopReports.push(report)
    }

    const feedbackRows = await Promise.all([
      upsertDemoFeedback(tx, {
        type: 'SUGGESTION',
        message: 'DEMO ONLY - Please include a sample collection schedule in the resident announcements.',
        userId: resident.id,
        adminReply: null,
        repliedById: null,
        repliedAt: null,
        createdAt: createdAt(12),
      }),
      upsertDemoFeedback(tx, {
        type: 'PRAISE',
        message: 'DEMO ONLY - The fictional recycling information is clear and easy to follow.',
        userId: resident.id,
        adminReply: 'DEMO ONLY - Thank you for the sample feedback.',
        repliedById: admin.id,
        repliedAt: createdAt(90),
        createdAt: createdAt(1440),
      }),
    ])

    const notification = await tx.notification.findFirst({
      where: {
        userId: admin.id,
        entityType: 'PickupRequest',
        entityId: pickupActive.id,
        title: 'DEMO ONLY - New fictional request',
      },
      select: { id: true },
    })
    const notificationData = {
      userId: admin.id,
      type: 'ADMIN_ALERT',
      title: 'DEMO ONLY - New fictional request',
      message: `Demo request ${requestRefs.pickupActive} is ready for the admin walkthrough.`,
      entityType: 'PickupRequest',
      entityId: pickupActive.id,
      readAt: null,
    }
    if (notification) {
      await tx.notification.update({ where: { id: notification.id }, data: notificationData })
    } else {
      await tx.notification.create({ data: notificationData })
    }

    const newFeedback = feedbackRows[0]
    for (const recipient of [admin, superadmin]) {
      const feedbackNotificationTitle = 'DEMO ONLY - New resident feedback'
      const existingNotification = await tx.notification.findFirst({
        where: {
          userId: recipient.id,
          entityType: 'CommunityFeedback',
          entityId: newFeedback.id,
          title: feedbackNotificationTitle,
        },
        select: { id: true },
      })
      const feedbackNotification = {
        userId: recipient.id,
        type: 'ADMIN_ALERT',
        title: feedbackNotificationTitle,
        message: 'DEMO ONLY - A fictional suggestion is awaiting review.',
        entityType: 'CommunityFeedback',
        entityId: newFeedback.id,
        readAt: null,
      }
      if (existingNotification) {
        await tx.notification.update({ where: { id: existingNotification.id }, data: feedbackNotification })
      } else {
        await tx.notification.create({ data: feedbackNotification })
      }
    }

    return {
      trucks: [truck.truckId, secondTruck.truckId],
      route: route.name,
      completedTrips: ['DEMO-TRIP-HIST-01', 'DEMO-TRIP-HIST-02', 'DEMO-TRIP-HIST-03', 'DEMO-TRIP-HIST-04'],
      requests: allRequestRefs,
      personnel: personnel.map(({ fullName }) => fullName),
      demoAccounts: demoAccounts.map(({ email, role }) => ({ email, role })),
      junkshopReports: junkshopReports.map(({ referenceNo }) => referenceNo),
      feedback: feedbackRows.length,
    }
  })

  console.log('Local demo records are ready. All names, locations, requests, and trip events are fictional.')
  console.log(JSON.stringify(result, null, 2))
}

seedDemo()
  .catch((error) => {
    const message = error instanceof Error ? error.message : 'Unknown error'
    const safeMessage = process.env.DATABASE_URL
      ? message.replaceAll(process.env.DATABASE_URL, '[configured local DATABASE_URL]')
      : message
    console.error('Demo seed failed.', { message: safeMessage, code: error?.code })
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
