import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const demoRouteName = 'DEMO ROUTE - FICTIONAL'
const requestRefs = {
  pickupActive: 'DEMO-PU-1001',
  pickupComplete: 'DEMO-PU-1002',
  tree: 'DEMO-TR-1001',
  waterway: 'DEMO-WW-1001',
  environmental: 'DEMO-ER-1001',
  recyclables: 'DEMO-RC-1001',
}

function assertLocalDemoDatabase() {
  if (process.env.DEMO_SEED_CONFIRM !== 'LOCAL_ONLY') {
    throw new Error('Set DEMO_SEED_CONFIRM=LOCAL_ONLY to confirm this local-only demo seed.')
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo data cannot be seeded when NODE_ENV is production.')
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured.')
  }

  let databaseUrl
  try {
    databaseUrl = new URL(process.env.DATABASE_URL)
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.')
  }

  const hostname = databaseUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new Error('Demo data can only be seeded into a loopback/local database.')
  }
  if (/prod|live/i.test(databaseUrl.pathname)) {
    throw new Error('Demo data cannot be seeded into a database name containing "prod" or "live".')
  }
}

async function upsertByReference(tx, model, data) {
  const existing = await tx[model].findUnique({
    where: { referenceNo: data.referenceNo },
    select: { id: true },
  })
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

async function upsertTrip(tx, { tripNo, truckId, route, createdById, startedAt, completedAt, stopOffsets, active }) {
  const existing = await tx.tripTicket.findUnique({ where: { tripNo }, select: { id: true } })
  const data = {
    tripNo,
    truckId,
    routeId: route.id,
    createdById,
    status: active ? 'ACTIVE' : 'COMPLETED',
    startedAt,
    completedAt,
  }
  const trip = existing
    ? await tx.tripTicket.update({ where: { id: existing.id }, data })
    : await tx.tripTicket.create({ data })

  await tx.tripCheckpoint.deleteMany({ where: { tripTicketId: trip.id } })
  const checkpoints = stopOffsets.map((minutesAfterStart, index) => {
    const arrivedAt = new Date(startedAt.getTime() + minutesAfterStart * 60_000)
    const completed = !active || index < stopOffsets.length - 1
    return {
      tripTicketId: trip.id,
      routeCheckpointId: route.checkpoints[index].id,
      streetName: route.checkpoints[index].streetName,
      arrivedAt,
      completed,
      completedAt: completed ? new Date(arrivedAt.getTime() + 3 * 60_000) : null,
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

async function seedDemo() {
  assertLocalDemoDatabase()

  const now = new Date()
  const admin = await prisma.user.findFirst({
    where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, status: 'ACTIVE' },
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true },
  })
  if (!admin) {
    throw new Error('Create an active local ADMIN or SUPER_ADMIN account before seeding demo operations.')
  }

  const result = await prisma.$transaction(async (tx) => {
    const routeCheckpoints = [
      { sequence: 1, streetName: 'DEMO STOP 1', latitude: 14.7164, longitude: 121.1510 },
      { sequence: 2, streetName: 'DEMO STOP 2', latitude: 14.7180, longitude: 121.1530 },
      { sequence: 3, streetName: 'DEMO STOP 3', latitude: 14.7200, longitude: 121.1550 },
      { sequence: 4, streetName: 'DEMO STOP 4', latitude: 14.7220, longitude: 121.1570 },
    ]
    let route = await tx.route.findFirst({ where: { name: demoRouteName } })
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
    const truckData = {
      truckId: 'DEMO-TRUCK-01',
      plateNumber: 'DEMO-PLATE-01',
      vehicleType: 'Demo collection truck',
      capacityKg: 2500,
      driverName: 'DEMO DRIVER - FICTIONAL',
      crew: 'DEMO CREW - FICTIONAL',
      status: 'ACTIVE',
      currentStreet: 'DEMO STOP 2',
      adminId: admin.role === 'ADMIN' ? admin.id : null,
    }
    truck = truck
      ? await tx.truck.update({ where: { id: truck.id }, data: truckData })
      : await tx.truck.create({ data: { ...truckData, qrCodeValue: randomUUID() } })
    let secondTruck = await tx.truck.findUnique({ where: { truckId: 'DEMO-TRUCK-02' } })
    const secondTruckData = {
      truckId: 'DEMO-TRUCK-02',
      plateNumber: 'DEMO-PLATE-02',
      vehicleType: 'Demo collection truck',
      capacityKg: 1800,
      driverName: 'DEMO DRIVER 02 - FICTIONAL',
      crew: 'DEMO CREW 02 - FICTIONAL',
      status: 'ACTIVE',
      currentStreet: 'DEMO STOP 1',
      adminId: admin.role === 'ADMIN' ? admin.id : null,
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
      requesterId: null,
      fullName: 'DEMO RESIDENT - FICTIONAL',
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
      requesterId: null,
      fullName: 'DEMO RESIDENT - FICTIONAL',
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
    const tree = await upsertByReference(tx, 'treeRequest', {
      referenceNo: requestRefs.tree,
      requesterId: null,
      fullName: 'DEMO RESIDENT - FICTIONAL',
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
      requesterId: null,
      fullName: 'DEMO RESIDENT - FICTIONAL',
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
      assignedInvestigatorId: admin.role === 'ADMIN' ? admin.id : null,
      createdAt: createdAt(95),
    })
    const recyclableDate = new Date(now)
    recyclableDate.setDate(recyclableDate.getDate() + 1)
    const recyclables = await upsertByReference(tx, 'recyclablesRequest', {
      referenceNo: requestRefs.recyclables,
      requesterId: null,
      fullName: 'DEMO RESIDENT - FICTIONAL',
      contactNumber: '0000000000',
      materialType: 'DEMO SORTED PLASTIC AND CARDBOARD',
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

    await tx.requestStatusHistory.deleteMany({
      where: { referenceNo: { in: Object.values(requestRefs) } },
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
        ...statusHistory(requestRefs.recyclables, 'recyclables', [
          { status: 'SUBMITTED', at: createdAt(85) },
          { status: 'UNDER_REVIEW', at: createdAt(60) },
          { status: 'SCHEDULED', at: createdAt(25) },
        ], admin.id),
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
        requestId: { in: [pickupActive.id, pickupComplete.id, tree.id, waterway.id, environmental.id, recyclables.id] },
      },
    })
    await tx.requestPersonnelAssignment.createMany({ data: assignmentRows })

    const oldTrip1Start = new Date(now.getTime() - 48 * 60 * 60_000)
    const oldTrip2Start = new Date(now.getTime() - 24 * 60 * 60_000)
    const activeTripStart = new Date(now.getTime() - 26 * 60_000)
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-01',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip1Start,
      completedAt: new Date(oldTrip1Start.getTime() + 45 * 60_000),
      stopOffsets: [7, 15, 24, 34],
      active: false,
    })
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-HIST-02',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: oldTrip2Start,
      completedAt: new Date(oldTrip2Start.getTime() + 48 * 60_000),
      stopOffsets: [8, 17, 26, 36],
      active: false,
    })
    const activeTrip = await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-ACTIVE-01',
      truckId: truck.id,
      route,
      createdById: admin.id,
      startedAt: activeTripStart,
      completedAt: null,
      stopOffsets: [7, 15],
      active: true,
    })
    await upsertTrip(tx, {
      tripNo: 'DEMO-TRIP-ACTIVE-02',
      truckId: secondTruck.id,
      route,
      createdById: admin.id,
      startedAt: new Date(now.getTime() - 15 * 60_000),
      completedAt: null,
      stopOffsets: [8],
      active: true,
    })

    const eventTitle = 'DEMO ONLY - Community Clean-up Walkthrough'
    const existingEvent = await tx.announcement.findFirst({
      where: { title: eventTitle, createdById: admin.id },
      select: { id: true },
    })
    const eventData = {
      title: eventTitle,
      body: 'Fictional demonstration event. This is sample content, not an actual community notice.',
      category: 'COMMUNITY_EVENT',
      publishedAt: createdAt(60),
      startsAt: new Date(now.getTime() + 24 * 60 * 60_000),
      location: 'DEMO ONLY - fictional location',
      createdById: admin.id,
    }
    if (existingEvent) {
      await tx.announcement.update({ where: { id: existingEvent.id }, data: eventData })
    } else {
      await tx.announcement.create({ data: eventData })
    }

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

    return {
      trucks: [truck.truckId, secondTruck.truckId],
      route: route.name,
      activeTrips: [activeTrip.tripNo, 'DEMO-TRIP-ACTIVE-02'],
      requests: Object.values(requestRefs),
      personnel: personnel.map(({ fullName }) => fullName),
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
