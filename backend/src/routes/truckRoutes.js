import { Router } from 'express'
import { z } from 'zod'
import * as controller from '../controllers/truckController.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { paginationSchema } from '../utils/pagination.js'
import { truckSchema, truckUpdateSchema, routeSchema, tripSchema, tripGpsPositionSchema, tripCheckpointSchema, tripPositionSchema, tripRouteChangeSchema, tripListQuerySchema, publicTripListQuerySchema } from '../validations/trucks.js'

const idParams = z.object({ id: z.string().uuid() })
const codeParams = z.object({ code: z.string().uuid() })
const listQuery = paginationSchema.extend({ status: z.enum(['ACTIVE', 'IDLE', 'MAINTENANCE', 'ROUTE_COMPLETED', 'UNLOADING_LANDFILL']).optional() })
const router = Router()

router.get('/', validate({ query: listQuery }), controller.listTrucks)
router.get('/manage', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ query: listQuery }), controller.listTrucks)
router.get('/qr/:code', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: codeParams }), controller.lookupQr)
router.post('/', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ body: truckSchema }), controller.createTruck)
router.put('/:id', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: truckUpdateSchema }), controller.updateTruck)

const routesRouter = Router()
routesRouter.get('/', controller.routes)
routesRouter.get('/manage', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), controller.manageRoutes)
routesRouter.post('/', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ body: routeSchema }), controller.saveRoute)
routesRouter.put('/:id', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: routeSchema }), controller.saveRoute)
routesRouter.delete('/:id', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams }), controller.deleteRoute)

const tripsRouter = Router()
tripsRouter.get('/events', controller.streamPublicTracking)
tripsRouter.get('/public', validate({ query: publicTripListQuerySchema }), controller.listPublicTrips)
tripsRouter.post('/', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ body: tripSchema }), controller.createTrip)
tripsRouter.get('/', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ query: tripListQuerySchema }), controller.listTrips)
tripsRouter.get('/guide/active', authenticate, authorize('GUIDE'), controller.getGuideActiveTrip)
tripsRouter.patch('/:id/gps', authenticate, authorize('GUIDE'), validate({ params: idParams, body: tripGpsPositionSchema }), controller.updateGuideTripPosition)
tripsRouter.get('/route-changes', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({
  query: z.object({ truckId: z.string().uuid().optional() }).strict(),
}), controller.listTripRouteChanges)
tripsRouter.post('/:id/checkpoints', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: tripCheckpointSchema }), controller.addCheckpoint)
tripsRouter.patch('/:id/position', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: tripPositionSchema }), controller.setTripPosition)
tripsRouter.patch('/:id/route', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams, body: tripRouteChangeSchema }), controller.changeTripRoute)
tripsRouter.post('/:id/cancel', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams }), controller.cancelTrip)
tripsRouter.post('/:id/complete', authenticate, authorize('ADMIN', 'SUPER_ADMIN'), validate({ params: idParams }), controller.completeTrip)
tripsRouter.get('/:id', validate({ params: idParams }), controller.getTrip)

export { routesRouter, tripsRouter }
export default router
