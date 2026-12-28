import bcrypt from 'bcryptjs'
import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'
import { notFound, AppError } from '../utils/errors.js'
import { pagination, paginated } from '../utils/pagination.js'
import { removeFiles } from '../utils/attachments.js'

export const ADMIN_PERMISSIONS = ['requests:manage', 'requests:update_status', 'reports:manage', 'announcements:manage']
const userSelect = { id: true, fullName: true, email: true, contactNumber: true, role: true, status: true, permissions: true, createdAt: true }

export async function listRoleUsers(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const roleUserSelect = {
    id: true,
    fullName: true,
    email: true,
    role: true,
    status: true,
    passwordChangeRequired: true,
    createdAt: true,
  }
  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({ skip, take, orderBy: { createdAt: 'desc' }, select: roleUserSelect }),
    prisma.user.count(),
  ])
  return paginated(data, total, page, limit)
}

export async function listPersonnel() {
  return prisma.personnel.findMany({
    orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
    select: { id: true, fullName: true, position: true, isActive: true, createdById: true, createdAt: true },
  })
}

export async function createPersonnel(input, req) {
  return prisma.$transaction(async (tx) => {
    const personnel = await tx.personnel.create({
      data: { ...input, createdById: req.user.id },
      select: { id: true, fullName: true, position: true, isActive: true, createdAt: true },
    })
    await writeAudit(tx, req, {
      action: 'PERSONNEL_CREATED',
      entityType: 'Personnel',
      entityId: personnel.id,
    })
    return personnel
  })
}

export async function updatePersonnel(id, input, req) {
  const current = await prisma.personnel.findUnique({ where: { id }, select: { id: true } })
  if (!current) throw notFound('Personnel record not found.')
  return prisma.$transaction(async (tx) => {
    const personnel = await tx.personnel.update({
      where: { id },
      data: input,
      select: { id: true, fullName: true, position: true, isActive: true, createdAt: true },
    })
    await writeAudit(tx, req, {
      action: 'PERSONNEL_UPDATED',
      entityType: 'Personnel',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    })
    return personnel
  })
}

export async function deletePersonnel(id, req) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.personnel.findUnique({
      where: { id },
      select: { id: true, createdById: true },
    })
    if (!current) throw notFound('Personnel record not found.')
    if (current.createdById !== null) {
      throw new AppError(409, 'Only personnel records without an associated user can be deleted.', 'PERSONNEL_ASSOCIATED')
    }

    const assignmentCount = await tx.requestPersonnelAssignment.count({ where: { personnelId: id } })
    if (assignmentCount) {
      throw new AppError(
        409,
        'This personnel record is assigned to requests and cannot be deleted. Deactivate it instead.',
        'PERSONNEL_HAS_ASSIGNMENTS',
      )
    }

    await tx.personnel.delete({ where: { id } })
    await writeAudit(tx, req, {
      action: 'PERSONNEL_DELETED',
      entityType: 'Personnel',
      entityId: id,
    })
  }, { isolationLevel: 'Serializable' })
}

export async function listInvestigators() {
  return prisma.user.findMany({
    where: { role: 'ADMIN', status: 'ACTIVE' },
    select: { id: true, fullName: true },
    orderBy: { fullName: 'asc' },
  })
}

export async function updateUserRole(id, role, req) {
  if (id === req.user.id) throw new AppError(409, 'You cannot change your own role.', 'SELF_ROLE_CHANGE')
  if (!['RESIDENT', 'ADMIN', 'GUIDE'].includes(role)) {
    throw new AppError(400, 'Choose Resident, Admin, or Guide.', 'INVALID_ROLE')
  }

  return prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id }, select: { id: true, role: true } })
    if (!current) throw notFound('User account not found.')
    if (current.role === 'SUPER_ADMIN') throw new AppError(409, 'Super-admin roles cannot be changed here.', 'PROTECTED_ROLE')
    if (current.role === 'GUIDE' && role !== 'GUIDE') {
      const activeTrip = await tx.tripTicket.findFirst({
        where: { guideId: id, status: 'ACTIVE' },
        select: { id: true },
      })
      if (activeTrip) {
        throw new AppError(409, 'Remove this Guide from the active route before changing their role.', 'GUIDE_HAS_ACTIVE_TRIP')
      }
    }

    const user = await tx.user.update({
      where: { id },
      data: { role, permissions: role === 'ADMIN' ? ADMIN_PERMISSIONS : [], tokenVersion: { increment: 1 } },
      select: userSelect,
    })
    if (role === 'RESIDENT') {
      await tx.environmentalReport.updateMany({
        where: { assignedInvestigatorId: id },
        data: { assignedInvestigatorId: null },
      })
    }
    if (role === 'RESIDENT' && current.role === 'ADMIN') {
      await tx.truck.updateMany({ where: { adminId: id }, data: { adminId: null } })
    }
    await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })
    await writeAudit(tx, req, {
      action: 'USER_ROLE_UPDATED',
      entityType: 'User',
      entityId: id,
      metadata: { from: current.role, to: role },
    })
    return user
  }, { isolationLevel: 'Serializable' })
}

