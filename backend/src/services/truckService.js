import { randomUUID } from 'node:crypto'
import QRCode from 'qrcode'
import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'
import { AppError, notFound } from '../utils/errors.js'
import { pagination, paginated } from '../utils/pagination.js'
import { publishNotification } from './notificationEvents.js'
import { publishTrackingUpdate } from './trackingEvents.js'
import { nearestRouteCheckpoint } from '../utils/routeLocation.js'

export async function listTrucks(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const adminView = ['ADMIN', 'SUPER_ADMIN'].includes(req.user?.role)
  const where = {
    ...(req.query.status ? { status: req.query.status } : {}),
  }
  const [data, total] = await prisma.$transaction([
    prisma.truck.findMany({
      where, skip, take, orderBy: { updatedAt: 'desc' },
      ...(adminView ? {
        include: {
          admin: { select: { id: true, fullName: true } },
          trips: { where: { status: 'ACTIVE' }, take: 1, orderBy: { startedAt: 'desc' }, include: { checkpoints: { orderBy: { arrivedAt: 'asc' } } } },
        },
      } : {
        select: {
          id: true, truckId: true, plateNumber: true, vehicleType: true,
          driverName: true, crew: true, status: true, currentStreet: true,
          adminId: true, updatedAt: true,
          admin: { select: { id: true, fullName: true } },
        },
      }),
    }),
    prisma.truck.count({ where }),
  ])
  return paginated(data, total, page, limit)
}

export async function createTruck(input, req) {
  if (input.adminId) {
    const admin = await prisma.user.findFirst({ where: { id: input.adminId, role: 'ADMIN', status: 'ACTIVE' } })
    if (!admin) throw new AppError(400, 'Assigned admin must be an active administrative account.', 'INVALID_ADMIN')
  }
  const qrCodeValue = randomUUID()
  const truck = await prisma.$transaction(async (tx) => {
    const record = await tx.truck.create({
      data: { ...input, qrCodeValue, status: 'IDLE' },
      include: { admin: { select: { id: true, fullName: true } } },
    })
    await writeAudit(tx, req, { action: 'TRUCK_REGISTERED', entityType: 'Truck', entityId: record.id, metadata: { truckId: record.truckId } })
    return record
  })
  publishTrackingUpdate()
  return { ...truck, qrCode: await QRCode.toDataURL(qrCodeValue) }
}

export async function updateTruck(id, input, req) {
  if (input.adminId) {
    const admin = await prisma.user.findFirst({ where: { id: input.adminId, role: 'ADMIN', status: 'ACTIVE' } })
    if (!admin) throw new AppError(400, 'Assigned admin must be an active administrative account.', 'INVALID_ADMIN')
  }
  const current = await prisma.truck.findUnique({ where: { id } })
  if (!current) throw notFound()
  const result = await prisma.$transaction(async (tx) => {
    const record = await tx.truck.update({ where: { id }, data: input, include: { admin: { select: { id: true, fullName: true } } } })
    if (input.status && input.status !== 'ACTIVE') {
      const activeTrips = await tx.tripTicket.findMany({
        where: { truckId: id, status: 'ACTIVE' },
        select: { id: true, tripNo: true, routeId: true },
      })
      const stoppedAt = new Date()
      for (const trip of activeTrips) {
        await tx.tripTicket.update({
          where: { id: trip.id },
          data: {
            status: 'CANCELLED',
            completedAt: stoppedAt,
            latitude: null,
            longitude: null,
            locationUpdatedAt: null,
          },
        })
        await writeAudit(tx, req, {
          action: 'TRIP_CANCELLED',
          entityType: 'TripTicket',
          entityId: trip.id,
          metadata: { tripNo: trip.tripNo, routeId: trip.routeId, reason: 'TRUCK_STATUS_CHANGED' },
        })
      }
    }
    await writeAudit(tx, req, {
      action: input.status ? 'TRUCK_STATUS_UPDATED' : 'TRUCK_UPDATED',
      entityType: 'Truck',
      entityId: id,
      metadata: input.status ? { from: current.status, to: input.status } : {},
    })
    let notification
    if (input.status && current.status !== input.status && record.adminId) {
      notification = await tx.notification.create({
        data: {
          userId: record.adminId, type: 'TRUCK_STATUS', title: 'Truck status updated',
          message: `Truck ${record.truckId} status is now ${input.status.toLowerCase().replaceAll('_', ' ')}.`,
          entityType: 'Truck', entityId: record.id,
        },
      })
    }
    return { record, notification }
  })
  if (result.notification) publishNotification(result.notification)
  publishTrackingUpdate()
  return result.record
}

