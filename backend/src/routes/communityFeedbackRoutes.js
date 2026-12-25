import { Router } from 'express'
import { z } from 'zod'
import * as controller from '../controllers/communityFeedbackController.js'
import { authenticate } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const feedbackSchema = z.object({
  type: z.enum(['SUGGESTION', 'PRAISE']),
  message: z.string().trim().min(3).max(2000),
}).strict()

router.post('/', authenticate, validate({ body: feedbackSchema }), controller.create)

export default router
