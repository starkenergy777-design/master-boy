import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startStaffChatRetention } from './staff-chat-retention.js';
import { acceptStaffChatWindow } from '../src/staffChatRetention.js';

const window = (cycle = '1', remaining = 259200000) => ({
  cycle, serverNow: new Date(0).toISOString(), resetAt: new Date(remaining).toISOString(),
});
test('cleanup starts without chat visitors, schedules the boundary, and stops/drains safely', async () => {
  let calls = 0, delay = 0, cancelled = false;
  let callback = () => {};
  const worker = startStaffChatRetention(async () => { calls++; return window('1', calls === 1 ? 259200000 : 120); }, {
    schedule: (next, milliseconds) => { callback = next; delay = milliseconds; return { unref() {} } as ReturnType<typeof setTimeout>; },
    cancel: () => { cancelled = true; },
  });
  await worker.done(); assert.equal(calls, 1); assert.equal(delay, 60000);
  callback(); await worker.done(); assert.equal(calls, 2); assert.equal(delay, 120);
  worker.stop(); assert.equal(cancelled, true);
  callback(); await worker.done(); assert.equal(calls, 2);
});
test('temporary cleanup failure retries without logging message data', async () => {
  const warn = console.warn; const warnings: unknown[][] = []; let delay = 0;
  console.warn = (...args) => { warnings.push(args); };
  try {
    const worker = startStaffChatRetention(async () => { throw Error('sensitive fixture body'); }, {
      schedule: (_next, milliseconds) => { delay = milliseconds; return { unref() {} } as ReturnType<typeof setTimeout>; }, cancel: () => {},
    });
    await worker.done(); worker.stop(); assert.equal(delay, 60000);
    assert.ok(!JSON.stringify(warnings).includes('sensitive fixture body'));
  } finally { console.warn = warn; }
});
test('the open client discards expired and delayed responses without extending their deadline', () => {
  const initial = acceptStaffChatWindow(null, window(), 1000)!;
  assert.equal(initial.deadline, 259201000);
  const delayed = acceptStaffChatWindow(initial, window(), 2000)!;
  assert.equal(delayed.deadline, initial.deadline);
  assert.equal(acceptStaffChatWindow(initial, window(), initial.deadline), null);
  const next = acceptStaffChatWindow(initial, window('2'), initial.deadline)!;
  assert.equal(next.cycle, '2');
  assert.equal(acceptStaffChatWindow(next, window('1'), initial.deadline), null);
  assert.equal(acceptStaffChatWindow(null, window('1', 0), 10), null);
  assert.equal(acceptStaffChatWindow(null, { cycle: 'x', resetAt: '', serverNow: '' }, 10), null);
});