export async function lookupQr(qrCodeValue, req) {
  const truck = await prisma.truck.findUnique({
    where: { qrCodeValue },
    select: { id: true, truckId: true, plateNumber: true, vehicleType: true, status: true, currentStreet: true, adminId: true },
  })
  if (!truck) throw notFound('Truck QR code was not found.')
  if (req.user.role === 'ADMIN' && truck.adminId !== req.user.id) {
    throw new AppError(403, 'This truck is not assigned to your account.', 'TRUCK_NOT_ASSIGNED')
  }
  await writeAudit(prisma, req, {
    action: 'TRUCK_QR_SCANNED',
    entityType: 'Truck',
    entityId: truck.id,
    metadata: { truckId: truck.truckId },
  })
  return { ...truck, qrCode: await QRCode.toDataURL(qrCodeValue) }
}

export async function listRoutes({ includeInactive = false } = {}) {
  return prisma.route.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: { name: 'asc' },
    include: { checkpoints: { orderBy: { sequence: 'asc' } } },
  })
}

export async function saveRoute(input, req, id) {
  const data = {
    name: input.name,
    description: input.description,
    isActive: input.isActive ?? true,
    checkpoints: { create: input.checkpoints.map((checkpoint) => ({ ...checkpoint })) },
  }
  const route = await prisma.$transaction(async (tx) => {
    const route = id
      ? await tx.route.update({
        where: { id },
        data: {
          name: input.name, description: input.description, isActive: input.isActive,
          checkpoints: {
            deleteMany: {},
            create: input.checkpoints.map((checkpoint) => ({ ...checkpoint })),
          },
        },
        include: { checkpoints: { orderBy: { sequence: 'asc' } } },
      })
      : await tx.route.create({ data, include: { checkpoints: { orderBy: { sequence: 'asc' } } } })
    await writeAudit(tx, req, {
      action: id ? 'ROUTE_UPDATED' : 'ROUTE_CREATED', entityType: 'Route', entityId: route.id,
    })
    return route
  })
  publishTrackingUpdate()
  return route
}

export async function deleteRouteInTransaction(tx, id, req) {
  const route = await tx.route.findUnique({
    where: { id },
    select: { id: true, name: true, _count: { select: { trips: true } } },
  })
  if (!route) throw notFound('Route not found.')

  const activeTrip = await tx.tripTicket.findFirst({
    where: { routeId: id, status: 'ACTIVE' },
    select: { id: true },
  })
  if (activeTrip) {
    throw new AppError(409, 'An active trip is using this route. Remove or change that trip before deleting it.', 'ROUTE_IN_USE')
  }

  await tx.route.delete({ where: { id } })
  await writeAudit(tx, req, {
    action: 'ROUTE_DELETED',
    entityType: 'Route',
    entityId: route.id,
    metadata: { routeName: route.name, detachedTripCount: route._count.trips },
  })
  return { id: route.id, name: route.name, detachedTripCount: route._count.trips }
}

export async function deleteRoute(id, req) {
  const deletedRoute = await prisma.$transaction(
    (tx) => deleteRouteInTransaction(tx, id, req),
    { isolationLevel: 'Serializable' },
  )
  publishTrackingUpdate()
  return deletedRoute
}

