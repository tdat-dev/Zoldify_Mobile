import assert from 'node:assert/strict';
import test from 'node:test';

import { isMaintenanceEnabled } from '../maintenance.ts';

test('isMaintenanceEnabled only returns true for exact string "true"', () => {
  assert.equal(isMaintenanceEnabled(undefined), false);
  assert.equal(isMaintenanceEnabled({}), false);
  assert.equal(isMaintenanceEnabled({ maintenance_mode: 'false' }), false);
  assert.equal(isMaintenanceEnabled({ maintenance_mode: '' }), false);
  assert.equal(isMaintenanceEnabled({ maintenance_mode: 'true' }), true);
});
