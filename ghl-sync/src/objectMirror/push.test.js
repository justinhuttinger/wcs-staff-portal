const test = require('node:test');
const assert = require('node:assert');

process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test';
const { planAction } = require('./push');

test('planAction: create, update, delete, drop', () => {
  assert.equal(planAction({}), 'create');
  assert.equal(planAction({ ghl_record_id: 'r1' }), 'update');
  assert.equal(planAction({ delete_requested: true, ghl_record_id: 'r1' }), 'delete');
  assert.equal(planAction({ delete_requested: true }), 'drop');
});

test('isStaleContact: deleted, merged or other-club contact', () => {
  const { isStaleContact } = require('./push');
  assert.equal(isStaleContact({ status: 422, data: { message: "Record with id : 'x' does not exist or has been deleted" } }), true);
  assert.equal(isStaleContact({ status: 422, data: { message: 'Location ID mismatch between records' } }), true);
  assert.equal(isStaleContact({ status: 422, data: { message: 'association already exists' } }), false);
  assert.equal(isStaleContact({ status: 201, data: {} }), false);
});
