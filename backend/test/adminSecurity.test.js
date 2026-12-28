import assert from 'node:assert/strict'
import test from 'node:test'
import { authorize as authorizeRole, requireAdminOrSuperAdmin } from '../src/middleware/auth.js'
import { statusUpdateSchema } from '../src/validations/requests.js'

function authorize(user) {
  let error
  requireAdminOrSuperAdmin()({ user }, {}, (nextError) => {
    error = nextError
  })
  return error
}

function authorizeSuperAdmin(user) {
  let error
  authorizeRole('SUPER_ADMIN')({ user }, {}, (nextError) => {
    error = nextError
  })
  return error
}

function authorizePersonnelManagement(user) {
  let error
  authorizeRole('ADMIN', 'SUPER_ADMIN')({ user }, {}, (nextError) => {
    error = nextError
  })
  return error
}

test('admins and super admins can use all admin operations', () => {
  assert.equal(authorize({ role: 'ADMIN', permissions: ['requests:update_status'] }), undefined)
  assert.equal(authorize({ role: 'ADMIN', permissions: [] }), undefined)
  assert.equal(authorize({ role: 'SUPER_ADMIN', permissions: [] }), undefined)
})

test('only admins and super admins can manage personnel records', () => {
  assert.equal(authorizePersonnelManagement({ role: 'ADMIN' }), undefined)
  assert.equal(authorizePersonnelManagement({ role: 'SUPER_ADMIN' }), undefined)
  assert.equal(authorizePersonnelManagement({ role: 'RESIDENT' })?.status, 403)
})

test('residents are denied admin operations', () => {
  assert.equal(authorize({ role: 'RESIDENT', permissions: ['requests:update_status'] })?.status, 403)
})

test('only super admins pass super-admin-only account controls', () => {
  assert.equal(authorizeSuperAdmin({ role: 'SUPER_ADMIN' }), undefined)
  assert.equal(authorizeSuperAdmin({ role: 'ADMIN' })?.status, 403)
})

test('request assignment validation accepts empty and unique personnel selections', () => {
  const personOne = '11111111-1111-4111-8111-111111111111'
  const personTwo = '22222222-2222-4222-8222-222222222222'
  assert.deepEqual(
    statusUpdateSchema.parse({ status: 'IN_PROGRESS', assignedPersonnelIds: '' }).assignedPersonnelIds,
    [],
  )
  assert.deepEqual(
    statusUpdateSchema.parse({ status: 'IN_PROGRESS', assignedPersonnelIds: `${personOne},${personTwo}` }).assignedPersonnelIds,
    [personOne, personTwo],
  )
  assert.equal(
    statusUpdateSchema.safeParse({ status: 'IN_PROGRESS', assignedPersonnelIds: `${personOne},${personOne}` }).success,
    false,
  )
})