export async function createTrip(input, req) {
  const trip = await prisma.$transaction(async (tx) => {
    if (!input.routeId) throw new AppError(400, 'Choose an active route before dispatch.', 'TRIP_ROUTE_REQUIRED')
    if (input.estimatedArrivalAt && new Date(input.estimatedArrivalAt) <= new Date()) {
      throw new AppError(400, 'Estimated arrival must be in the future.', 'INVALID_TRIP_ETA')
    }
    const truck = await tx.truck.findUnique({ where: { id: input.truckId } })
    if (!truck) throw notFound('Truck not found.')
    if (['MAINTENANCE', 'UNLOADING_LANDFILL'].includes(truck.status)) {
      throw new AppError(409, truck.status === 'MAINTENANCE'
        ? 'Truck is under maintenance.'
        : 'Truck must finish unloading at the landfill before starting another route.', 'TRUCK_UNAVAILABLE')
    }
    const activeTrip = await tx.tripTicket.findFirst({ where: { truckId: truck.id, status: 'ACTIVE' } })
    if (activeTrip) throw new AppError(409, 'Truck already has an active trip ticket.', 'ACTIVE_TRIP_EXISTS')
    let guide = null
    if (input.guideId) {
      guide = await tx.user.findFirst({
        where: { id: input.guideId, role: 'GUIDE', status: 'ACTIVE' },
        select: { id: true },
      })
      if (!guide) throw new AppError(400, 'Choose an active Guide account.', 'INVALID_GUIDE')
      if (!input.routeId) throw new AppError(400, 'A route is required when assigning a Guide.', 'TRIP_ROUTE_REQUIRED')
      const activeGuideTrip = await tx.tripTicket.findFirst({
        where: { guideId: guide.id, status: 'ACTIVE' },
        select: { id: true },
      })
      if (activeGuideTrip) throw new AppError(409, 'This Guide is already assigned to an active route.', 'GUIDE_ALREADY_ASSIGNED')
    } else if (!input.estimatedArrivalAt) {
      throw new AppError(400, 'Add an estimated arrival time when no Guide is assigned.', 'TRIP_ETA_REQUIRED')
    }
    const route = await tx.route.findUnique({ where: { id: input.routeId }, select: { id: true, isActive: true } })
    if (!route) throw notFound('Route not found.')
    if (!route.isActive) throw new AppError(409, 'Inactive routes cannot be assigned to new trips.', 'ROUTE_INACTIVE')

    const trip = await tx.tripTicket.create({
      data: {
        tripNo: `TT-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
        truckId: truck.id, routeId: input.routeId, createdById: req.user.id,
        guideId: guide?.id || null,
        estimatedArrivalAt: input.estimatedArrivalAt ? new Date(input.estimatedArrivalAt) : null,
      },
      include: {
        truck: true,
        guide: { select: { id: true, fullName: true } },
        route: { include: { checkpoints: { orderBy: { sequence: 'asc' } } } },
      },
    })
    await tx.truck.update({ where: { id: truck.id }, data: { status: 'ACTIVE', currentStreet: null } })
    await writeAudit(tx, req, { action: 'TRIP_TICKET_CREATED', entityType: 'TripTicket', entityId: trip.id, metadata: { tripNo: trip.tripNo } })
    return trip
  }, { isolationLevel: 'Serializable' })
  publishTrackingUpdate()
  return trip
}

export async function getGuideActiveTrip(req) {
  return prisma.tripTicket.findFirst({
    where: { guideId: req.user.id, status: 'ACTIVE' },
    include: {
      truck: {
        select: {
          id: true, truckId: true, plateNumber: true, vehicleType: true,
          driverName: true, crew: true, status: true, currentStreet: true,
        },
      },
      route: {
        select: {
          id: true, name: true, description: true,
          checkpoints: { orderBy: { sequence: 'asc' } },
        },
      },
      checkpoints: { orderBy: { arrivedAt: 'asc' } },
    },
  })
}

export async function updateGuideTripPosition(tripId, input, req) {
  const updatedAt = new Date()
  const result = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findFirst({
      where: { id: tripId, guideId: req.user.id, status: 'ACTIVE' },
      include: {
        truck: { select: { currentStreet: true } },
        route: { select: { checkpoints: { orderBy: { sequence: 'asc' } } } },
      },
    })
    if (!trip) {
      throw notFound('This Guide has no active route for this trip. Tracking has stopped.')
    }

    const nearbyCheckpoint = nearestRouteCheckpoint(trip.route?.checkpoints, input)
    const updatedTrip = await tx.tripTicket.updateMany({
      where: { id: trip.id, guideId: req.user.id, routeId: trip.routeId, status: 'ACTIVE' },
      data: { latitude: input.latitude, longitude: input.longitude, locationUpdatedAt: updatedAt },
    })
    if (!updatedTrip.count) {
      throw notFound('This Guide has no active route for this trip. Tracking has stopped.')
    }
    if (nearbyCheckpoint) {
      await tx.truck.update({
        where: { id: trip.truckId },
        data: { currentStreet: nearbyCheckpoint.streetName },
      })
    }

    return {
      tripId: trip.id,
      latitude: input.latitude,
      longitude: input.longitude,
      locationUpdatedAt: updatedAt,
      currentStreet: nearbyCheckpoint?.streetName || trip.truck.currentStreet,
    }
  })
  publishTrackingUpdate()
  return result
}

export async function addCheckpoint(tripId, input, req) {
  const checkpoint = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findUnique({
      where: { id: tripId },
      include: {
        truck: { select: { qrCodeValue: true, adminId: true } },
        route: { include: { checkpoints: { orderBy: { sequence: 'asc' } } } },
        checkpoints: true,
      },
    })
    if (!trip || trip.status !== 'ACTIVE') throw notFound('Active trip ticket not found.')
    if (req.user.role === 'ADMIN' && trip.truck.adminId !== req.user.id) {
      throw new AppError(403, 'This truck is not assigned to your account.', 'TRUCK_NOT_ASSIGNED')
    }
    if (input.qrCodeValue !== trip.truck.qrCodeValue) {
      throw new AppError(403, 'Scan this truck’s QR code before recording the stop.', 'TRUCK_QR_REQUIRED')
    }
    const routeCheckpoints = trip.route?.checkpoints || []
    const currentRouteIndex = trip.checkpoints.reduce((currentIndex, checkpoint) => {
      const checkpointIndex = routeCheckpoints.findIndex(({ id }) => id === checkpoint.routeCheckpointId)
      return Math.max(currentIndex, checkpointIndex)
    }, -1)
    const routeCheckpoint = routeCheckpoints[currentRouteIndex + 1]
    if (routeCheckpoints.length && (!routeCheckpoint || routeCheckpoint.streetName !== input.streetName)) {
      throw new AppError(409, 'Record the next street in the assigned route.', 'CHECKPOINT_ORDER')
    }
    const arrivedAt = new Date()
    await tx.tripCheckpoint.updateMany({
      where: { tripTicketId: trip.id, completed: false },
      data: { completed: true, completedAt: arrivedAt },
    })
    const checkpoint = await tx.tripCheckpoint.create({
      data: {
        tripTicketId: trip.id,
        streetName: input.streetName,
        ...(routeCheckpoint ? { routeCheckpointId: routeCheckpoint.id } : {}),
        completed: input.completed,
        completedAt: input.completed ? arrivedAt : null,
        arrivedAt,
      },
    })
    await tx.truck.update({ where: { id: trip.truckId }, data: { currentStreet: input.streetName } })
    await writeAudit(tx, req, {
      action: 'TRIP_CHECKPOINT_RECORDED', entityType: 'TripTicket', entityId: trip.id,
      metadata: { streetName: input.streetName, completed: input.completed },
    })
    return checkpoint
  })
  publishTrackingUpdate()
  return checkpoint
}

export async function setTripPosition(tripId, input, req) {
  const position = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findUnique({
      where: { id: tripId },
      include: {
        truck: { select: { id: true } },
        route: { include: { checkpoints: { orderBy: { sequence: 'asc' } } } },
        checkpoints: true,
      },
    })
    if (!trip || trip.status !== 'ACTIVE') throw notFound('Active trip ticket not found.')
    if (!trip.route) throw new AppError(409, 'Assign a route before setting the truck location.', 'TRIP_ROUTE_REQUIRED')

    const targetIndex = trip.route.checkpoints.findIndex(({ id }) => id === input.routeCheckpointId)
    if (targetIndex < 0) {
      throw new AppError(400, 'Choose a stop on the trip’s assigned route.', 'INVALID_ROUTE_CHECKPOINT')
    }

    const now = new Date()
    const checkpointsByRouteId = new Map(
      trip.checkpoints
        .filter((checkpoint) => checkpoint.routeCheckpointId)
        .map((checkpoint) => [checkpoint.routeCheckpointId, checkpoint]),
    )
    const earlierCheckpointIds = trip.route.checkpoints.slice(0, targetIndex).map(({ id }) => id)
    const checkpointIdsToKeep = [...earlierCheckpointIds, input.routeCheckpointId]
    await tx.tripCheckpoint.deleteMany({
      where: {
        tripTicketId: trip.id,
        OR: [
          { routeCheckpointId: null },
          { routeCheckpointId: { notIn: checkpointIdsToKeep } },
        ],
      },
    })

    if (earlierCheckpointIds.length) {
      await tx.tripCheckpoint.updateMany({
        where: {
          tripTicketId: trip.id,
          routeCheckpointId: { in: earlierCheckpointIds },
          completed: false,
        },
        data: { completed: true, completedAt: now },
      })
    }

    const selectedCheckpoint = trip.route.checkpoints[targetIndex]
    const existing = checkpointsByRouteId.get(selectedCheckpoint.id)
    if (existing) {
      await tx.tripCheckpoint.update({
        where: { id: existing.id },
        data: { arrivedAt: now, completed: false, completedAt: null },
      })
    } else {
      await tx.tripCheckpoint.create({
        data: {
          tripTicketId: trip.id,
          routeCheckpointId: selectedCheckpoint.id,
          streetName: selectedCheckpoint.streetName,
          arrivedAt: now,
          completed: false,
        },
      })
    }

    await tx.truck.update({
      where: { id: trip.truck.id },
      data: { currentStreet: selectedCheckpoint.streetName },
    })
    await writeAudit(tx, req, {
      action: 'TRIP_POSITION_SET',
      entityType: 'TripTicket',
      entityId: trip.id,
      metadata: {
        tripNo: trip.tripNo,
        routeCheckpointId: input.routeCheckpointId,
        streetName: selectedCheckpoint.streetName,
        routeSequence: selectedCheckpoint.sequence,
        source: 'ADMIN_MANUAL',
      },
    })
    return {
      tripId: trip.id,
      routeCheckpointId: input.routeCheckpointId,
      streetName: trip.route.checkpoints[targetIndex].streetName,
      arrivedAt: now,
      manual: true,
    }
  })
  publishTrackingUpdate()
  return position
}

export async function cancelTrip(tripId, req) {
  const trip = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findUnique({
      where: { id: tripId },
      include: { truck: { select: { id: true } } },
    })
    if (!trip || trip.status !== 'ACTIVE') throw notFound('Active trip ticket not found.')

    const cancelledAt = new Date()
    const cancelledTrip = await tx.tripTicket.update({
      where: { id: trip.id },
      data: {
        status: 'CANCELLED',
        completedAt: cancelledAt,
        latitude: null,
        longitude: null,
        locationUpdatedAt: null,
      },
    })
    await tx.truck.update({
      where: { id: trip.truck.id },
      data: { status: 'IDLE', currentStreet: null },
    })
    await writeAudit(tx, req, {
      action: 'TRIP_CANCELLED',
      entityType: 'TripTicket',
      entityId: trip.id,
      metadata: { tripNo: trip.tripNo, routeId: trip.routeId, reason: 'ADMIN_REMOVED_FROM_ROUTE' },
    })
    return cancelledTrip
  }, { isolationLevel: 'Serializable' })
  publishTrackingUpdate()
  return trip
}

export async function changeTripRoute(tripId, input, req) {
  const trip = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findUnique({
      where: { id: tripId },
      include: { truck: { select: { id: true, truckId: true } } },
    })
    if (!trip || trip.status !== 'ACTIVE') throw notFound('Active trip ticket not found.')
    if (trip.routeId === input.routeId) {
      throw new AppError(409, 'Choose a different route for this truck.', 'ROUTE_UNCHANGED')
    }

    const route = await tx.route.findUnique({
      where: { id: input.routeId },
      select: { id: true, name: true, isActive: true },
    })
    if (!route) throw notFound('Route not found.')
    if (!route.isActive) throw new AppError(409, 'Inactive routes cannot be assigned to new trips.', 'ROUTE_INACTIVE')

    const changedAt = new Date()
    await tx.tripTicket.update({
      where: { id: trip.id },
      data: {
        status: 'CANCELLED',
        completedAt: changedAt,
        latitude: null,
        longitude: null,
        locationUpdatedAt: null,
      },
    })
    const replacementTrip = await tx.tripTicket.create({
      data: {
        tripNo: `TT-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
        truckId: trip.truck.id,
        routeId: route.id,
        createdById: req.user.id,
        guideId: trip.guideId,
        estimatedArrivalAt: trip.estimatedArrivalAt,
      },
      include: {
        truck: { select: { id: true, truckId: true } },
        route: { include: { checkpoints: { orderBy: { sequence: 'asc' } } } },
      },
    })
    await tx.truck.update({
      where: { id: trip.truck.id },
      data: { status: 'ACTIVE', currentStreet: null },
    })
    await writeAudit(tx, req, {
      action: 'TRIP_ROUTE_CHANGED',
      entityType: 'TripTicket',
      entityId: trip.id,
      metadata: {
        previousTripNo: trip.tripNo,
        previousRouteId: trip.routeId,
        nextTripId: replacementTrip.id,
        nextTripNo: replacementTrip.tripNo,
        nextRouteId: route.id,
      },
    })
    await writeAudit(tx, req, {
      action: 'TRIP_TICKET_CREATED',
      entityType: 'TripTicket',
      entityId: replacementTrip.id,
      metadata: { tripNo: replacementTrip.tripNo, routeId: route.id, replacedTripId: trip.id },
    })
    return replacementTrip
  }, { isolationLevel: 'Serializable' })
  publishTrackingUpdate()
  return trip
}

