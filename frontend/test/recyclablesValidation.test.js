import test from 'node:test'
import assert from 'node:assert/strict'
import { validateRecyclablesRequest } from '../src/utils/validation.js'

test('recyclables validation preserves multi-material volume and drop-off details', () => {
  const result = validateRecyclablesRequest({
    contactNumber: '09171234567',
    materials: [
      { materialType: 'Plastic', otherMaterialType: '', volumeLiters: '12.5' },
      { materialType: 'Other', otherMaterialType: 'Textile', volumeLiters: '3' },
    ],
    photos: [],
    pickupAddress: '',
    fulfillment: 'Drop-off',
    preferredDate: '2026-12-28',
  })
  assert.equal(result.valid, true)
  assert.equal(result.value.materials[1].otherMaterialType, 'Textile')
  assert.equal(result.value.materials[0].volumeLiters, 12.5)
})

test('recyclables validation rejects invalid preferred dates', () => {
  const result = validateRecyclablesRequest({
    contactNumber: '09171234567',
    materials: [{ materialType: 'Plastic', volumeLiters: '12.5' }],
    photos: [],
    pickupAddress: '',
    fulfillment: 'Drop-off',
    preferredDate: '2026-02-30',
  })
  assert.equal(result.valid, false)
  assert.equal(result.field, 'preferredDate')
})
