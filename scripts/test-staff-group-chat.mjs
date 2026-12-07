import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
process.env.NODE_ENV = 'test';
for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(key)) delete process.env[key];
const [{ default: express }, { apiRouter }, { db }, { storage }, { durableApiResponses }] = await Promise.all([
  import('express'), import('../.audit-build/routes.js'), import('../.audit-build/db.js'),
  import('../.audit-build/storage.js'), import('../.audit-build/deployment-lifecycle.js'),
]);
const pg = await PGlite.create();
let tail = Promise.resolve(), failInsert = false, failRetentionUpdate = false, snapshots = 0;
async function connect() {
  const previous = tail; let release; tail = new Promise(resolve => { release = resolve; }); await previous;
  return { query: async (sql, args) => {
    if (failInsert && sql.includes('INSERT INTO masterboy_staff.messages')) throw Error('isolated failed write');
    if (failRetentionUpdate && sql.includes('UPDATE masterboy_staff.retention SET')) throw Error('isolated cleanup failure');
    const result = await pg.query(sql, args);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  }, release };
}
const pool = { connect, query: async (sql, args) => { const client = await connect(); try { return await client.query(sql, args); } finally { client.release(); } } };
storage.pool = pool;
db.users.clear(); db.sessions.clear();
const people = [
  { id: 'super-private-id', phone: '+995555000001', roles: ['SUPER_ADMIN'] },
  { id: 'admin-private-id', phone: '+995555000002', roles: ['ADMIN'] },
  { id: 'other-private-id', phone: '+995555000003', roles: ['ADMIN'] },
  { id: 'craft-private-id', phone: '+995555000004', roles: ['CRAFTSMAN'] },
  { id: 'partner-private-id', phone: '+995555000005', roles: ['AD_PARTNER'] },
];
let server, origin;
async function request(user, method = 'GET', payload, query = '') {
  const response = await fetch(origin + '/admin/staff-chat' + query, { method, headers: {
    ...(user ? { Authorization: 'Bearer session-' + user } : {}), 'Content-Type': 'application/json',
    'X-Role': 'SUPER_ADMIN',
  }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
  return { status: response.status, headers: response.headers, data: await response.json() };
}
const post = (user, body, requestId = randomUUID(), extras = {}) => request(user, 'POST', { body, requestId, ...extras });
const pass = text => console.log('PASS: ' + text);
try {
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql', import.meta.url), 'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
  for (const file of ['003_advertisements_schema.sql', '004_runtime_storage.sql', '008_ai_provider_secrets.sql', '009_superadmin_provider_config_secrets.sql', '011_hard_delete_craftsmen_and_reconcile_top15.sql', '012_admin_share_percentage.sql', '014_top15_candidate_reservations.sql', '015_financial_terms_and_cases.sql', '016_unipay_terms_consent.sql', '017_bog_payment_checkout.sql', '019_deployment_writer_fence.sql']) {
    await pg.exec(await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'));
  }
  for (const user of people) {
    await pg.query("INSERT INTO public.users(id,phone,password_hash,roles) VALUES($1,$2,'synthetic-test-hash',$3::user_role[])", [user.id, user.phone, '{' + user.roles.join(',') + '}']);
    db.users.set(user.id, { ...user, status: 'ACTIVE', createdAt: new Date().toISOString() });
    db.sessions.set('session-' + user.id, { userId: user.id, createdAt: Date.now() });
  }
  const originalUsers = JSON.stringify((await pg.query('SELECT * FROM public.users ORDER BY id')).rows);
  await pg.exec(await readFile(new URL('../migrations/20261129092233_staff_group_chat.sql', import.meta.url), 'utf8'));
  await pg.exec(await readFile(new URL('../migrations/20261129094725_staff_chat_three_day_cleanup.sql', import.meta.url), 'utf8'));
  await pg.exec(await readFile(new URL('../migrations/20261207110500_staff_cabinet_last_seen.sql', import.meta.url), 'utf8'));
  assert.equal(JSON.stringify((await pg.query('SELECT * FROM public.users ORDER BY id')).rows), originalUsers);
  const codes = (await pg.query('SELECT * FROM masterboy_staff.aliases')).rows;
  assert.equal(codes.length, 2); codes.forEach(row => assert.match(row.code, /^\d{6}$/));
  assert.equal(new Set(codes.map(row => row.code)).size, 2);
  const adminCode = codes.find(row => row.user_id === people[1].id).code;
  pass('existing administrators get unique numeric aliases without changing user rows');
  const app = express(); app.use(express.json());
  app.use(durableApiResponses({ assertWriter: async () => {}, persist: async () => { snapshots++; }, isDraining: () => false, onPersistenceFailure: error => { throw error; } }));
  app.use('/api/v1', apiRouter); server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}/api/v1`;
  for (const user of [null, people[3].id, people[4].id]) {
    assert.equal((await request(user)).status, user ? 403 : 401);
    assert.equal((await post(user, 'forbidden')).status, user ? 403 : 401);
  }
  snapshots = 0;
  const empty = await request(people[1].id); assert.equal(empty.status, 200);
  assert.equal(empty.data.selfName, adminCode); assert.deepEqual(empty.data.messages, []);
  assert.equal(empty.headers.get('cache-control'), 'no-store');
  const firstKey = randomUUID();
  const first = await post(people[1].id, '<script>untrusted text</script>', firstKey, { senderName: 'Master boy', userId: people[0].id, roles: ['SUPER_ADMIN'] });
  assert.equal(first.status, 201); assert.equal(first.data.senderName, adminCode);
  assert.deepEqual(Object.keys(first.data).sort(), ['body', 'createdAt', 'cycle', 'id', 'resetAt', 'senderName', 'serverNow']);
  assert.equal((await post(people[1].id, '<script>untrusted text</script>', firstKey)).data.id, first.data.id);
  assert.equal((await post(people[1].id, 'changed body', firstKey)).status, 409);
  const master = await post(people[0].id, 'Welcome'); assert.equal(master.data.senderName, 'Master boy');
  const shared = await request(people[2].id); assert.equal(shared.data.messages.length, 2);
  const serialized = JSON.stringify(shared.data);
  people.forEach(user => { assert.ok(!serialized.includes(user.phone)); assert.ok(!serialized.includes(user.id)); });
  assert.equal(snapshots, 0);
  pass('shared room, server-owned names, no phone/user-ID metadata, role isolation, no-store, idempotency and no runtime snapshot');
  const presence = (user, viewId, visible, extras = {}) => request(user, 'POST', { viewId, visible, ...extras }, '/presence');
  const viewA = randomUUID(), viewB = randomUUID();
  const superBefore = (await request(people[0].id)).data;
  assert.equal(superBefore.administrators.length, 2);
  assert.deepEqual(Object.keys(superBefore.administrators[0]).sort(), ['code', 'lastCabinetAt', 'online', 'phone']);
  assert.ok(superBefore.administrators.every(admin => admin.online === false));
  assert.ok(superBefore.administrators.every(admin => admin.lastCabinetAt === null));
  assert.equal('administrators' in (await request(people[1].id)).data, false);
  for (const user of [null, people[3].id, people[4].id]) assert.equal((await presence(user, viewA, true)).status, user ? 403 : 401);
  assert.equal((await presence(people[1].id, 'bad-view', true)).status, 400);
  assert.equal((await presence(people[1].id, viewA, 'true')).status, 400);
  assert.equal(snapshots, 0);
  assert.equal((await presence(people[1].id, viewA, true, { userId: people[2].id, code: 'Master boy' })).status, 200);
  let roster = (await request(people[0].id)).data.administrators;
  assert.equal(roster.find(admin => admin.code === adminCode).phone, people[1].phone);
  assert.equal(roster.find(admin => admin.code === adminCode).online, true);
  assert.equal(roster.find(admin => admin.phone === people[2].phone).online, false);
  assert.equal(roster.find(admin => admin.phone === people[2].phone).lastCabinetAt, null);
  const lastCabinetAt = roster.find(admin => admin.code === adminCode).lastCabinetAt;
  assert.ok(lastCabinetAt && Math.abs(Date.now() - new Date(lastCabinetAt).getTime()) < 10_000);
  const privateStaffPage = JSON.stringify((await request(people[2].id)).data);
  people.forEach(person => assert.ok(!privateStaffPage.includes(person.phone)));
  assert.ok(!privateStaffPage.includes('administrators'));
  await presence(people[1].id, viewB, true);
  await presence(people[1].id, viewA, false);
  assert.equal((await request(people[0].id)).data.administrators.find(admin => admin.code === adminCode).online, true);
  await presence(people[1].id, viewB, false);
  const afterHide = (await request(people[0].id)).data.administrators.find(admin => admin.code === adminCode);
  assert.equal(afterHide.online, false);
  assert.equal(afterHide.lastCabinetAt, lastCabinetAt);
  await presence(people[1].id, viewA, true);
  const savedSession = db.sessions.get('session-' + people[1].id);
  db.sessions.delete('session-' + people[1].id);
  assert.equal((await request(people[0].id)).data.administrators.find(admin => admin.code === adminCode).online, false);
  db.sessions.set('session-' + people[1].id, savedSession);
  assert.equal(snapshots, 0);
  pass('superadmin-only full phone directory, authenticated cabinet presence, no forged sender/role, per-view isolation and session revocation without snapshots');
  for (const body of ['', ' ', 'x'.repeat(2001), 42]) assert.equal((await post(people[1].id, body)).status, 400);
  assert.equal((await post(people[1].id, 'ok', 'not-a-uuid')).status, 400);
  for (const query of ['?after=0', '?before=-1', '?after=1&before=2', '?after=1%20OR%201=1']) assert.equal((await request(people[1].id, 'GET', null, query)).status, 400);
  const [retryA, retryB] = await Promise.all([post(people[2].id, 'parallel', firstKey), post(people[2].id, 'parallel', firstKey)]);
  assert.equal(retryA.data.id, retryB.data.id);
  failInsert = true; assert.equal((await post(people[1].id, 'failed')).status, 503); failInsert = false;
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n, 3);
  pass('validation, simultaneous retry and storage-failure rollback');
  const siteHeartbeat = (id, device, site = 'same-origin') => fetch(origin + '/public/site-presence', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site },
    body: JSON.stringify({ id, device }),
  });
  const liveSessions = user => fetch(origin + '/admin/site-presence', {
    headers: user ? { Authorization: 'Bearer session-' + user } : {},
  });
  snapshots = 0;
  const phone = randomUUID(), desktop = randomUUID();
  assert.equal((await siteHeartbeat('not-a-uuid', 'desktop')).status, 400);
  assert.equal((await siteHeartbeat(randomUUID(), 'other')).status, 400);
  assert.equal((await siteHeartbeat(randomUUID(), 'mobile', 'cross-site')).status, 403);
  assert.equal((await siteHeartbeat(phone, 'mobile')).status, 204);
  assert.equal((await siteHeartbeat(phone.toUpperCase(), 'mobile')).status, 204);
  assert.equal((await siteHeartbeat(desktop, 'desktop')).status, 204);
  assert.equal((await liveSessions()).status, 401);
  assert.equal((await liveSessions(people[1].id)).status, 403);
  const metrics = await liveSessions(people[0].id);
  assert.equal(metrics.status, 200);
  assert.equal(metrics.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await metrics.json(), { total: 2, mobile: 1, desktop: 1 });
  assert.equal(snapshots, 0);
  pass('anonymous session counting, deduplication, input validation, superadmin-only aggregates and no runtime writes');
  await pg.query("INSERT INTO masterboy_staff.messages(sender_name,request_id,body) SELECT $1,md5(n::text)::uuid,'history ' || n FROM generate_series(1,120) n", [adminCode]);
  const latest = (await request(people[1].id)).data; assert.equal(latest.messages.length, 50); assert.equal(latest.hasMore, true);
  const older = (await request(people[1].id, 'GET', null, '?before=' + latest.messages[0].id)).data;
  assert.equal(older.messages.length, 50); assert.ok(BigInt(older.messages.at(-1).id) < BigInt(latest.messages[0].id));
  const forward = (await request(people[1].id, 'GET', null, '?after=' + first.data.id)).data;
  assert.equal(forward.messages.length, 50); assert.equal(forward.hasMore, true);
  assert.ok(forward.messages.every(item => BigInt(item.id) > BigInt(first.data.id)));
  pass('bounded, ordered older and incremental history without pagination overlap');
  await pg.query("INSERT INTO public.users(id,phone,password_hash,roles) VALUES('new-admin','+995555000006','synthetic',ARRAY['ADMIN']::user_role[])");
  const nextCode = (await pg.query("SELECT code FROM masterboy_staff.aliases WHERE user_id='new-admin'")).rows[0].code;
  assert.match(nextCode, /^\d{6}$/); assert.notEqual(nextCode, adminCode);
  await pg.query("UPDATE public.users SET phone='+995555000007' WHERE id='new-admin'");
  assert.equal((await pg.query("SELECT code FROM masterboy_staff.aliases WHERE user_id='new-admin'")).rows[0].code, nextCode);
  assert.equal((await request(people[0].id)).data.administrators.find(admin => admin.code === nextCode).phone, '+995555000007');
  db.users.get(people[2].id).status = 'BLOCKED';
  await pg.query("UPDATE public.users SET status='BLOCKED' WHERE id=$1", [people[2].id]);
  assert.equal((await request(people[0].id)).data.administrators.find(admin => admin.phone === people[2].phone).online, false);
  assert.equal((await request(people[2].id)).status, 403); assert.equal((await post(people[2].id, 'blocked')).status, 403);
  // Also fail closed when persisted roles/status change before in-memory state catches up.
  await pg.query("UPDATE public.users SET status='BLOCKED' WHERE id=$1", [people[1].id]);
  assert.equal((await request(people[1].id)).status, 403); assert.equal((await post(people[1].id, 'blocked')).status, 403);
  await pg.query('DELETE FROM public.users WHERE id=$1', [people[1].id]);
  assert.equal((await pg.query('SELECT user_id FROM masterboy_staff.aliases WHERE code=$1', [adminCode])).rows[0].user_id, null);
  assert.equal((await pg.query('SELECT user_id FROM masterboy_staff.cabinet_last_seen WHERE user_id=$1', [people[1].id])).rows.length, 0);
  assert.equal((await request(people[1].id)).status, 403);
  assert.ok(!(await request(people[0].id)).data.administrators.some(admin => admin.code === adminCode));
  assert.equal((await request(people[0].id)).data.messages.length, 50);
  await pg.query("INSERT INTO public.users(id,phone,password_hash,roles) VALUES('replacement-admin',$1,'synthetic',ARRAY['ADMIN']::user_role[])", [people[1].phone]);
  assert.notEqual((await pg.query("SELECT code FROM masterboy_staff.aliases WHERE user_id='replacement-admin'")).rows[0].code, adminCode);
  pass('new-admin automatic code, stable code after phone change, blocked/deleted access revoked, phone reusable and old code not reused');
  for (const role of ['anon', 'authenticated']) {
    await pg.exec(`SET ROLE ${role}`);
    await assert.rejects(pg.query('SELECT * FROM masterboy_staff.messages'), /permission denied/);
    await assert.rejects(pg.query('SELECT * FROM masterboy_staff.cabinet_last_seen'), /permission denied/);
    await pg.exec('RESET ROLE');
  }
  await pg.exec('SET ROLE masterboy_app');
  assert.ok((await pg.query('SELECT id FROM masterboy_staff.messages LIMIT 1')).rows.length);
  assert.equal((await pg.query("SELECT has_table_privilege(current_user,'masterboy_staff.messages','DELETE') AS cleanup_allowed")).rows[0].cleanup_allowed, true);
  await pg.query("DELETE FROM public.users WHERE id='new-admin'");
  assert.equal((await pg.query('SELECT user_id FROM masterboy_staff.aliases WHERE code=$1', [nextCode])).rows[0].user_id, null);
  await pg.exec('RESET ROLE');
  await pg.exec("UPDATE masterboy_deploy.writer_control SET enforced=true,writer_token='11111111-1111-4111-8111-111111111111'; SET ROLE masterboy_app");
  await assert.rejects(pg.query("INSERT INTO masterboy_staff.messages(sender_name,request_id,body) VALUES('Master boy',$1,'retired writer')", [randomUUID()]), /DEPLOYMENT_WRITER_RETIRED/);
  await pg.exec("RESET ROLE; UPDATE masterboy_deploy.writer_control SET enforced=false");
  // HTTP burst protection is scoped to the sender, not the shared room.
  let last;
  for (let n = 0; n < 31; n++) last = await post(people[0].id, 'bounded burst');
  assert.equal(last.status, 429);
  pass('private schema, RLS/backend permissions, deletion cascade, deployment writer fence and per-user send throttling');

  const usersBeforeCleanup = JSON.stringify((await pg.query('SELECT * FROM public.users ORDER BY id')).rows);
  const aliasesBeforeCleanup = JSON.stringify((await pg.query('SELECT * FROM masterboy_staff.aliases ORDER BY code')).rows);
  const initialWindow = await storage.cleanupStaffChat();
  const countBeforeCleanup = (await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n;
  assert.ok(countBeforeCleanup > 0);
  assert.equal((await storage.cleanupStaffChat()).cycle, initialWindow.cycle);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n, countBeforeCleanup);
  await pg.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '1 second'");
  failRetentionUpdate = true;
  await assert.rejects(storage.cleanupStaffChat(), /isolated cleanup failure/);
  failRetentionUpdate = false;
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n, countBeforeCleanup);
  assert.equal(String((await pg.query('SELECT cycle FROM masterboy_staff.retention')).rows[0].cycle), initialWindow.cycle);
  const cleared = await storage.cleanupStaffChat();
  assert.equal(BigInt(cleared.cycle), BigInt(initialWindow.cycle) + 1n);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n, 0);
  assert.equal(JSON.stringify((await pg.query('SELECT * FROM public.users ORDER BY id')).rows), usersBeforeCleanup);
  assert.equal(JSON.stringify((await pg.query('SELECT * FROM masterboy_staff.aliases ORDER BY code')).rows), aliasesBeforeCleanup);
  assert.ok(Date.parse(cleared.resetAt) - Date.parse(cleared.serverNow) > 71 * 3600000);
  assert.equal((await storage.cleanupStaffChat()).resetAt, cleared.resetAt);
  const afterClear = await storage.writeStaffChat(people[0].id, 'new cycle', randomUUID());
  assert.equal(afterClear.cycle, cleared.cycle);
  await pg.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '145 hours'");
  const caughtUp = await storage.cleanupStaffChat();
  assert.equal(BigInt(caughtUp.cycle), BigInt(cleared.cycle) + 3n);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM masterboy_staff.messages')).rows[0].n, 0);
  assert.ok(Date.parse(caughtUp.resetAt) - Date.parse(caughtUp.serverNow) > 70 * 3600000);
  pass('full-room hard deletion, stable 72-hour schedule, no alias/account changes, no early clearing and catch-up after downtime');

  await storage.writeStaffChat(people[0].id, 'old window', randomUUID());
  await pg.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '1 second'");
  const readCleared = await request(people[0].id);
  assert.equal(readCleared.status, 200); assert.deepEqual(readCleared.data.messages, []);
  assert.ok(BigInt(readCleared.data.cycle) > BigInt(caughtUp.cycle));
  await storage.writeStaffChat(people[0].id, 'before write cleanup', randomUUID());
  await pg.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '1 second'");
  const newMessage = await storage.writeStaffChat(people[0].id, 'after write cleanup', randomUUID());
  const remaining = (await request(people[0].id)).data.messages;
  assert.equal(remaining.length, 1); assert.equal(remaining[0].id, newMessage.id);
  assert.equal(remaining[0].body, 'after write cleanup');
  await pg.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '1 second'");
  await Promise.all([storage.cleanupStaffChat(), storage.writeStaffChat(people[0].id, 'concurrent new cycle', randomUUID())]);
  assert.equal((await request(people[0].id)).data.messages.length, 1);
  for (const role of ['anon', 'authenticated']) {
    await pg.exec(`SET ROLE ${role}`);
    await assert.rejects(pg.query('SELECT * FROM masterboy_staff.retention'), /permission denied/);
    await pg.exec('RESET ROLE');
  }
  await pg.exec("UPDATE masterboy_deploy.writer_control SET enforced=true,writer_token='11111111-1111-4111-8111-111111111111'; SET ROLE masterboy_app");
  await assert.rejects(pg.query('DELETE FROM masterboy_staff.messages'), /DEPLOYMENT_WRITER_RETIRED/);
  await assert.rejects(pg.query('UPDATE masterboy_staff.retention SET cycle=cycle+1'), /DEPLOYMENT_WRITER_RETIRED/);
  await pg.exec('RESET ROLE');
  pass('read/write expiry checks, safe concurrent send/cleanup, private schedule and fenced deletion');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await pg.close();
}