export async function completeTrip(tripId, req) {
  const trip = await prisma.$transaction(async (tx) => {
    const trip = await tx.tripTicket.findUnique({
      where: { id: tripId },
      include: { truck: { select: { adminId: true } } },
    })
    if (!trip || trip.status !== 'ACTIVE') throw notFound('Active trip ticket not found.')
    if (req.user.role === 'ADMIN' && trip.truck.adminId !== req.user.id) {
      throw new AppError(403, 'This truck is not assigned to your account.', 'TRUCK_NOT_ASSIGNED')
    }
    const completedAt = new Date()
    const result = await tx.tripTicket.update({
      where: { id: trip.id },
      data: {
        status: 'COMPLETED',
        completedAt,
        latitude: null,
        longitude: null,
        locationUpdatedAt: null,
      },
    })
    await tx.tripCheckpoint.updateMany({
      where: { tripTicketId: trip.id, completed: false },
      data: { completed: true, completedAt },
    })
    await tx.truck.update({ where: { id: trip.truckId }, data: { status: 'ROUTE_COMPLETED' } })
    await writeAudit(tx, req, { action: 'TRIP_COMPLETED', entityType: 'TripTicket', entityId: trip.id })
    return result
  })
  publishTrackingUpdate()
  return trip
}

export async function getTrip(id) {
  const trip = await prisma.tripTicket.findUnique({
    where: { id },
    include: {
      truck: { select: { id: true, truckId: true, plateNumber: true, status: true, currentStreet: true } },
      route: { include: { checkpoints: { orderBy: { sequence: 'asc' } } } },
      checkpoints: { orderBy: { arrivedAt: 'asc' } },
    },
  })
  if (!trip) throw notFound('Trip ticket not found.')
  const publicTrip = { ...trip }
  delete publicTrip.guideId
  return publicTrip
}