export async function setTemporaryPassword(id, input, req) {
  if (id === req.user.id) {
    throw new AppError(409, 'Use your own password settings to change your password.', 'SELF_PASSWORD_RESET')
  }
  const passwordHash = await bcrypt.hash(input.newPassword, 12)
  return prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({
      where: { id },
      select: { id: true, role: true, fullName: true, email: true },
    })
    if (!current) throw notFound('User account not found.')
    if (current.role === 'SUPER_ADMIN') {
      throw new AppError(409, 'Super-admin passwords cannot be changed through user management.', 'PROTECTED_ACCOUNT')
    }

    await tx.user.update({
      where: { id },
      data: {
        passwordHash,
        passwordChangeRequired: true,
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    })
    const now = new Date()
    await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } })
    await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } })
    await writeAudit(tx, req, {
      action: 'USER_TEMPORARY_PASSWORD_SET',
      entityType: 'User',
      entityId: id,
      metadata: { passwordChangeRequired: true },
    })
    return { id: current.id, fullName: current.fullName, email: current.email, passwordChangeRequired: true }
  })
}

export async function deleteUser(id, req) {
  if (id === req.user.id) {
    throw new AppError(409, 'You cannot delete your own account.', 'SELF_ACCOUNT_DELETE')
  }

  let profilePhotoStorageKey
  await prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({
      where: { id },
      select: { id: true, role: true, profilePhotoStorageKey: true },
    })
    if (!current) throw notFound('User account not found.')
    if (current.role === 'SUPER_ADMIN') {
      throw new AppError(409, 'Super-admin accounts are protected from deletion.', 'PROTECTED_ACCOUNT')
    }

    const [tripCount, announcementCount, junkshopReportCount] = await Promise.all([
      tx.tripTicket.count({ where: { createdById: id } }),
      tx.announcement.count({ where: { createdById: id } }),
      tx.junkshopMonthlyReport.count({ where: { createdById: id } }),
    ])
    if (tripCount || announcementCount || junkshopReportCount) {
      throw new AppError(
        409,
        'This account has authored operational records and cannot be deleted. Deactivate it by changing its status instead.',
        'ACCOUNT_HAS_AUTHORED_RECORDS',
      )
    }

    profilePhotoStorageKey = current.profilePhotoStorageKey
    await tx.user.delete({ where: { id } })
    await writeAudit(tx, req, {
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: id,
      metadata: { role: current.role },
    })
  }, { isolationLevel: 'Serializable' })

  if (profilePhotoStorageKey) await removeFiles([{ storageKey: profilePhotoStorageKey }])
}

export async function listAdmins(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const where = { role: 'ADMIN' }
  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, select: userSelect }),
    prisma.user.count({ where }),
  ])
  return paginated(data, total, page, limit)
}

export async function createAdmin(input, req) {
  const passwordHash = await bcrypt.hash(input.password, 12)
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: input.fullName, email: input.email, contactNumber: input.contactNumber,
        passwordHash, role: 'ADMIN', status: input.status, permissions: ADMIN_PERMISSIONS,
      },
      select: userSelect,
    })
    await writeAudit(tx, req, { action: 'ADMIN_ACCOUNT_CREATED', entityType: 'User', entityId: user.id })
    return user
  })
}

export async function updateAdmin(id, input, req) {
  const current = await prisma.user.findFirst({ where: { id, role: 'ADMIN' } })
  if (!current) throw notFound('Admin account not found.')
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id }, data: input, select: userSelect })
    if (input.status === 'INACTIVE') {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })
    }
    await writeAudit(tx, req, {
      action: 'ADMIN_ACCOUNT_UPDATED', entityType: 'User', entityId: id,
      metadata: input.status ? { status: input.status } : {},
    })
    return user
  })
}

export async function updateAdminPermissions(id, permissions, req) {
  const current = await prisma.user.findFirst({ where: { id, role: 'ADMIN' } })
  if (!current) throw notFound('Admin account not found.')
  if (permissions.some((permission) => !ADMIN_PERMISSIONS.includes(permission))) {
    throw new AppError(400, 'One or more permissions are not supported.', 'INVALID_PERMISSION')
  }
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id }, data: { permissions }, select: userSelect })
    await writeAudit(tx, req, {
      action: 'ADMIN_PERMISSIONS_UPDATED',
      entityType: 'User',
      entityId: id,
      metadata: { permissions },
    })
    return user
  })
}

export async function listAuditLogs(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { id: true, fullName: true, email: true } } },
    }),
    prisma.auditLog.count(),
  ])
  return paginated(data, total, page, limit)
}

