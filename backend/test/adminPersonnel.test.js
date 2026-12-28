import assert from 'node:assert/strict'
import test from 'node:test'
import { deletePersonnelInTransaction } from '../src/services/adminService.js'

function createTransaction({ assignmentCount = 0 } = {}) {
  const calls = { deleted: false, audit: null }
  const tx = {
    personnel: {
      findUnique: async () => ({ id: 'personnel-id', createdById: 'creator-id' }),
      delete: async () => { calls.deleted = true },
    },
    requestPersonnelAssignment: {
      count: async () => assignmentCount,
    },
    auditLog: {
      create: async ({ data }) => { calls.audit = data },
    },
  }
  return { tx, calls }
}

test('deleting personnel with creator attribution succeeds when no requests reference it', async () => {
  const { tx, calls } = createTransaction()
  await deletePersonnelInTransaction(tx, 'personnel-id', {
    user: { id: 'admin-id' },
    ip: '127.0.0.1',
  })

  assert.equal(calls.deleted, true)
  assert.equal(calls.audit.action, 'PERSONNEL_DELETED')
  assert.equal(calls.audit.entityId, 'personnel-id')
})

test('personnel assigned to requests cannot be deleted', async () => {
  const { tx, calls } = createTransaction({ assignmentCount: 1 })

  await assert.rejects(
    deletePersonnelInTransaction(tx, 'personnel-id', { user: { id: 'admin-id' } }),
    { status: 409, code: 'PERSONNEL_HAS_ASSIGNMENTS' },
  )
  assert.equal(calls.deleted, false)
  assert.equal(calls.audit, null)
})
