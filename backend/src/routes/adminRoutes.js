import { Router } from 'express'
import { z } from 'zod'
import * as controller from '../controllers/adminController.js'
import { authenticate, authorize, requireAdminOrSuperAdmin } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { paginationSchema } from '../utils/pagination.js'

const router = Router()
const idParams = z.object({ id: z.string().uuid() })
const roleSchema = z.object({ role: z.enum(['RESIDENT', 'ADMIN', 'GUIDE']) }).strict()
const personnelSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  position: z.preprocess(
    (value) => value === '' ? null : value,
    z.string().trim().max(120).nullable(),
  ).optional(),
  isActive: z.boolean().optional(),
}).strict()
const personnelUpdateSchema = personnelSchema.partial().refine((value) => Object.keys(value).length > 0)
const temporaryPasswordSchema = z.object({ newPassword: z.string().min(12).max(128) }).strict()
const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(120).optional(),
  supportEmail: z.string().trim().email().max(254).or(z.literal('')).optional(),
  maintenanceMode: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0)

router.use(authenticate)
router.get('/dashboard/stats', authorize('ADMIN', 'SUPER_ADMIN'), controller.stats)
router.get('/investigators', requireAdminOrSuperAdmin(), controller.listInvestigators)
router.get('/personnel', authorize('ADMIN', 'SUPER_ADMIN'), controller.listPersonnel)
router.post('/personnel', authorize('ADMIN', 'SUPER_ADMIN'), validate({ body: personnelSchema }), controller.createPersonnel)
router.patch('/personnel/:id', authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: personnelUpdateSchema }), controller.updatePersonnel)
router.delete('/personnel/:id', authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams }), controller.deletePersonnel)
router.get('/settings', authorize('ADMIN', 'SUPER_ADMIN'), controller.settings)
router.patch('/settings', authorize('ADMIN', 'SUPER_ADMIN'), validate({ body: settingsSchema }), controller.updateSettings)
router.get('/users/roles', authorize('ADMIN', 'SUPER_ADMIN'), validate({ query: paginationSchema }), controller.listRoleUsers)
router.patch('/users/:id/role', authorize('SUPER_ADMIN'), validate({ params: idParams, body: roleSchema }), controller.updateUserRole)
router.patch('/users/:id/password', authorize('SUPER_ADMIN'), validate({ params: idParams, body: temporaryPasswordSchema }), controller.setTemporaryPassword)
router.delete('/users/:id', authorize('SUPER_ADMIN'), validate({ params: idParams }), controller.deleteUser)

export default router