export async function listTrips(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const where = {
    ...(req.query.truckId ? { truckId: req.query.truckId } : {}),
    ...(req.query.from || req.query.to ? { startedAt: {
      ...(req.query.from ? { gte: req.query.from } : {}),
      ...(req.query.to ? { lte: req.query.to } : {}),
    } } : {}),
  }
  const [data, total] = await prisma.$transaction([
    prisma.tripTicket.findMany({
      where, skip, take, orderBy: { startedAt: 'desc' },
      include: {
        truck: {
          select: {
            id: true, truckId: true, plateNumber: true, vehicleType: true,
            driverName: true, crew: true, status: true, currentStreet: true,
            admin: { select: { id: true, fullName: true } },
          },
        },
        guide: { select: { id: true, fullName: true } },
        route: {
          select: {
            id: true, name: true, description: true,
            checkpoints: { orderBy: { sequence: 'asc' }, select: { id: true, sequence: true, streetName: true, latitude: true, longitude: true } },
          },
        },
        checkpoints: {
          orderBy: { arrivedAt: 'asc' },
          select: { id: true, routeCheckpointId: true, streetName: true, arrivedAt: true, completed: true, completedAt: true },
        },
      },
    }),
    prisma.tripTicket.count({ where }),
  ])
  return paginated(data, total, page, limit)
}

