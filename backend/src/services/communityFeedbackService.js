import { prisma } from '../database/prisma.js'
import { writeAudit } from '../utils/audit.js'

export async function createCommunityFeedback(input, req) {
  return prisma.$transaction(async (tx) => {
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
    return feedback
  })
}
