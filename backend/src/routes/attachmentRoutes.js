import { Router } from 'express'
import { z } from 'zod'
import { optionalAuth } from '../middleware/optionalAuth.js'
import { validate } from '../middleware/validate.js'
import { download } from '../controllers/attachmentController.js'

const router = Router()
router.get('/:id', optionalAuth, validate({ params: z.object({ id: z.string().uuid() }) }), download)
export default router