const publicSettings = {
  siteName: 'i-WASTE',
  supportEmail: '',
  maintenanceMode: false,
}

export async function listSettings() {
  const settings = await prisma.systemSetting.findMany()
  const allowedKeys = new Set(Object.keys(publicSettings))
  return {
    ...publicSettings,
    ...Object.fromEntries(settings.filter(({ key }) => allowedKeys.has(key)).map(({ key, value }) => [key, value])),
  }
}

export async function updateSettings(input, req) {
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(input)) {
      await tx.systemSetting.upsert({
        where: { key },
        create: { key, value, updatedById: req.user.id },
        update: { value, updatedById: req.user.id },
      })
    }
    await writeAudit(tx, req, {
      action: 'SYSTEM_SETTINGS_UPDATED',
      entityType: 'SystemSetting',
      metadata: { keys: Object.keys(input) },
    })
  })
  return listSettings()
}

export async function dashboardStats() {
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const nextMonthStart = new Date(monthStart)
  nextMonthStart.setMonth(nextMonthStart.getMonth() + 1)
  const [activePickup, activeTree, activeWaterway, activeEnvironmental, activeRecyclables, pendingPickup, pendingTree, pendingWaterway, pendingEnvironmental, pendingRecyclables, complaints, activeTrucks, totalTrucks, completed, monthlyReports, activeTruckMonitoring] = await Promise.all([
    prisma.pickupRequest.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
    prisma.treeRequest.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
    prisma.waterwayRequest.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
    prisma.environmentalReport.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
    prisma.recyclablesRequest.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
    prisma.pickupRequest.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.treeRequest.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.waterwayRequest.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.environmentalReport.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.recyclablesRequest.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.environmentalReport.count({ where: { status: { notIn: ['COMPLETED', 'REJECTED'] } } }),
    prisma.truck.count({ where: { status: 'ACTIVE' } }),
    prisma.truck.count(),
    prisma.pickupRequest.count({ where: { status: 'COMPLETED', completedAt: { gte: monthStart, lt: nextMonthStart } } }),
    prisma.environmentalReport.groupBy({ by: ['type', 'status'], _count: { _all: true } }),
    prisma.truck.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        truckId: true,
        plateNumber: true,
        currentStreet: true,
        trips: {
          where: { status: 'ACTIVE' },
          take: 1,
          orderBy: { startedAt: 'desc' },
          select: {
            tripNo: true,
            route: { select: { name: true } },
            checkpoints: {
              take: 1,
              orderBy: { arrivedAt: 'desc' },
              select: { streetName: true, arrivedAt: true },
            },
          },
        },
      },
      orderBy: { truckId: 'asc' },
    }),
  ])

  const monthlyStatistics = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
    const offset = 5 - index
    const start = new Date()
    start.setDate(1)
    start.setHours(0, 0, 0, 0)
    start.setMonth(start.getMonth() - offset)
    const end = new Date(start)
    end.setMonth(end.getMonth() + 1)
    const [pickupRequests, treeRequests, waterwayRequests] = await Promise.all([
      prisma.pickupRequest.count({ where: { createdAt: { gte: start, lt: end } } }),
      prisma.treeRequest.count({ where: { createdAt: { gte: start, lt: end } } }),
      prisma.waterwayRequest.count({ where: { createdAt: { gte: start, lt: end } } }),
    ])
    return {
      month: start.toISOString().slice(0, 7),
      pickupRequests,
      treeRequests,
      waterwayRequests,
    }
  }))

  return {
    requests: {
      active: activePickup + activeTree + activeWaterway + activeEnvironmental + activeRecyclables,
      pending: pendingPickup + pendingTree + pendingWaterway + pendingEnvironmental + pendingRecyclables,
      completedThisMonth: completed,
      byKind: {
        environmentalReports: complaints,
        treeRequests: activeTree + pendingTree,
        waterwayRequests: activeWaterway + pendingWaterway,
        recyclableRequests: activeRecyclables + pendingRecyclables,
      },
    },
    trucks: {
      active: activeTrucks,
      total: totalTrucks,
      monitoring: activeTruckMonitoring.map((truck) => {
        const [trip] = truck.trips
        const [lastCheckpoint] = trip?.checkpoints || []
        return {
          id: truck.id,
          truckId: truck.truckId,
          plateNumber: truck.plateNumber,
          currentStreet: truck.currentStreet,
          tripNo: trip?.tripNo || null,
          routeName: trip?.route?.name || null,
          lastCheckpointAt: lastCheckpoint?.arrivedAt || null,
        }
      }),
    },
    environmentalReports: {
      open: complaints,
      byTypeAndStatus: monthlyReports.map((item) => ({ type: item.type, status: item.status, count: item._count._all })),
    },
    monthlyStatistics,
  }
}
