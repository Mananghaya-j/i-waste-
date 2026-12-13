import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'
import { persistFiles, removeFiles } from '../utils/attachments.js'
import { AppError, notFound } from '../utils/errors.js'
import { pagination, paginated } from '../utils/pagination.js'

const imageSelect = { id: true, mimeType: true }

async function persistAnnouncementImage(file) {
  if (!file) return []
  if (file.size > 5 * 1024 * 1024) {
    throw new AppError(400, 'Event images must be 5 MB or smaller.', 'ANNOUNCEMENT_IMAGE_TOO_LARGE')
  }
  return persistFiles([file])
}

export async function listPublicAnnouncements(req) {
  const announcements = await prisma.announcement.findMany({
    where: { publishedAt: { lte: new Date() } },
    orderBy: [{ startsAt: 'asc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      title: true,
      body: true,
      category: true,
      publishedAt: true,
      startsAt: true,
      location: true,
      image: { select: imageSelect },
      _count: { select: { rsvps: true } },
      ...(req.user ? { rsvps: { where: { userId: req.user.id }, select: { id: true } } } : {}),
    },
  })
  return announcements.map(({ _count, rsvps, ...announcement }) => ({
    ...announcement,
    rsvpCount: _count.rsvps,
    joined: Boolean(rsvps?.length),
  }))
}

export async function listAnnouncements(req) {
  const { skip, take, page, limit } = pagination(req.query)
  const [data, total] = await prisma.$transaction([
    prisma.announcement.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { image: { select: imageSelect }, _count: { select: { rsvps: true } } },
    }),
    prisma.announcement.count(),
  ])
  return paginated(data, total, page, limit)
}

export async function listCommunityEventRsvps(id, query) {
  const announcement = await prisma.announcement.findUnique({
    where: { id },
    select: { id: true, category: true },
  })
  if (!announcement) throw notFound('Announcement not found.')
  if (!['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'].includes(announcement.category)) {
    throw new AppError(409, 'Attendee lists are available only for community events and activity schedules.', 'NOT_A_COMMUNITY_EVENT')
  }

  const { skip, take, page, limit } = pagination(query)
  const [records, total] = await prisma.$transaction([
    prisma.eventRsvp.findMany({
      where: { announcementId: id },
      skip,
      take,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        createdAt: true,
        user: { select: { fullName: true } },
      },
    }),
    prisma.eventRsvp.count({ where: { announcementId: id } }),
  ])
  return paginated(records.map(({ createdAt, user }) => ({
    fullName: user.fullName,
    joinedAt: createdAt,
  })), total, page, limit)
}

export async function createAnnouncement(input, req, image) {
  const persisted = await persistAnnouncementImage(image)
  try {
    return await prisma.$transaction(async (tx) => {
      const announcement = await tx.announcement.create({
        data: { ...input, createdById: req.user.id },
      })
      if (persisted[0]) {
        await tx.attachment.create({
          data: { ...persisted[0], uploadedById: req.user.id, announcementId: announcement.id },
        })
      }
      await writeAudit(tx, req, {
        action: 'ANNOUNCEMENT_CREATED',
        entityType: 'Announcement',
        entityId: announcement.id,
      })
      return tx.announcement.findUnique({
        where: { id: announcement.id },
        include: { image: { select: imageSelect } },
      })
    })
  } catch (error) {
    await removeFiles(persisted)
    throw error
  }
}

export async function updateAnnouncement(id, input, req, image) {
  const current = await prisma.announcement.findUnique({
    where: { id },
    include: { image: { select: { storageKey: true } } },
  })
  if (!current) throw notFound('Announcement not found.')
  const persisted = await persistAnnouncementImage(image)
  let announcement
  try {
    announcement = await prisma.$transaction(async (tx) => {
      if (persisted[0]) {
        await tx.attachment.deleteMany({ where: { announcementId: id } })
        await tx.attachment.create({
          data: { ...persisted[0], uploadedById: req.user.id, announcementId: id },
        })
      }
      const updated = await tx.announcement.update({
        where: { id },
        data: input,
        include: { image: { select: imageSelect } },
      })
      await writeAudit(tx, req, {
        action: 'ANNOUNCEMENT_UPDATED',
        entityType: 'Announcement',
        entityId: id,
      })
      return updated
    })
  } catch (error) {
    await removeFiles(persisted)
    throw error
  }
  if (persisted[0] && current.image) await removeFiles([current.image])
  return announcement
}

export async function deleteAnnouncement(id, req) {
  const current = await prisma.announcement.findUnique({
    where: { id },
    include: { image: { select: { storageKey: true } } },
  })
  if (!current) throw notFound('Announcement not found.')
  await prisma.$transaction(async (tx) => {
    await tx.announcement.delete({ where: { id } })
    await writeAudit(tx, req, {
      action: 'ANNOUNCEMENT_DELETED',
      entityType: 'Announcement',
      entityId: id,
    })
  })
  if (current.image) await removeFiles([current.image])
}

export async function rsvpCommunityEvent(id, req) {
  const announcement = await prisma.announcement.findFirst({
    where: {
      id,
      publishedAt: { lte: new Date() },
      category: { in: ['COMMUNITY_EVENT', 'ACTIVITY_SCHEDULE'] },
    },
    select: { id: true },
  })
  if (!announcement) throw notFound('Published community event was not found.')
  return prisma.$transaction(async (tx) => {
    const rsvp = await tx.eventRsvp.upsert({
      where: { announcementId_userId: { announcementId: id, userId: req.user.id } },
      create: { announcementId: id, userId: req.user.id },
      update: {},
    })
    await writeAudit(tx, req, {
      action: 'COMMUNITY_EVENT_RSVP',
      entityType: 'Announcement',
      entityId: id,
    })
    return rsvp
  })
}
