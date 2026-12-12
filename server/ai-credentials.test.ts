import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { openAiCredential, sealAiCredential } from './ai-credentials.js';

const key = Buffer.alloc(32, 57).toString('base64');
const otherKey = Buffer.alloc(32, 58).toString('base64');

test('AI credentials: provider-bound authenticated encryption, fresh nonces and safe configuration failure', () => {
  const savedDedicated = process.env.AI_CREDENTIAL_ENCRYPTION_KEY;
  const savedPayment = process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY;
  try {
    delete process.env.AI_CREDENTIAL_ENCRYPTION_KEY;
    process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY = key;
    const first = sealAiCredential('openai', 'synthetic-opaque-provider-key');
    const second = sealAiCredential('openai', 'synthetic-opaque-provider-key');
    assert.notEqual(first, second);
    assert.equal(openAiCredential('openai', first), 'synthetic-opaque-provider-key');
    assert.throws(() => openAiCredential('gemini', first), /authentication failed/);
    process.env.AI_CREDENTIAL_ENCRYPTION_KEY = otherKey;
    assert.throws(() => openAiCredential('openai', first), /authentication failed/);
    const dedicated = sealAiCredential('gemini', 'synthetic-dedicated-provider-key');
    assert.equal(openAiCredential('gemini', dedicated), 'synthetic-dedicated-provider-key');
    delete process.env.AI_CREDENTIAL_ENCRYPTION_KEY;
    delete process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY;
    assert.throws(() => sealAiCredential('gemini', 'synthetic-provider-key'), /require a 32-byte/);
  } finally {
    for (const [name, value] of Object.entries({ AI_CREDENTIAL_ENCRYPTION_KEY: savedDedicated, PAYMENT_CREDENTIAL_ENCRYPTION_KEY: savedPayment })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test('isolated PostgreSQL: guarded startup migrates both AI keys, transaction rollback preserves the previous writer, settings and rotation survive restart', async () => {
  const names = ['DATABASE_URL', 'SUPABASE_DB_URL', 'NODE_ENV', 'AI_CREDENTIAL_ENCRYPTION_KEY', 'PAYMENT_CREDENTIAL_ENCRYPTION_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'AI_PROVIDER'] as const;
  const env = Object.fromEntries(names.map(name => [name, process.env[name]]));
  for (const name of names) delete process.env[name];
  const pg = await PGlite.create();
  try {
    await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    const migrate = async (name: string) => pg.exec((await readFile(new URL('../migrations/' + name, import.meta.url), 'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
    assert.ok(pg);
    for (const name of ['001_initial_schema.sql', '003_advertisements_schema.sql', '004_runtime_storage.sql', '008_ai_provider_secrets.sql',
      '009_superadmin_provider_config_secrets.sql', '012_admin_share_percentage.sql', '014_top15_candidate_reservations.sql',
      '015_financial_terms_and_cases.sql', '016_unipay_terms_consent.sql', '017_bog_payment_checkout.sql', '018_payment_credentials_secret_name.sql',
      '019_deployment_writer_fence.sql']) {
      await migrate(name);
    }
    const fixture = {selectedProvider:'openai', verifiedAt:'2026-01-02T00:00:00Z', geminiModel:'fixture-g', openaiModel:'fixture-o',
      geminiApiKey:'plain-fixture-gemini', openAiApiKey:'plain-fixture-openai', preservedTag:'future-metadata'};
    const read = async () => (await pg.query<{secret_value: Record<string, unknown>}>("SELECT secret_value FROM server_secrets WHERE secret_name='ai_provider'")).rows[0]?.secret_value;
    await pg.query("INSERT INTO public.server_secrets(secret_name, secret_value) VALUES ('ai_provider',$1::jsonb)", [JSON.stringify(fixture)]);
    const { StorageService } = await import('./storage.js');
    process.env.NODE_ENV = 'production';
    process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY = key;
    const pool = {
      connect: async () => ({
        query: async (sql: string, args?: unknown[]) => {
          const result = await pg.query(sql,args);
          return { ...result, rowCount: result.affectedRows ?? result.rows.length };
        },
        release() {},
      }),
    };
    function service() {
      const storage = new StorageService();
      Object.assign(storage, {pool});
      return storage;
    }
    const rejected = service();
    await assert.rejects(
      rejected.initializeDeployment(() => rejected.loadAiProviderSettings(), async () => { throw new Error('fixture readiness failure'); }),
      /fixture readiness failure/,
    );
    assert.deepEqual(await read(), fixture, 'failed deployment cannot leave migrated credentials on an old live server');
    const first = service();
    const settings = await first.initializeDeployment(() => first.loadAiProviderSettings());
    assert.deepEqual(settings, {selectedProvider:'openai', verifiedAt:fixture.verifiedAt, geminiModel:'fixture-g', openaiModel:'fixture-o',
      geminiApiKey:fixture.geminiApiKey, openAiApiKey:fixture.openAiApiKey});
    const migrated = await read();
    assert.ok(migrated);
    assert.equal(migrated.preservedTag, fixture.preservedTag);
    assert.equal(migrated.geminiApiKey, undefined);
    assert.equal(migrated.openAiApiKey, undefined);
    assert.doesNotMatch(JSON.stringify(migrated), /plain-fixture/);
    assert.equal(openAiCredential('gemini', migrated.geminiCredential), fixture.geminiApiKey);
    assert.equal(openAiCredential('openai', migrated.openaiCredential), fixture.openAiApiKey);
    await first.saveAiProviderKey('openai', 'updated-fixture-openai');
    await first.saveAiProviderSelection('openai', '2026-02-02T00:00:00Z', 'new-fixture-model');
    const updated = await read();
    const second = service();
    const restarted = await second.initializeDeployment(() => second.loadAiProviderSettings());
    assert.equal(restarted.geminiApiKey, fixture.geminiApiKey);
    assert.equal(restarted.openAiApiKey, 'updated-fixture-openai');
    assert.equal(restarted.openaiModel, 'new-fixture-model');
    assert.deepEqual(await read(), updated, 'already encrypted rows are not rewritten');
    await second.saveAiProviderSettings({ ...restarted, openAiApiKey: 'settings-fixture-openai' });
    assert.doesNotMatch(JSON.stringify(await read()), /fixture-openai|plain-fixture/);
    assert.equal((await second.loadAiProviderSettings()).openAiApiKey, 'settings-fixture-openai');
    process.env.AI_CREDENTIAL_ENCRYPTION_KEY = otherKey;
    process.env.OPENAI_API_KEY = 'untrusted-fallback-on-integrity-failure';
    const third = service();
    await assert.rejects(third.initializeDeployment(() => third.loadAiProviderSettings()), /authentication failed/);
  } finally {
    await pg.close();
    for (const name of names) {
      const value = env[name];
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});