export async function listTripRouteChanges(truckId) {
  const truckTripIds = truckId
    ? await prisma.tripTicket.findMany({ where: { truckId }, select: { id: true } })
    : null
  if (truckTripIds && !truckTripIds.length) return []
  const audits = await prisma.auditLog.findMany({
    where: {
      entityType: 'TripTicket',
      action: 'TRIP_ROUTE_CHANGED',
      ...(truckTripIds ? { entityId: { in: truckTripIds.map(({ id }) => id) } } : {}),
    },
    ...(truckTripIds ? {} : { take: 500 }),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      entityId: true,
      createdAt: true,
      metadata: true,
      actor: { select: { fullName: true } },
    },
  })
  const metadataFor = (audit) => (
    audit.metadata && typeof audit.metadata === 'object' && !Array.isArray(audit.metadata)
      ? audit.metadata
      : {}
  )
  const tripIds = audits.flatMap((audit) => {
    const metadata = metadataFor(audit)
    return [audit.entityId, metadata.nextTripId].filter((id) => typeof id === 'string')
  })
  const trips = tripIds.length ? await prisma.tripTicket.findMany({
    where: { id: { in: [...new Set(tripIds)] } },
    select: {
      id: true,
      tripNo: true,
      truck: { select: { id: true, truckId: true } },
      route: { select: { name: true } },
    },
  }) : []
  const tripsById = new Map(trips.map((trip) => [trip.id, trip]))

  return audits.flatMap((audit) => {
    const metadata = metadataFor(audit)
    const previousTrip = tripsById.get(audit.entityId)
    const nextTrip = tripsById.get(metadata.nextTripId)
    if (!previousTrip || !nextTrip || (truckId && previousTrip.truck.id !== truckId)) return []
    return [{
      id: audit.id,
      changedAt: audit.createdAt,
      truckId: previousTrip.truck.id,
      truckCode: previousTrip.truck.truckId,
      previousTripNo: previousTrip.tripNo,
      nextTripNo: nextTrip.tripNo,
      previousRoute: previousTrip.route?.name || 'Unassigned',
      nextRoute: nextTrip.route?.name || 'Unassigned',
      changedBy: audit.actor?.fullName || 'Unknown admin',
    }]
  })
}

