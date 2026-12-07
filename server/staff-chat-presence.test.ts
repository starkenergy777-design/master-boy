import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StaffCabinetPresence, STAFF_CABINET_PRESENCE_TTL_MS } from './staff-chat-presence.js';

test('saved sessions alone are offline; cabinet heartbeat expires and cannot survive revocation', () => {
  const presence = new StaffCabinetPresence();
  const sessions = new Map([['token', { userId: 'admin', createdAt: 0 }]]);
  assert.equal(presence.onlineUsers(sessions, 1e9, 1000).size, 0);
  presence.update('token', 'view', true, 1000);
  assert.equal(presence.onlineUsers(sessions, 1e9, 1000).has('admin'), true);
  assert.equal(presence.onlineUsers(sessions, 1e9, 1000 + STAFF_CABINET_PRESENCE_TTL_MS).size, 0);
  presence.update('token', 'view', true, 50000);
  sessions.delete('token');
  assert.equal(presence.onlineUsers(sessions, 1e9, 50001).size, 0);
});
test('closing one view or one device does not hide another active cabinet', () => {
  const presence = new StaffCabinetPresence();
  const sessions = new Map([['one', { userId: 'admin', createdAt: 0 }], ['two', { userId: 'admin', createdAt: 0 }]]);
  presence.update('one', 'a', true, 1); presence.update('one', 'b', true, 1);
  presence.update('one', 'a', false, 2);
  assert.equal(presence.onlineUsers(sessions, 1e9, 2).has('admin'), true);
  presence.update('two', 'c', true, 3); presence.update('one', 'b', false, 3);
  assert.equal(presence.onlineUsers(sessions, 1e9, 3).has('admin'), true);
  sessions.delete('two');
  assert.equal(presence.onlineUsers(sessions, 1e9, 4).size, 0);
});
test('expired authentication never counts as online and tracked views are bounded', () => {
  const presence = new StaffCabinetPresence();
  const sessions = new Map([['token', { userId: 'admin', createdAt: 0 }]]);
  for (let n = 0; n < 17; n++) presence.update('token', String(n), true, n);
  // The oldest view is evicted, so only the final sixteen can keep this session online.
  for (let n = 1; n < 17; n++) presence.update('token', String(n), false, 20);
  assert.equal(presence.onlineUsers(sessions, 1e9, 20).size, 0);
  presence.update('token', 'valid-view', true, 1000);
  assert.equal(presence.onlineUsers(sessions, 999, 1000).size, 0);
});

test('site presence counts browser sessions, not pings, and expires stale sessions', async () => {
  const { SitePresence } = await import('./site-presence.js');
  const site = new SitePresence();
  assert.deepEqual(site.count(0), { total: 0, mobile: 0, desktop: 0 });
  site.touch('phone', 'mobile', 1);
  site.touch('laptop', 'desktop', 2);
  site.touch('phone', 'mobile', 20_000);
  assert.deepEqual(site.count(20_001), { total: 2, mobile: 1, desktop: 1 });
  assert.deepEqual(site.count(60_002), { total: 1, mobile: 1, desktop: 0 });
  assert.deepEqual(site.count(80_000), { total: 0, mobile: 0, desktop: 0 });
});
