import { z } from 'zod'

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  contactNumber: z.string().trim().min(7, 'Enter a valid contact number.').max(24),
  password: z.string().min(12).max(128),
}).strict()

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
  mfaCode: z.string().trim().min(6).max(64).optional(),
}).strict()

export const adminMfaEnrollmentSchema = z.object({
  password: z.string().min(1).max(128),
}).strict()

export const adminMfaCodeSchema = z.object({
  code: z.string().trim().min(6).max(64),
}).strict()

export const disableAdminMfaSchema = adminMfaCodeSchema.extend({
  password: z.string().min(1).max(128),
}).strict()

export const nativeRefreshTokenSchema = z.object({
  refreshToken: z.string().min(32).max(256),
}).strict()

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
}).strict()

export const resetPasswordSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
}).strict()

export const verifyEmailSchema = z.object({
  token: z.string().min(20).max(128),
}).strict()

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  contactNumber: z.preprocess(
    (value) => value === '' ? null : value,
    z.string().trim().min(7).max(24).nullable(),
  ).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: 'Provide at least one profile field to update.',
})

export const adminCreateSchema = registerSchema.extend({
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
}).strict()
