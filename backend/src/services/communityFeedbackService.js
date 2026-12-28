import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'
import { notFound } from '../utils/errors.js'
import { paginated, pagination } from '../utils/pagination.js'
import { publishNotification } from './notificationEvents.js'

export async function createCommunityFeedback(input, req) {
  const result = await prisma.$transaction(async (tx) => {
    const feedback = await tx.communityFeedback.create({
      data: {
        type: input.type,
        message: input.message,
        userId: req.user.id,
      },
      select: { id: true, type: true, createdAt: true },
    })
    await writeAudit(tx, req, {
      action: 'COMMUNITY_FEEDBACK_SUBMITTED',
      entityType: 'CommunityFeedback',
      entityId: feedback.id,
      metadata: { type: feedback.type },
    })
    const admins = await tx.user.findMany({
      where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, status: 'ACTIVE' },
      select: { id: true },
    })
    const label = feedback.type === 'PRAISE' ? 'praise' : 'suggestion'
    const notifications = []
    for (const admin of admins) {
      notifications.push(await tx.notification.create({
        data: {
          userId: admin.id,
          type: 'ADMIN_ALERT',
          title: 'New resident feedback',
          message: `A new ${label} was submitted.`,
          entityType: 'CommunityFeedback',
          entityId: feedback.id,
        },
      }))
    }
    return { feedback, notifications }
  })
  result.notifications.forEach(publishNotification)
  return result.feedback
}

export async function listCommunityFeedback(query) {
  const { skip, take, page, limit } = pagination(query)
  const [data, total] = await prisma.$transaction([
    prisma.communityFeedback.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        repliedBy: { select: { fullName: true } },
      },
    }),
    prisma.communityFeedback.count(),
  ])
  return paginated(data, total, page, limit)
}

export async function replyToCommunityFeedback(id, input, req) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.communityFeedback.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!current) throw notFound('Feedback not found.')
    const feedback = await tx.communityFeedback.update({
      where: { id },
      data: {
        adminReply: input.reply,
        repliedById: req.user.id,
        repliedAt: new Date(),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        repliedBy: { select: { fullName: true } },
      },
    })
    await writeAudit(tx, req, {
      action: 'COMMUNITY_FEEDBACK_REPLIED',
      entityType: 'CommunityFeedback',
      entityId: id,
      metadata: { replyLength: input.reply.length },
    })
    return feedback
  })
}
