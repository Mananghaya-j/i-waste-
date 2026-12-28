import { Router } from 'express'
import { z } from 'zod'
import * as controller from '../controllers/communityFeedbackController.js'
import { authenticate, requireAdminOrSuperAdmin } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { paginationSchema } from '../utils/pagination.js'

const router = Router()
const idParams = z.object({ id: z.string().uuid() })
const feedbackSchema = z.object({
  type: z.enum(['SUGGESTION', 'PRAISE']),
  message: z.string().trim().min(3).max(2000),
}).strict()
const replySchema = z.object({ reply: z.string().trim().min(3).max(2000) }).strict()

router.get('/', authenticate, requireAdminOrSuperAdmin(), validate({ query: paginationSchema }), controller.list)
router.patch('/:id/reply', authenticate, requireAdminOrSuperAdmin(), validate({ params: idParams, body: replySchema }), controller.reply)
router.post('/', authenticate, validate({ body: feedbackSchema }), controller.create)

export default router
