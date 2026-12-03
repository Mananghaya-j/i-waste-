import path from 'node:path'
import { prisma } from '../database/prisma.js'
import { uploadDirectory } from '../utils/attachments.js'
import { AppError, notFound } from '../utils/errors.js'
import { writeAudit } from '../utils/audit.js'

export async function download(req, res, next) {
  const attachment = await prisma.attachment.findUnique({
    where: { id: req.params.id },
    include: {
      pickupRequest: { select: { requesterId: true } },
      treeRequest: { select: { requesterId: true } },
      waterwayRequest: { select: { requesterId: true } },
      environmentalReport: { select: { requesterId: true, anonymous: true } },
      recyclablesRequest: { select: { requesterId: true } },
      junkshopReport: { select: { id: true } },
      announcement: { select: { publishedAt: true } },
    },
  })
  if (!attachment) throw notFound('Attachment not found.')
  const ownerId = attachment.pickupRequest?.requesterId
    || attachment.treeRequest?.requesterId
    || attachment.waterwayRequest?.requesterId
    || attachment.environmentalReport?.requesterId
    || attachment.recyclablesRequest?.requesterId
  const isPublicAnnouncementImage = attachment.mimeType.startsWith('image/') &&
    attachment.announcement?.publishedAt && attachment.announcement.publishedAt <= new Date()
  const administratorAccess = ['ADMIN', 'SUPER_ADMIN'].includes(req.user?.role)
  const ownerAccess = Boolean(req.user && ownerId && ownerId === req.user.id)
  if (!isPublicAnnouncementImage && !administratorAccess && !ownerAccess) {
    throw new AppError(403, 'You cannot access this attachment.', 'FORBIDDEN')
  }

  const filePath = path.join(uploadDirectory, path.basename(attachment.storageKey))
  if (isPublicAnnouncementImage) {
    res.set({ 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' })
    res.type(attachment.mimeType)
    res.sendFile(filePath, (error) => {
      if (error && !res.headersSent) next(error)
    })
    return
  }

  await prisma.$transaction(async (tx) => {
    await writeAudit(tx, req, { action: 'ATTACHMENT_DOWNLOADED', entityType: 'Attachment', entityId: attachment.id })
  })
  res.set('Cache-Control', 'private, no-store')
  res.download(filePath, attachment.originalName, (error) => {
    if (error && !res.headersSent) next(error)
  })
}
