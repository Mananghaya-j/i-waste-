import { z } from 'zod'

const contact = z.string().trim().min(7).max(24)
const optionalName = z.string().trim().max(120).optional()
const requestStatus = z.enum(['SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'])
const salePricePhp = z.union([
  z.literal(''),
  z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).transform(Number),
  z.number().min(0).max(99999999.99)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8),
]).optional()

export const pickupSchema = z.object({
  fullName: optionalName,
  contactNumber: contact,
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  address: z.string().trim().min(4).max(300),
  category: z.enum(['NORMAL', 'SPECIAL', 'COOKING_OIL']),
  specialWasteType: z.string().trim().max(80).optional(),
  otherWaste: z.string().trim().max(160).optional(),
  oilQuantityLiters: z.coerce.number().positive().max(10000).optional(),
  description: z.string().trim().max(1000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.category === 'SPECIAL' && !value.specialWasteType) {
    ctx.addIssue({ code: 'custom', path: ['specialWasteType'], message: 'A special waste type is required.' })
  }
  if (value.category === 'SPECIAL' && value.specialWasteType === 'Others' && !value.otherWaste?.trim()) {
    ctx.addIssue({ code: 'custom', path: ['otherWaste'], message: 'Describe the other waste type.' })
  }
  if (value.category === 'COOKING_OIL' && value.oilQuantityLiters === undefined) {
    ctx.addIssue({ code: 'custom', path: ['oilQuantityLiters'], message: 'Oil quantity is required.' })
  }
})

export const treeSchema = z.object({
  fullName: optionalName,
  contactNumber: contact,
  location: z.string().trim().min(4).max(300),
  landClassification: z.enum(['PRIVATE', 'PUBLIC']),
  requestType: z.enum(['CUTTING', 'PRUNING']),
  treeType: z.string().trim().max(80).optional(),
  hazardDescription: z.string().trim().min(8).max(1000),
  denrDocumentReference: z.string().trim().max(160).optional(),
  instructionsAccepted: z.enum(['true', 'false']).optional().default('false').transform((value) => value === 'true'),
}).strict()

export const waterwaySchema = z.object({
  fullName: optionalName,
  contactNumber: contact,
  location: z.string().trim().min(4).max(300),
  issueType: z.enum(['Canal or waterway cleaning', 'Drainage cleaning', 'Water waste or clogging']),
  description: z.string().trim().min(8).max(1000),
}).strict()

export const environmentalReportSchema = z.object({
  anonymous: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  fullName: optionalName,
  contactNumber: contact.optional().or(z.literal('')),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  type: z.enum(['ILLEGAL_DUMPING', 'MISSED_COLLECTION', 'OTHER']),
  location: z.string().trim().min(4).max(300),
  description: z.string().trim().min(8).max(1500),
}).strict().superRefine((value, ctx) => {
  if (!value.anonymous && !value.contactNumber && !value.email) {
    ctx.addIssue({ code: 'custom', path: ['contactNumber'], message: 'Provide a phone number or email, or submit anonymously.' })
  }
})

const recyclableMaterialTypes = ['Plastic', 'Paper', 'Cardboard', 'Glass', 'Metal', 'Aluminum', 'Electronic Waste', 'Other']
const recyclableMaterialSchema = z.object({
  materialType: z.enum(recyclableMaterialTypes),
  otherMaterialType: z.string().trim().max(60).optional().or(z.literal('')),
  volumeLiters: z.coerce.number().positive().max(100000),
}).strict().superRefine((value, ctx) => {
  if (value.materialType === 'Other' && !value.otherMaterialType?.trim()) {
    ctx.addIssue({ code: 'custom', path: ['otherMaterialType'], message: 'Describe the other material.' })
  }
  if (value.materialType !== 'Other' && value.otherMaterialType) {
    ctx.addIssue({ code: 'custom', path: ['otherMaterialType'], message: 'A custom material name is only valid for Other.' })
  }
})

const recyclableMaterials = z.preprocess((value) => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}, z.array(recyclableMaterialSchema).min(1).max(recyclableMaterialTypes.length)).optional()

const optionalPickupAddress = z.preprocess(
  (value) => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().min(4).max(300).optional(),
)

export const recyclablesSchema = z.object({
  fullName: optionalName,
  contactNumber: contact,
  materialType: z.enum(recyclableMaterialTypes),
  materials: recyclableMaterials,
  estimatedWeightKg: z.coerce.number().positive().max(10000).optional(),
  pickupAddress: optionalPickupAddress,
  fulfillment: z.enum(['Pickup', 'Drop-off']),
  preferredDate: z.coerce.date(),
}).strict().superRefine((value, ctx) => {
  if (value.fulfillment === 'Pickup' && !value.pickupAddress) {
    ctx.addIssue({ code: 'custom', path: ['pickupAddress'], message: 'A pickup address is required for pickup.' })
  }
  if (value.materials?.length && value.materialType !== value.materials[0].materialType) {
    ctx.addIssue({ code: 'custom', path: ['materialType'], message: 'The primary material must match the first material entry.' })
  }
  if (value.materials && new Set(value.materials.map(({ materialType }) => materialType)).size !== value.materials.length) {
    ctx.addIssue({ code: 'custom', path: ['materials'], message: 'Each material type can only be listed once.' })
  }
})

export const statusUpdateSchema = z.object({
  status: requestStatus,
  adminNotes: z.string().trim().max(1000).optional(),
  assignedTruckId: z.preprocess(
    (value) => value === '' ? null : value,
    z.string().uuid().nullable().optional(),
  ),
  assignedInvestigatorId: z.preprocess(
    (value) => value === '' ? null : value,
    z.string().uuid().nullable().optional(),
  ),
  assignedPersonnelIds: z.preprocess(
    (value) => typeof value === 'string' ? value ? value.split(',') : [] : value,
    z.array(z.string().uuid()).max(20).optional(),
  ),
  investigationNotes: z.string().trim().max(1500).optional(),
  measuredWasteKg: z.coerce.number().min(0).max(100000).optional(),
  measuredRecyclablesKg: z.coerce.number().min(0).max(100000).optional(),
  measuredCompostKg: z.coerce.number().min(0).max(100000).optional(),
  actualCollectedKg: z.coerce.number().min(0).max(100000).optional(),
  salePricePhp,
}).strict().superRefine((value, ctx) => {
  if (value.assignedPersonnelIds && new Set(value.assignedPersonnelIds).size !== value.assignedPersonnelIds.length) {
    ctx.addIssue({ code: 'custom', path: ['assignedPersonnelIds'], message: 'A person can only be assigned once.' })
  }
  if (value.measuredRecyclablesKg !== undefined && value.measuredCompostKg !== undefined &&
    value.measuredWasteKg !== undefined && value.measuredRecyclablesKg + value.measuredCompostKg > value.measuredWasteKg) {
    ctx.addIssue({ code: 'custom', path: ['measuredWasteKg'], message: 'Recyclable and compost weights cannot exceed total collected weight.' })
  }
})

export const referenceSchema = z.object({
  referenceNo: z.string().trim().regex(/^(?:IW-(?:PU|TR|WW|ER|RC)-\d{6}-(?:[A-F0-9]{12}|[A-F0-9]{16})|DEMO-(?:PU|TR|WW|ER|RC)-\d{4})$/),
})