export async function listPublicTrips(req) {
  const where = {
    ...(req.query.truckId ? { truckId: req.query.truckId } : {}),
    ...(req.query.status ? { status: req.query.status } : {}),
    ...(req.query.from || req.query.to ? { startedAt: {
      ...(req.query.from ? { gte: req.query.from } : {}),
      ...(req.query.to ? { lte: req.query.to } : {}),
    } } : {}),
  }
  const trips = await prisma.tripTicket.findMany({
    where,
    take: 100,
    orderBy: { startedAt: 'desc' },
    select: {
      id: true,
      tripNo: true,
      status: true,
      guideId: true,
      startedAt: true,
      completedAt: true,
      latitude: true,
      longitude: true,
      locationUpdatedAt: true,
      estimatedArrivalAt: true,
      truck: {
        select: {
          id: true, truckId: true, plateNumber: true, vehicleType: true,
          driverName: true, crew: true, status: true, currentStreet: true,
          admin: { select: { id: true, fullName: true } },
        },
      },
      route: {
        select: {
          id: true, name: true, description: true,
          checkpoints: { orderBy: { sequence: 'asc' }, select: { id: true, sequence: true, streetName: true, latitude: true, longitude: true } },
        },
      },
      checkpoints: {
        orderBy: { arrivedAt: 'asc' },
        select: { id: true, routeCheckpointId: true, streetName: true, arrivedAt: true, completed: true, completedAt: true },
      },
    },
  })
  return trips.map(({ guideId, ...trip }) => ({ ...trip, guideAssigned: Boolean(guideId) }))
}
