import {createExternalBannerStore} from './external-banner.js';
import {createOperationSwitchStore} from './operation-switches.js';
import {assertNicknameAvailable,isCraftsmanNickname} from './craftsman-nicknames.js';
import {assertRegistrationTariff} from './registration-tariffs.js';
import {bindRegistrationReferral} from './referrals.js';
import {reserveSmsBudget,type SmsSpend} from './sms-budget.js';
import { additionalProfessionListing, hasAdditionalProfessionTable, ADDITIONAL_PROFESSION_PRICE_MINOR } from './additional-professions.js';
import type { SmsSettings } from './registration-sms.js';
import {listRestaurantDishes} from './restaurants/catalog.js';
import {MemoryPublicChatDeviceStore,SqlPublicChatDeviceStore} from './public-chat-policy.js';
import { Pool, PoolClient } from 'pg';
import { Advertisement, AdminAuditLog, AiReport, ChatMessage, City, Craftsman, CraftsmanDraft, CraftsmanListing, ListingPrice, Profession, ProviderConfig, RecipientAccount, MerchantDisclosure, ConfigLock, Top15Membership, Top15Price, Top15Reservation, User } from './types.js';
import { sortProfessionsByDemand } from './professionOrder.js';
import { decryptPaymentCredentials, encryptPaymentCredentials, PaymentCredentialKeyError, separatePaymentCredentials } from './payment-credentials.js';
import { AI_CREDENTIAL_FIELDS, sealAiCredential, upgradeAiCredentialRow } from './ai-credentials.js';
import type { PaymentIntent } from './types.js';
import {AGENT_RULE_ROLES, DEFAULT_AGENT_RULES, normalizeAgentRoleRules} from './agent-rules.js';
import type {AgentRuleRole, AgentRoleRules} from './agent-rules.js';
import { DeploymentWriter } from './deployment-safety.js';
import { cleanupStaffChat, readStaffChat, recordStaffCabinetVisit, writeStaffChat, readJarvisConversation, writeJarvisReply } from './staff-chat.js';
import type {JarvisInvocation} from './staff-chat.js';
import { assertTop15Capacity, claimPaidOffer, completeOfferUse, lockTop15Category, Top15OfferError } from './top15-offers.js';

export type AiProvider = 'gemini' | 'openai';

export interface AiProviderSettings {
  selectedProvider: AiProvider | null;
  geminiApiKey: string | null;
  openAiApiKey: string | null;
  verifiedAt: string | null;
  geminiModel: string;
  openaiModel: string;
}

export interface SuperAdminAgentMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface SuperAdminAgentSettings {
  enabled: boolean;
  rules: string;
  messages: SuperAdminAgentMessage[];
}

const SUPERADMIN_AGENT_MESSAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeSuperAdminAgentSettings(value: any): SuperAdminAgentSettings {
  const cutoff = Date.now() - SUPERADMIN_AGENT_MESSAGE_RETENTION_MS;
  const messages = Array.isArray(value?.messages)
    ? value.messages
        .filter((message: any) => {
          if ((message?.role !== 'user' && message?.role !== 'assistant') || typeof message?.content !== 'string') return false;
          const createdAt = typeof message.createdAt === 'string' ? Date.parse(message.createdAt) : NaN;
          return Number.isFinite(createdAt) && createdAt >= cutoff;
        })
        .slice(-50)
        .map((message: any) => ({
          role: message.role as 'user' | 'assistant',
          content: message.content.slice(0, message.role === 'assistant' ? 16000 : 5000),
          createdAt: message.createdAt as string,
        }))
    : [];
  return {
    enabled: value?.enabled === true,
    rules: typeof value?.rules === 'string' ? value.rules.slice(0, 6000) : '',
    messages,
  };
}

export interface SuperAdminPersistedConfig {
  listingPrice: ListingPrice;
  top15Prices: Record<string, Top15Price>;
  advertisements: Advertisement[];
  providerConfig: ProviderConfig;
  recipientAccount: RecipientAccount;
  merchantDisclosure: MerchantDisclosure;
  configLock: ConfigLock;
  bootstrap: { phone: string; password: string; enabled: boolean; invalidated: boolean; completedAt: string | null };
  backendConfig: { baseUrl: string; issuedAt: string; signature: string };
  version: number;
  lastPersistedAt: string;
}

export interface RuntimeState {
  users: Map<string, User>; craftsmen: Map<string, Craftsman>; craftsmanDrafts: Map<string, CraftsmanDraft>;
  top15Prices: Map<string, Top15Price>; top15Reservations: Map<string, Top15Reservation>;
  top15Memberships: Map<string, Top15Membership>; paymentIntents: Map<string, any>;
  craftsmanListings: Map<string, CraftsmanListing>; advertisements: Map<string, Advertisement>;
  supportMessages: ChatMessage[]; aiReports: AiReport[]; auditLog: AdminAuditLog[];
  listingPurgeLog: Array<{ id: string; craftsmanId: string; cityId: string; professionId: string; purgedAt: string; reason: string }>;
}

const date = (value: any): string => value instanceof Date ? value.toISOString() : String(value || new Date().toISOString());
const local = (row: any) => ({ ka: row.name_ka, ru: row.name_ru, en: row.name_en });

export class StorageService {
  readonly externalBanner = createExternalBannerStore(() => process.env.NODE_ENV === 'production' ? this.db() : this.pool);
  readonly operationSwitches = createOperationSwitchStore(() =>
    process.env.NODE_ENV === 'production' ? this.db() : this.pool);
  private readonly deploymentWriter = new DeploymentWriter();
  private guardedPool: Pool | null = null;
  private pool: Pool | null = null;
  private readonly publicChatDevStore=new MemoryPublicChatDeviceStore();
  private connected = false;
  private connectionError: string | null = null;
  private healthProbeSequence = 0;
  private saveQueue: Promise<void> = Promise.resolve();
  private superAdminAgentSettings: SuperAdminAgentSettings = { enabled: false, rules: '', messages: [] };
  private agentRoleRules: AgentRoleRules = {...DEFAULT_AGENT_RULES};

  constructor() {
    const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
    if (connectionString) {
      const caCertificate = process.env.SUPABASE_DB_CA_CERT?.replace(/\\n/g, '\n').trim();
      if (process.env.NODE_ENV === 'production' && !caCertificate) {
        throw new Error('SUPABASE_DB_CA_CERT is required in production to verify the Supabase TLS certificate.');
      }

      // node-postgres lets ssl query parameters override the explicit `ssl` option.
      // Remove them so the Supabase CA below is always used for strict verification.
      const databaseUrl = new URL(connectionString);
      ['sslmode', 'sslrootcert', 'sslcert', 'sslkey'].forEach((key) => databaseUrl.searchParams.delete(key));
      this.pool = new Pool({
        connectionString: databaseUrl.toString(),
        max: Number(process.env.DB_POOL_MAX || 4),
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
        ssl: { ca: caCertificate, rejectUnauthorized: true },
        application_name: 'master-boy-api',
        // Assume the restricted backend role on every pooled connection so RLS
        // and column grants apply even when DATABASE_URL uses Supabase's postgres login.
        onConnect: async (client) => {
          if (process.env.NODE_ENV === 'production') {
            await client.query('SET ROLE masterboy_app');
          }
        },
      });
      this.pool.on('error', (e) => { this.connected = false; this.connectionError = e.message; });
    }
  }

  private db(): Pool {
    if (!this.pool) throw new Error('DATABASE_URL is required for Supabase Postgres storage.');
    if (process.env.NODE_ENV === 'production') {
      this.guardedPool ??= this.deploymentWriter.wrap(this.pool);
      return this.guardedPool;
    }
    return this.pool;
  }

  /** Restaurant extensions share the existing restricted, deployment-fenced pool. */
  extensionDatabase(): Pool { return this.db(); }
  withRuntimeWriteLock<T>(write:()=>Promise<T>):Promise<T> {
    const result=this.saveQueue.then(write);
    this.saveQueue=result.then(()=>undefined,()=>undefined);
    return result;
  }
  listRestaurantDishes(id:string) { return listRestaurantDishes(this.db(),id); }

  async claimDeploymentWriter(): Promise<void> {
    if (process.env.NODE_ENV !== 'production') return;
    if (!this.pool) throw new Error('Database required before claiming deployment writer.');
    await this.deploymentWriter.claim(this.pool);
  }

  async initializeDeployment<T>(hydrate: () => Promise<T>, beforeCommit?: () => Promise<void>): Promise<T> {
    if (process.env.NODE_ENV !== 'production') {
      const result = await hydrate();
      await beforeCommit?.();
      return result;
    }
    if (!this.pool) throw new Error('Database required before deployment initialization.');
    return this.deploymentWriter.initialize(this.pool, hydrate, beforeCommit);
  }

  async assertDeploymentWriter(): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      if (!this.pool) throw new Error('Database required.');
      await this.deploymentWriter.assertActive(this.pool);
    }
  }

  stopWriteAdmission() { this.deploymentWriter.stopAdmission(); }
  isDeploymentWriterClaimed() { return this.deploymentWriter.isClaimed(); }

  readStaffChat(userId: string, after?: string, before?: string, onlineUsers?: ReadonlySet<string>) {
    return readStaffChat(this.db(), userId, after, before, onlineUsers);
  }
  recordStaffCabinetVisit(userId: string) {
    return recordStaffCabinetVisit(this.db(), userId);
  }
  publicChatDeviceStore() {
    if(this.pool)return new SqlPublicChatDeviceStore(this.db());
    if(process.env.NODE_ENV==='production')throw new Error('Public chat durable storage unavailable.');
    return this.publicChatDevStore;
  }
  cleanupPublicChatDevices(){return this.publicChatDeviceStore().cleanup();}
  cleanupStaffChat() { return cleanupStaffChat(this.db()); }
  writeStaffChat(userId: string, body: string, requestId: string) {
    return writeStaffChat(this.db(), userId, body, requestId);
  }
  readJarvisConversation(invocation:JarvisInvocation) {return readJarvisConversation(this.db(),invocation);}
  writeJarvisReply(invocation:JarvisInvocation,body:string) {return writeJarvisReply(this.db(),invocation,body);}

  async listFinancialCases(craftsmanId?: string): Promise<any[]> {
    const result = craftsmanId
      ? await this.db().query('SELECT * FROM public.financial_cases WHERE craftsman_id=$1 ORDER BY created_at DESC LIMIT 100', [craftsmanId])
      : await this.db().query("SELECT * FROM public.financial_cases ORDER BY CASE WHEN status IN ('OPEN','REVIEWING','AWAITING_PROVIDER','APPROVED') THEN 0 ELSE 1 END, created_at DESC LIMIT 200");
    return result.rows;
  }

  // Store independent receipt evidence without reopening a settled order.
  async saveBogVerifiedRefund(intent: PaymentIntent, refundedMinor: number): Promise<NonNullable<PaymentIntent['providerCheckout']>> {
    if (!intent.providerCheckout || intent.status !== 'SUCCEEDED' || intent.providerId !== 'prov-bog' ||
        intent.currency !== 'GEL' || !intent.bankPaymentId || !Number.isSafeInteger(refundedMinor) ||
        refundedMinor <= 0 || refundedMinor > intent.amountMinor) throw new Error('Invalid verified refund.');
    const next = this.saveQueue.then(async () => {
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        const row = (await client.query(`SELECT status, provider, amount_minor, currency, provider_transaction_id, provider_checkout, craftsman_id
          FROM public.payment_intents WHERE id=$1 FOR UPDATE`, [intent.id])).rows[0];
        if (!row || row.status !== 'SUCCEEDED' || row.provider !== 'prov-bog' || row.currency !== 'GEL' ||
            Number(row.amount_minor) !== intent.amountMinor || row.provider_transaction_id !== intent.bankPaymentId ||
            row.provider_checkout?.environment !== intent.providerCheckout!.environment) throw new Error('Bank order changed.');
        const checkout = row.provider_checkout as NonNullable<PaymentIntent['providerCheckout']>;
        if ((checkout.verifiedRefundMinor ?? 0) < refundedMinor) {
          checkout.verifiedRefundMinor = refundedMinor;
          await client.query('UPDATE public.payment_intents SET provider_checkout=$2::jsonb,updated_at=now() WHERE id=$1',
            [intent.id, JSON.stringify(checkout)]);
          if (row.craftsman_id) {
            // This is evidence of an already completed bank refund, NOT an
            // instruction or approval to send another refund.
            const caseId = 'bank-refund-' + (await import('node:crypto')).createHash('sha256').update(intent.id+':'+refundedMinor).digest('hex').slice(0,48);
            await client.query(`INSERT INTO public.financial_cases(id,craftsman_id,payment_intent_id,reason,description,requested_refund_minor)
              VALUES($1,$2,$3,'OTHER',$4,0) ON CONFLICT(id) DO NOTHING`, [caseId,row.craftsman_id,intent.id,
              'BOG receipt confirms a cumulative refund of '+refundedMinor+' tetri. Already refunded by the bank; do not issue a duplicate refund. Review financial evidence.']);
          }
        }
        await client.query('COMMIT');
        return checkout;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { client.release(); }
    });
    this.saveQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  async getFinancialCase(id: string): Promise<any | null> {
    const result = await this.db().query('SELECT * FROM public.financial_cases WHERE id=$1', [id]);
    return result.rows[0] || null;
  }

  async unresolvedCaseOwners(ids:string[]) {
    const result=await this.db().query(`SELECT DISTINCT craftsman_id FROM public.financial_cases
      WHERE craftsman_id=ANY($1::text[]) AND status IN ('OPEN','REVIEWING','AWAITING_PROVIDER','APPROVED')`,[ids]);
    return new Set<string>(result.rows.map(row=>row.craftsman_id));
  }

  async createFinancialCase(input: { id: string; craftsmanId: string; paymentIntentId: string; reason: string; description: string }): Promise<any> {
    const result = await this.db().query(
      `INSERT INTO public.financial_cases(id,craftsman_id,payment_intent_id,reason,description)
       SELECT $1,id,$3,$4,$5 FROM public.craftsmen WHERE id=$2 FOR KEY SHARE RETURNING *`,
      [input.id, input.craftsmanId, input.paymentIntentId, input.reason, input.description],
    );
    if (!result.rows.length) throw new Error('CRAFTSMAN_NOT_FOUND');
    return result.rows[0];
  }

  async reviewFinancialCase(id: string, status: 'REVIEWING' | 'AWAITING_PROVIDER' | 'APPROVED' | 'DECLINED' | 'CLOSED', reason: string, approvedRefundMinor: number | null, providerRefundReference: string | null): Promise<any | null> {
    const result = await this.db().query(
      'UPDATE public.financial_cases SET status=$2, decision_reason=$3, approved_refund_minor=$4, provider_refund_reference=$5, updated_at=NOW() WHERE id=$1 RETURNING *',
      [id, status, reason, approvedRefundMinor, providerRefundReference],
    );
    return result.rows[0] || null;
  }

  async connect(): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    try {
      const result = await this.db().query('SELECT current_user AS runtime_role');
      if (process.env.NODE_ENV === 'production' && result.rows[0]?.runtime_role !== 'masterboy_app') {
        throw new Error('Production database connection must use the restricted masterboy_app role.');
      }
      this.connected = true;
      this.connectionError = null;
    }
    catch (e: any) { this.connected = false; this.connectionError = e.message; throw e; }
  }

  async loadCatalogs(): Promise<{ cities: City[]; professions: Profession[] }> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return { cities: [], professions: [] };
    const [c, p] = await Promise.all([
      this.db().query('SELECT id,name_ka,name_ru,name_en,is_active,lat,lng FROM public.cities ORDER BY display_order,id'),
      this.db().query('SELECT id,name_ka,name_ru,name_en FROM public.professions WHERE is_active=true ORDER BY display_order,id'),
    ]);
    this.connected = true;
    return {
      cities: c.rows.map((r) => ({ id:r.id, name:local(r), isActive:r.is_active, lat:Number(r.lat), lng:Number(r.lng) })),
      professions: sortProfessionsByDemand(p.rows.map((r) => ({ id:r.id, name:local(r) }))),
    };
  }

  async loadSuperAdminConfig(): Promise<SuperAdminPersistedConfig | null> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return null;
    const [c, p, secrets, paymentSecrets] = await Promise.all([
      this.db().query("SELECT id,config_locked,lock_expires_at,config_unlock_hash,recipient_bank_name,recipient_iban,recipient_tax_id,recipient_company_name,merchant_address,merchant_contact_phone,merchant_contact_email,standard_listing_price_minor,gemini_api_key_configured,bog_active,tbc_active,stripe_active,updated_at FROM public.system_config WHERE id='global_config' LIMIT 1"),
      this.db().query('SELECT * FROM public.top15_prices'),
      this.db().query("SELECT secret_value FROM public.server_secrets WHERE secret_name='provider_config' LIMIT 1"),
      this.db().query("SELECT secret_value FROM public.server_secrets WHERE secret_name='payment_credentials' LIMIT 1"),
    ]);
    const r = c.rows[0];
    if (!r) return null;
    const persistedSettings = secrets.rows[0]?.secret_value || {};
    const savedProviders = persistedSettings.providerConfig || {};
    const prices: Record<string, Top15Price> = {};
    for (const x of p.rows) prices[x.id] = { cityId:x.city_id, professionId:x.profession_id, amountMinor:Number(x.amount_minor), currency:x.currency, updatedAt:date(x.updated_at), updatedBy:x.updated_by || 'system' };
    const env = process.env;
    const aiProvider: AiProvider | null = env.AI_PROVIDER === 'openai' ? 'openai' : env.AI_PROVIDER === 'gemini' ? 'gemini' : null;
    const envPayment = [
      { id:'prov-bog', name:'საქართველოს ბანკი (Bank of Georgia Payment Manager)', apiKeyMasked:'not configured', clientId:env.BOG_MERCHANT_ID || '', secretKey:env.BOG_SECRET || '', isActive:Boolean(r.bog_active && env.BOG_SECRET) },
      { id:'prov-tbc', name:'თიბისი ბანკი (TBC Bank Checkout / Pay)', apiKeyMasked:'not configured', clientId:env.TBC_CLIENT_ID || '', secretKey:env.TBC_CLIENT_SECRET || '', isActive:Boolean(r.tbc_active && env.TBC_CLIENT_SECRET) },
      { id:'prov-stripe', name:'Stripe (საგადახდო სისტემა / Card Payments)', apiKeyMasked:'not configured', apiKey:env.STRIPE_PUBLISHABLE_KEY || '', secretKey:env.STRIPE_SECRET_KEY || '', webhookSecret:env.STRIPE_WEBHOOK_SECRET || '', isActive:Boolean(r.stripe_active && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET) },
    ];
    const savedPayment = Array.isArray(savedProviders.payment) ? savedProviders.payment : envPayment;
    const encrypted = paymentSecrets.rows[0]?.secret_value?.ciphertext;
    const credentials = encrypted
      ? decryptPaymentCredentials(encrypted, process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY || '')
      : {};
    const payment = savedPayment.map((provider: any) => ({
      ...provider,
      ...(credentials[provider.id] || {}),
      ...(provider.id === 'prov-bog' ? { name: 'საქართველოს ბანკი (Bank of Georgia Payment Manager)' } : {}),
    }));
    const sms = Array.isArray(savedProviders.sms) ? savedProviders.sms : [
      { id:'sms-magti', provider:'Magti SMS Gateway', senderId:'MASTER_BOY', isActive:Boolean(env.SMS_WEBHOOK_URL) },
      { id:'sms-geocell', provider:'Silknet/Geocell Direct', senderId:'MASTERBOY', isActive:false },
    ];
    const email = Array.isArray(savedProviders.email) ? savedProviders.email : [
      { id:'email-ses', provider:'AWS SES / Sendgrid', host:env.SMTP_HOST || '', isActive:Boolean(env.SMTP_HOST) },
    ];
    this.connected = true;
    return {
      listingPrice:{ amountMinor:Number(r.standard_listing_price_minor), currency:'GEL', updatedAt:date(r.updated_at), updatedBy:'system' },
      top15Prices:prices, advertisements:[], providerConfig:{ payment, sms, email,
      ai:{
        configured:Boolean(aiProvider === 'openai' ? env.OPENAI_API_KEY : aiProvider === 'gemini' && env.GEMINI_API_KEY),
        verifiedAt:null,
        lastCallOk:false,
        provider:aiProvider === 'openai' ? 'OpenAI API' : aiProvider === 'gemini' ? 'Google Gemini' : '',
        selectedProvider:aiProvider,
        geminiConfigured:Boolean(env.GEMINI_API_KEY),
        openaiConfigured:Boolean(env.OPENAI_API_KEY),
      } },
      recipientAccount:{ iban:r.recipient_iban || '', bankName:r.recipient_bank_name || '', beneficiary:r.recipient_company_name || '', taxNumber:r.recipient_tax_id || '', updatedAt:date(r.updated_at) },
      merchantDisclosure:{ legalName:r.recipient_company_name || '', identificationCode:r.recipient_tax_id || '', address:r.merchant_address || '', phone:r.merchant_contact_phone || '', email:r.merchant_contact_email || '', updatedAt:date(r.updated_at) },
      configLock:{ locked:Boolean(r.config_locked), lockedUntil:r.lock_expires_at ? date(r.lock_expires_at) : null, lockedAt:null, unlockCredentialHash:r.config_unlock_hash || undefined },
      bootstrap:{ phone:env.BOOTSTRAP_PHONE || '', password:'', enabled:Boolean(env.BOOTSTRAP_PASSWORD), invalidated:false, completedAt:null },
      backendConfig: persistedSettings.backendConfig || { baseUrl:env.APP_URL || '', issuedAt:date(r.updated_at), signature:'' }, version:1, lastPersistedAt:date(r.updated_at),
    };
  }

  private registrationSmsBudget: SmsSpend[] = [];

  async reserveRegistrationSms(phone:string,ip:string):Promise<number> {
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      const next=reserveSmsBudget(this.registrationSmsBudget,phone,ip,Date.now());
      this.registrationSmsBudget=next.history;
      return next.retryAfterSeconds;
    }
    // The existing private settings row coordinates all app processes. No schema or grant changes.
    const client=await this.db().connect();
    try {
      await client.query('BEGIN');
      await client.query("INSERT INTO public.server_secrets(secret_name,secret_value) VALUES('provider_config','{}'::jsonb) ON CONFLICT DO NOTHING");
      const result=await client.query("SELECT secret_value->'registrationSmsBudget' AS budget FROM public.server_secrets WHERE secret_name='provider_config' FOR UPDATE");
      const previous:SmsSpend[]=result.rows[0]?.budget??[];
      const next=reserveSmsBudget(previous,phone,ip,Date.now());
      if (!next.retryAfterSeconds) {
        await client.query(`UPDATE public.server_secrets SET
          secret_value=jsonb_set(COALESCE(secret_value,'{}'::jsonb),'{registrationSmsBudget}',$1::jsonb)
          WHERE secret_name='provider_config'`,[JSON.stringify(next.history)]);
      }
      await client.query('COMMIT');
      return next.retryAfterSeconds;
    } catch (error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally { client.release(); }
  }

  async saveRecoveredPassword(user:User, nextHash:string):Promise<boolean> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return true;
    const result=await this.db().query(`UPDATE public.users SET password_hash=$4, updated_at=NOW()
      WHERE id=$1 AND phone=$2 AND password_hash IS NOT DISTINCT FROM $3 AND status='ACTIVE'
      AND cardinality(roles)>0 AND NOT ('SUPER_ADMIN'::user_role=ANY(roles))`,
      [user.id,user.phone,user.password??null,nextHash]);
    return result.rowCount===1;
  }

  private registrationSmsSettings: SmsSettings = {enabled:false};

  async loadRegistrationSmsSettings(sql?:Pick<PoolClient,'query'>): Promise<SmsSettings> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return {...this.registrationSmsSettings};
    const result = await (sql??this.db()).query("SELECT secret_value->'registrationSms' AS settings FROM public.server_secrets WHERE secret_name='provider_config'");
    const value = result.rows[0]?.settings;
    return {enabled:value?.enabled === true, restaurantEnabled:typeof value?.restaurantEnabled==='boolean'?value.restaurantEnabled:undefined,
      ciphertext:value?.ciphertext,revision:value?.revision,craftsmanRevision:value?.craftsmanRevision,restaurantRevision:value?.restaurantRevision,
      recoveryEnabled:typeof value?.recoveryEnabled==='boolean'?value.recoveryEnabled:undefined,recoveryRevision:value?.recoveryRevision};
  }

  async saveRegistrationSmsSettings(settings: SmsSettings, expectedRevision?: string): Promise<SmsSettings|null> {
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      if (this.registrationSmsSettings.revision !== expectedRevision) return null;
      this.registrationSmsSettings = {...settings};
      return {...settings};
    }
    const result=await this.db().query(`INSERT INTO public.server_secrets AS config(secret_name,secret_value,updated_at)
      VALUES ('provider_config',jsonb_build_object('registrationSms',$1::jsonb),NOW())
      ON CONFLICT(secret_name) DO UPDATE
      SET secret_value=COALESCE(config.secret_value,'{}'::jsonb) || EXCLUDED.secret_value, updated_at=NOW()
      WHERE (config.secret_value->'registrationSms'->>'revision') IS NOT DISTINCT FROM $2::text`,
      [JSON.stringify(settings),expectedRevision??null]);
    return result.rowCount===1 ? settings : null;
  }

  async loadAiProviderSettings(): Promise<AiProviderSettings> {
    const envProvider: AiProvider | null = process.env.AI_PROVIDER === 'openai' ? 'openai' : process.env.AI_PROVIDER === 'gemini' ? 'gemini' : null;
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      return {
        selectedProvider: envProvider,
        geminiApiKey: process.env.GEMINI_API_KEY || null,
        openAiApiKey: process.env.OPENAI_API_KEY || null,
        verifiedAt: null,
        geminiModel: process.env.GEMINI_MODEL || '',
        openaiModel: process.env.OPENAI_MODEL || '',
      };
    }
    // The deployment writer's startup transaction encloses this savepoint in
    // production. Both legacy fields are removed atomically with the handoff.
    const client = await this.db().connect();
    let value: Record<string, unknown>;
    let keys: Record<AiProvider, string | null>;
    try {
      await client.query('BEGIN');
      const result = await client.query(
        "SELECT secret_value FROM public.server_secrets WHERE secret_name='ai_provider' FOR UPDATE"
      );
      value = result.rows[0]?.secret_value || {};
      const upgrade = upgradeAiCredentialRow(value);
      keys = upgrade.keys;
      if (upgrade.migrated) {
        await client.query(
          "UPDATE public.server_secrets SET secret_value=$1::jsonb,updated_at=NOW() WHERE secret_name='ai_provider'",
          [JSON.stringify(upgrade.next)]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return {
      selectedProvider: value.selectedProvider === 'openai' ? 'openai' : value.selectedProvider === 'gemini' ? 'gemini' : envProvider,
      geminiApiKey: keys.gemini || process.env.GEMINI_API_KEY || null,
      openAiApiKey: keys.openai || process.env.OPENAI_API_KEY || null,
      verifiedAt: typeof value.verifiedAt === 'string' ? value.verifiedAt : null,
      geminiModel: typeof value.geminiModel === 'string' ? value.geminiModel : (process.env.GEMINI_MODEL || ''),
      openaiModel: typeof value.openaiModel === 'string' ? value.openaiModel : (process.env.OPENAI_MODEL || ''),
    };
  }

  async saveAiProviderSettings(settings: AiProviderSettings): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    await this.db().query(
      `INSERT INTO public.server_secrets (secret_name, secret_value, updated_at)
       VALUES ('ai_provider', $1::jsonb, NOW())
       ON CONFLICT (secret_name) DO UPDATE
       SET secret_value=EXCLUDED.secret_value, updated_at=NOW()`,
      [JSON.stringify({
        selectedProvider: settings.selectedProvider, verifiedAt: settings.verifiedAt,
        geminiModel: settings.geminiModel, openaiModel: settings.openaiModel,
        ...(settings.geminiApiKey ? { geminiCredential: sealAiCredential('gemini', settings.geminiApiKey) } : {}),
        ...(settings.openAiApiKey ? { openaiCredential: sealAiCredential('openai', settings.openAiApiKey) } : {}),
      })]
    );
    this.connected = true;
  }

  async saveAiProviderKey(provider: AiProvider, apiKey: string): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    const fields = AI_CREDENTIAL_FIELDS[provider];
    await this.db().query(
      `INSERT INTO public.server_secrets AS existing (secret_name, secret_value, updated_at)
       VALUES ('ai_provider', $1::jsonb, NOW())
       ON CONFLICT (secret_name) DO UPDATE
       SET secret_value=(COALESCE(existing.secret_value, '{}'::jsonb) - $2::text) || EXCLUDED.secret_value,
           updated_at=NOW()`,
      [JSON.stringify({ [fields.encrypted]: sealAiCredential(provider, apiKey) }), fields.legacy]
    );
    this.connected = true;
  }

  async saveAiProviderSelection(provider: AiProvider, verifiedAt: string | null, model: string): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    await this.db().query(
      `INSERT INTO public.server_secrets AS existing (secret_name, secret_value, updated_at)
       VALUES ('ai_provider', $1::jsonb, NOW())
       ON CONFLICT (secret_name) DO UPDATE
       SET secret_value=COALESCE(existing.secret_value, '{}'::jsonb) || EXCLUDED.secret_value,
           updated_at=NOW()`,
      [JSON.stringify({ selectedProvider: provider, verifiedAt, [provider === 'gemini' ? 'geminiModel' : 'openaiModel']: model })]
    );
    this.connected = true;
  }

  async saveSuperAdminConfig(config: SuperAdminPersistedConfig): Promise<{ success:boolean; database:boolean; snapshot:boolean; error?:string; errorCode?:string }> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return { success:false,database:false,snapshot:false };
    let client: PoolClient | null = null;
    try {
      client = await this.db().connect();
      await client.query('BEGIN');
      const p = config.providerConfig.payment || [];
      const { publicProviders, credentials } = separatePaymentCredentials(p);
      const credentialEnvelope = Object.keys(credentials).length
        ? encryptPaymentCredentials(credentials, process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY || '')
        : null;
      const val = (id:string) => p.find((x) => x.id===id)?.isActive || false;
      await client.query(
        "INSERT INTO public.system_config (id,config_locked,lock_expires_at,config_unlock_hash,recipient_bank_name,recipient_iban,recipient_tax_id,recipient_company_name,merchant_address,merchant_contact_phone,merchant_contact_email,standard_listing_price_minor,gemini_api_key_configured,bog_active,tbc_active,stripe_active,updated_at) VALUES ('global_config',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW()) ON CONFLICT(id) DO UPDATE SET config_locked=EXCLUDED.config_locked,lock_expires_at=EXCLUDED.lock_expires_at,config_unlock_hash=EXCLUDED.config_unlock_hash,recipient_bank_name=EXCLUDED.recipient_bank_name,recipient_iban=EXCLUDED.recipient_iban,recipient_tax_id=EXCLUDED.recipient_tax_id,recipient_company_name=EXCLUDED.recipient_company_name,merchant_address=EXCLUDED.merchant_address,merchant_contact_phone=EXCLUDED.merchant_contact_phone,merchant_contact_email=EXCLUDED.merchant_contact_email,standard_listing_price_minor=EXCLUDED.standard_listing_price_minor,gemini_api_key_configured=EXCLUDED.gemini_api_key_configured,bog_active=EXCLUDED.bog_active,tbc_active=EXCLUDED.tbc_active,stripe_active=EXCLUDED.stripe_active,updated_at=NOW()",
        [config.configLock.locked,config.configLock.lockedUntil,config.configLock.unlockCredentialHash || null,config.recipientAccount.bankName,config.recipientAccount.iban,config.merchantDisclosure.identificationCode,config.merchantDisclosure.legalName,config.merchantDisclosure.address,config.merchantDisclosure.phone,config.merchantDisclosure.email,config.listingPrice.amountMinor,Boolean(config.providerConfig.ai.geminiConfigured || process.env.GEMINI_API_KEY),val('prov-bog'),val('prov-tbc'),val('prov-stripe')]);
      await client.query(
        `INSERT INTO public.server_secrets AS current_secrets (secret_name, secret_value, updated_at)
         VALUES ('provider_config', $1::jsonb, NOW())
         ON CONFLICT (secret_name) DO UPDATE
         SET secret_value=COALESCE(current_secrets.secret_value, '{}'::jsonb) || EXCLUDED.secret_value,
             updated_at=NOW()`,
        [JSON.stringify({ providerConfig: { ...config.providerConfig, payment: publicProviders }, backendConfig: config.backendConfig })]
      );
      if (credentialEnvelope) {
        await client.query(
          `INSERT INTO public.server_secrets(secret_name, secret_value, updated_at)
           VALUES('payment_credentials', jsonb_build_object('ciphertext', $1::text), NOW())
           ON CONFLICT(secret_name) DO UPDATE SET secret_value=EXCLUDED.secret_value, updated_at=NOW()`,
          [credentialEnvelope],
        );
      } else {
        await client.query("DELETE FROM public.server_secrets WHERE secret_name='payment_credentials'");
      }
      await client.query('COMMIT');
      this.connected=true; return { success:true,database:true,snapshot:false };
    } catch(e:any) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      const errorCode = e instanceof PaymentCredentialKeyError ? 'PAYMENT_ENCRYPTION_UNAVAILABLE'
        : e.code === '23514' && e.constraint === 'server_secrets_secret_name_check' ? 'PAYMENT_STORAGE_SCHEMA_OUTDATED'
        : e.code === '42501' ? 'CONFIG_STORAGE_ACCESS_DENIED' : undefined;
      this.connected=false;
      return { success:false,database:false,snapshot:false,error:e.message,errorCode };
    } finally {
      client?.release();
    }
  }

  async pruneSuperAdminAgentMessages(now = Date.now()): Promise<boolean> {
    const cutoff = new Date(now - SUPERADMIN_AGENT_MESSAGE_RETENTION_MS).toISOString();
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      const current = this.superAdminAgentSettings;
      const normalized = normalizeSuperAdminAgentSettings(current);
      const changed = normalized.messages.length !== current.messages.length;
      if (changed) this.superAdminAgentSettings = normalized;
      return changed;
    }
    const result = await this.db().query(
      `UPDATE public.server_secrets AS config
       SET secret_value = jsonb_set(
             config.secret_value,
             '{superAdminAgent,messages}',
             COALESCE((
               SELECT jsonb_agg(message_rows.message ORDER BY message_rows.ordinality)
               FROM jsonb_array_elements(config.secret_value #> '{superAdminAgent,messages}')
                    WITH ORDINALITY AS message_rows(message, ordinality)
               WHERE COALESCE(message_rows.message->>'createdAt', '') >= $1::text
             ), '[]'::jsonb),
             true
           ),
           updated_at = NOW()
       WHERE config.secret_name = 'provider_config'
         AND jsonb_typeof(config.secret_value #> '{superAdminAgent,messages}') = 'array'
         AND EXISTS (
           SELECT 1
           FROM jsonb_array_elements(config.secret_value #> '{superAdminAgent,messages}') AS expired_messages(message)
           WHERE COALESCE(expired_messages.message->>'createdAt', '') < $1::text
         )
       RETURNING config.secret_value #> '{superAdminAgent,messages}' AS messages`,
      [cutoff]
    );
    if (!result.rows.length) return false;
    this.superAdminAgentSettings = normalizeSuperAdminAgentSettings({
      ...this.superAdminAgentSettings,
      messages: result.rows[0].messages,
    });
    this.connected = true;
    return true;
  }

  async loadSuperAdminAgentSettings(): Promise<SuperAdminAgentSettings> {
    await this.pruneSuperAdminAgentMessages();
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      return normalizeSuperAdminAgentSettings(this.superAdminAgentSettings);
    }
    const result = await this.db().query(
      "SELECT secret_value FROM public.server_secrets WHERE secret_name='provider_config' LIMIT 1"
    );
    const settings = normalizeSuperAdminAgentSettings(result.rows[0]?.secret_value?.superAdminAgent);
    this.superAdminAgentSettings = settings;
    return normalizeSuperAdminAgentSettings(settings);
  }

  async loadAgentRoleRules(): Promise<AgentRoleRules> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return {...this.agentRoleRules};
    const result = await this.db().query("SELECT secret_value->'agentRoleRules' AS rules FROM public.server_secrets WHERE secret_name='provider_config'");
    const saved = result.rows[0]?.rules;
    if (!saved || AGENT_RULE_ROLES.some(role => typeof saved[role] !== 'string')) {
      const seeded = await this.db().query(`INSERT INTO public.server_secrets AS config(secret_name,secret_value,updated_at)
        VALUES('provider_config',jsonb_build_object('agentRoleRules',$1::jsonb),NOW())
        ON CONFLICT(secret_name) DO UPDATE SET secret_value=jsonb_set(COALESCE(config.secret_value,'{}'::jsonb),'{agentRoleRules}',
          $1::jsonb || COALESCE(config.secret_value->'agentRoleRules','{}'::jsonb)),updated_at=NOW()
        RETURNING secret_value->'agentRoleRules' AS rules`,[JSON.stringify(DEFAULT_AGENT_RULES)]);
      this.agentRoleRules=normalizeAgentRoleRules(seeded.rows[0]?.rules);
    } else this.agentRoleRules=normalizeAgentRoleRules(saved);
    return {...this.agentRoleRules};
  }

  async saveAgentRoleRule(role: AgentRuleRole, rules: string): Promise<AgentRoleRules> {
    if (!AGENT_RULE_ROLES.includes(role)) throw new Error('INVALID_AGENT_ROLE');
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      this.agentRoleRules={...this.agentRoleRules,[role]:rules};return {...this.agentRoleRules};
    }
    const result=await this.db().query(`INSERT INTO public.server_secrets AS config(secret_name,secret_value,updated_at)
      VALUES('provider_config',jsonb_build_object('agentRoleRules',$1::jsonb || jsonb_build_object($2::text,$3::text)),NOW())
      ON CONFLICT(secret_name) DO UPDATE SET secret_value=jsonb_set(COALESCE(config.secret_value,'{}'::jsonb),'{agentRoleRules}',
        $1::jsonb || COALESCE(config.secret_value->'agentRoleRules','{}'::jsonb) || jsonb_build_object($2::text,$3::text)),updated_at=NOW()
      RETURNING secret_value->'agentRoleRules' AS rules`,[JSON.stringify(DEFAULT_AGENT_RULES),role,rules]);
    this.agentRoleRules=normalizeAgentRoleRules(result.rows[0]?.rules);return {...this.agentRoleRules};
  }

  async agentAdministratorAliases(): Promise<Array<{userId:string;code:string}>> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return [];
    const result=await this.db().query('SELECT user_id,code FROM masterboy_staff.aliases');
    return result.rows.map(row=>({userId:row.user_id,code:String(row.code)}));
  }

  async recordAgentSessionEvent(event: AdminAuditLog): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    await this.db().query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,reason,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO NOTHING`,
      [event.id,event.actorType,event.actorId,event.action,event.targetType,event.targetId,event.reason,event.createdAt]);
  }

  async saveSuperAdminAgentSettings(value: SuperAdminAgentSettings): Promise<SuperAdminAgentSettings> {
    const settings = normalizeSuperAdminAgentSettings(value);
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      this.superAdminAgentSettings = settings;
      return normalizeSuperAdminAgentSettings(settings);
    }
    await this.db().query(
      `INSERT INTO public.server_secrets AS current_secrets (secret_name, secret_value, updated_at)
       VALUES ('provider_config', jsonb_build_object('superAdminAgent', $1::jsonb), NOW())
       ON CONFLICT (secret_name) DO UPDATE
       SET secret_value=COALESCE(current_secrets.secret_value, '{}'::jsonb) || EXCLUDED.secret_value,
           updated_at=NOW()`,
      [JSON.stringify(settings)]
    );
    this.superAdminAgentSettings = settings;
    this.connected = true;
    return normalizeSuperAdminAgentSettings(settings);
  }

  async patchSuperAdminAgentSettings(patch: Partial<SuperAdminAgentSettings>): Promise<SuperAdminAgentSettings> {
    const safePatch={...(patch.enabled===undefined?{}:{enabled:patch.enabled}),...(patch.rules===undefined?{}:{rules:patch.rules}),
      ...(patch.messages===undefined?{}:{messages:normalizeSuperAdminAgentSettings({messages:patch.messages}).messages})};
    if (!this.pool && process.env.NODE_ENV !== 'production') {
      this.superAdminAgentSettings=normalizeSuperAdminAgentSettings({...this.superAdminAgentSettings,...safePatch});
      return normalizeSuperAdminAgentSettings(this.superAdminAgentSettings);
    }
    const result=await this.db().query(`UPDATE public.server_secrets SET secret_value=jsonb_set(secret_value,'{superAdminAgent}',
      COALESCE(secret_value->'superAdminAgent','{}'::jsonb) || $1::jsonb),updated_at=NOW()
      WHERE secret_name='provider_config' RETURNING secret_value->'superAdminAgent' AS settings`,[JSON.stringify(safePatch)]);
    if(!result.rows[0])throw new Error('AGENT_STORAGE_UNAVAILABLE');
    this.superAdminAgentSettings=normalizeSuperAdminAgentSettings(result.rows[0].settings);
    return normalizeSuperAdminAgentSettings(this.superAdminAgentSettings);
  }

  async loadRuntimeCollection<T=any>(name:string): Promise<Record<string,T>> {
    const out:Record<string,T> = {};
    if (!this.pool && process.env.NODE_ENV !== 'production') return out;
    const arrayTable:Record<string,string> = { __array_supportMessages:'support_messages',__array_aiReports:'ai_reports',__array_auditLog:'audit_logs',__array_listingPurgeLog:'listing_purge_logs' };
    if(arrayTable[name]) {
      const table=arrayTable[name];
      const result=await this.db().query('SELECT * FROM public.'+table+' ORDER BY id');
      for(const r of result.rows) {
        let v:any;
        if(table==='support_messages') v={id:r.id,craftsmanId:r.craftsman_id,sender:r.sender,body:r.body,flaggedForHuman:r.flagged_for_human,createdAt:date(r.created_at)};
        else if(table==='ai_reports') v={id:r.id,type:r.report_type,craftsmanId:r.craftsman_id,craftsmanName:r.craftsman_name,periodFrom:r.period_from?date(r.period_from):null,periodTo:r.period_to?date(r.period_to):null,content:r.content||{},createdAt:date(r.created_at)};
        else if(table==='audit_logs') v={id:r.id,actorType:r.actor_type,actorId:r.actor_id,action:r.action,targetType:r.target_type,targetId:r.target_id,reason:r.reason,createdAt:date(r.created_at)};
        else v={id:r.id,craftsmanId:r.craftsman_id,cityId:r.city_id,professionId:r.profession_id,purgedAt:date(r.purged_at),reason:r.reason};
        out[r.id]=v;
      }
      this.connected=true; return out;
    }
    if (name === 'additionalProfessionListings') {
      if (!await hasAdditionalProfessionTable(this.db())) return out;
      const rows = await this.db().query('SELECT * FROM public.craftsman_additional_professions');
      for (const row of rows.rows) out[`${row.craftsman_id}:${row.profession_id}`] = additionalProfessionListing(row) as T;
      return out;
    }
    const queries:Record<string,string> = {
      // Convert the custom enum array to JSON so node-postgres decodes it as a JS array.
      users:'SELECT id,phone,password_hash,array_to_json(roles) AS roles,status,created_at,admin_share_percent FROM public.users',
      craftsmen:"SELECT c.*,COALESCE(jsonb_agg(jsonb_build_object('id',p.id,'craftsmanId',p.craftsman_id,'url',p.url,'displayOrder',p.display_order,'isPrimary',p.is_primary,'createdAt',p.created_at,'updatedAt',p.updated_at) ORDER BY p.display_order) FILTER(WHERE p.id IS NOT NULL),'[]'::jsonb) photos FROM public.craftsmen c LEFT JOIN public.craftsman_photos p ON p.craftsman_id=c.id GROUP BY c.id",
      craftsmanDrafts:'SELECT * FROM public.craftsman_drafts',
      top15Prices:'SELECT * FROM public.top15_prices',
      top15Reservations:'SELECT * FROM public.top15_reservations',
      top15Memberships:'SELECT m.*,c.name_ka city_name,p.name_ka profession_name FROM public.top15_memberships m JOIN public.cities c ON c.id=m.city_id JOIN public.professions p ON p.id=m.profession_id',
      paymentIntents:'SELECT * FROM public.payment_intents',
      craftsmanListings:'SELECT * FROM public.craftsman_listings',
      advertisements:'SELECT * FROM public.advertisements',
    };
    const q=queries[name]; if(!q) throw new Error('Unsupported Supabase collection '+name);
    const rs=await this.db().query(q);
    for(const r of rs.rows) {
      let k=r.id,v:any;
      if(name==='users') v={id:r.id,phone:r.phone,password:r.password_hash,roles:r.roles,status:r.status,createdAt:date(r.created_at),adminSharePercent:r.admin_share_percent==null?null:Number(r.admin_share_percent)};
      else if(name==='craftsmen') v={id:r.id,userId:r.user_id,name:r.name,description:r.description||'',phone:r.phone,phoneVisible:r.phone_visible,latitude:r.latitude==null?null:Number(r.latitude),longitude:r.longitude==null?null:Number(r.longitude),workingHours:r.working_hours,status:r.status,cityId:r.city_id,professionId:r.profession_id,bankAccount:r.bank_account,financialTermsVersion:r.financial_terms_version||null,financialTermsAcceptedAt:r.financial_terms_accepted_at?date(r.financial_terms_accepted_at):null,createdAt:date(r.created_at),updatedAt:date(r.updated_at),photos:r.photos||[]};
      else if(name==='craftsmanDrafts'){k=r.user_id;v={step:r.step,data:r.data||{},updatedAt:date(r.updated_at)};}
      else if(name==='top15Prices') v={cityId:r.city_id,professionId:r.profession_id,amountMinor:Number(r.amount_minor),currency:r.currency,updatedAt:date(r.updated_at),updatedBy:r.updated_by||'system'};
      else if(name==='top15Reservations') v={id:r.id,craftsmanId:r.craftsman_id,cityId:r.city_id,professionId:r.profession_id,amountMinor:Number(r.amount_minor),currency:r.currency,expiresAt:new Date(r.expires_at).getTime(),status:r.status==='CONFIRMED'?'PAID':r.status==='EXPIRED'?'EXPIRED':r.status==='CANCELLED'?'CANCELLED':r.status==='CANDIDATE'?'CANDIDATE':'HELD',specialOffer:r.special_offer||null,referralDiscount:r.referral_discount||null};
      else if(name==='top15Memberships') v={id:r.id,craftsmanId:r.craftsman_id,cityId:r.city_id,cityName:r.city_name,professionId:r.profession_id,professionName:r.profession_name,startsAt:date(r.starts_at),expiresAt:date(r.expires_at),status:r.status==='ACTIVE'?'ACTIVE':'EXPIRED',specialOffer:r.special_offer||null};
      else if(name==='paymentIntents') v={id:r.id,reservationId:r.reservation_id,craftsmanId:r.craftsman_id||'',providerId:r.provider,amountMinor:Number(r.amount_minor),currency:r.currency,idempotencyKey:r.idempotency_key,status:r.status,createdAt:date(r.created_at),financialTermsVersion:r.financial_terms_version,financialTermsAcceptedAt:r.financial_terms_accepted_at?date(r.financial_terms_accepted_at):null,productType:r.product_type,serviceStartsAt:r.service_starts_at?date(r.service_starts_at):null,serviceEndsAt:r.service_ends_at?date(r.service_ends_at):null,bankPaymentId:r.provider_transaction_id,providerCheckout:r.provider_checkout};
      else if(name==='craftsmanListings') {
        k=r.craftsman_id;
        v={id:r.id,craftsmanId:r.craftsman_id,cityId:r.city_id,professionId:r.profession_id,status:r.status,startsAt:r.starts_at?date(r.starts_at):null,expiresAt:r.expires_at?date(r.expires_at):null,graceEndsAt:r.grace_ends_at?date(r.grace_ends_at):null,lastPaymentId:r.last_payment_id,createdAt:date(r.created_at),updatedAt:date(r.updated_at)};
      }
      else v={id:r.id,company_name:r.company_name,phone_number:r.phone_number,password:r.password,expires_at:date(r.expires_at),image_url:r.image_url||'',target_url:r.target_url||'',is_active:r.is_active,payment_status:r.payment_status,terms_accepted:r.terms_accepted,price_gel:Number(r.price_gel),days_duration:r.days_duration,created_at:date(r.created_at),updated_at:date(r.updated_at)};
      out[k]=v;
    }
    this.connected=true; return out;
  }

  async loadRuntimeArray<T=any>(name:string):Promise<T[]> {
    const map=await this.loadRuntimeCollection<T>('__array_'+name); return Object.keys(map).sort().map((k)=>map[k]);
  }

  async saveRuntimeCollection<T>(_name:string,_values:Map<string,T>):Promise<void> {
    throw new Error('Use transactional saveRuntimeState.');
  }
  async saveRuntimeArray<T>(_name:string,_values:T[]):Promise<void> {
    throw new Error('Use transactional saveRuntimeState.');
  }

  async saveFinancialTermsAcceptance(craftsmanId: string, userId: string, version: string, onSaved: (acceptedAt: string) => void): Promise<string | null> {
    const next = this.saveQueue.then(async () => {
      let acceptedAt = new Date().toISOString();
      if (this.pool || process.env.NODE_ENV === 'production') {
        const result = await this.db().query(
          `UPDATE public.craftsmen
           SET financial_terms_accepted_at = CASE WHEN financial_terms_version = $3
                 THEN COALESCE(financial_terms_accepted_at, $4) ELSE $4 END,
               financial_terms_version = $3
           WHERE id = $1 AND user_id = $2 AND status <> 'DELETED'
           RETURNING financial_terms_accepted_at`,
          [craftsmanId, userId, version, acceptedAt],
        );
        if (!result.rows[0]?.financial_terms_accepted_at) return null;
        acceptedAt = new Date(result.rows[0].financial_terms_accepted_at).toISOString();
      }
      onSaved(acceptedAt);
      return acceptedAt;
    });
    this.saveQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  // These cabinet actions use the existing transaction guard and snapshot
  // queue. Publish their memory changes only after the targeted SQL commits.
  private commitCraftsmanAction(write: (client: PoolClient) => Promise<void>, onSaved: () => void): Promise<void> {
    const next = this.saveQueue.then(async () => {
      if (!this.pool && process.env.NODE_ENV !== 'production') { onSaved(); return; }
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        await write(client);
        await client.query('COMMIT');
        onSaved();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { client.release(); }
    });
    this.saveQueue = next.catch(() => undefined);
    return next;
  }

  // Advertising changes use the shared persistence queue but touch only the
  // partner account, advertisement and audit row; publish memory after commit.
  createTelevisionPartner(user:User,ad:Advertisement,audit:AdminAuditLog,onSaved:()=>void):Promise<void>{
    return this.commitCraftsmanAction(async client=>{
      const duplicate=await client.query("SELECT id FROM public.users WHERE regexp_replace(phone,'[^0-9]','','g')=ANY($1::text[]) LIMIT 1",[ad.phone_number.startsWith('+9955')?[ad.phone_number.slice(1),ad.phone_number.slice(4)]:[ad.phone_number.slice(1)]]);
      if(duplicate.rows.length)throw Object.assign(Error('Partner phone already registered'),{code:'23505'});
      await client.query('INSERT INTO public.users(id,phone,password_hash,roles,status,created_at,updated_at) VALUES($1,$2,$3,$4::user_role[],$5::user_status,$6,$6)',[user.id,user.phone,user.password,user.roles,user.status,user.createdAt]);
      await client.query('INSERT INTO public.advertisements(id,company_name,phone_number,password,expires_at,image_url,target_url,is_active,payment_status,terms_accepted,price_gel,days_duration,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[ad.id,ad.company_name,ad.phone_number,ad.password,ad.expires_at,ad.image_url,ad.target_url,ad.is_active,ad.payment_status,ad.terms_accepted,ad.price_gel,ad.days_duration,ad.created_at,ad.updated_at]);
      await client.query('INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,reason,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[audit.id,audit.actorType,audit.actorId,audit.action,audit.targetType,audit.targetId,audit.reason,audit.createdAt]);
    },onSaved);
  }
  updateTelevisionPartner(ad:Advertisement,ownerId:string,patch:Partial<Pick<Advertisement,'company_name'|'target_url'|'terms_accepted'|'price_gel'|'days_duration'>>,onSaved:()=>void):Promise<void>{
    const allowed=['company_name','target_url','terms_accepted','price_gel','days_duration'];
    const entries=Object.entries(patch).filter(([key])=>allowed.includes(key));
    return this.commitCraftsmanAction(async client=>{
      const args:unknown[]=[ad.id,ownerId,ad.phone_number];
      const changes=entries.map(([key,value])=>{args.push(value);return key+'=$'+args.length;});
      const result=await client.query("UPDATE public.advertisements SET updated_at=now()"+(changes.length?','+changes.join(','):'')+" WHERE id=$1 AND phone_number=$3 AND EXISTS(SELECT 1 FROM public.users WHERE id=$2 AND phone=$3 AND status='ACTIVE' AND roles::text[]=ARRAY['AD_PARTNER']) RETURNING id",args);
      if(result.rows.length!==1)throw Error('Partner no longer active');
    },onSaved);
  }
  blockTelevisionPartner(ad:Advertisement,owner:User,audit:AdminAuditLog,revision:string,onSaved:()=>void):Promise<void>{
    if(!this.pool&&process.env.NODE_ENV!=='production'){this.externalBanner.clearLocalPartner(ad.id,revision);onSaved();return Promise.resolve();}
    return this.commitCraftsmanAction(async client=>{
      await client.query("SELECT secret_name FROM public.server_secrets WHERE secret_name='provider_config' FOR UPDATE");
      const user=await client.query("UPDATE public.users SET status='BLOCKED',updated_at=now() WHERE id=$1 AND phone=$2 AND roles::text[]=ARRAY['AD_PARTNER'] AND status<>'DELETED' RETURNING id",[owner.id,ad.phone_number]);
      if(user.rows.length!==1)throw Error('Partner no longer available');
      const updated=await client.query("UPDATE public.advertisements SET is_active=false,image_url='',target_url='',updated_at=now() WHERE id=$1 AND phone_number=$2 RETURNING id",[ad.id,ad.phone_number]);
      if(updated.rows.length!==1)throw Error('Advertisement unavailable');
      await client.query("UPDATE masterboy_tv.partner_content SET message='',photo='',revision=$2::uuid,updated_at=now() WHERE ad_id=$1",[ad.id,revision]);
      await client.query("UPDATE public.server_secrets SET secret_value=jsonb_set(secret_value,'{externalBannerText}',(secret_value->'externalBannerText')||jsonb_build_object('mode','ADMIN','partnerId',NULL,'manualUntil',NULL,'revision',$2::text)),updated_at=now() WHERE secret_name='provider_config' AND secret_value->'externalBannerText'->>'partnerId'=$1",[ad.id,revision]);
      await client.query('INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,reason,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[audit.id,audit.actorType,audit.actorId,audit.action,audit.targetType,audit.targetId,audit.reason,audit.createdAt]);
    },onSaved);
  }

  async moderateCraftsmanAccess(
    userId:string, craftsmanIds:string[], status:'BLOCKED'|'ACTIVE', audit:AdminAuditLog,
    writeCase:(client:PoolClient)=>Promise<void>, onSaved:()=>void,
  ):Promise<void> {
    if(!this.pool)throw new Error('Database is required for access moderation.');
    return this.commitCraftsmanAction(async client=>{
      const user=await client.query(`UPDATE public.users SET status=$2::public.user_status,updated_at=now()
        WHERE id=$1 AND status<>'DELETED' AND 'CRAFTSMAN'=ANY(roles)
          AND NOT(roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[]) RETURNING id`,[userId,status]);
      if(user.rowCount!==1)throw new Error('Craftsman account no longer eligible for access moderation.');
      await client.query(`UPDATE public.craftsmen SET status=$3::public.craftsman_status
        WHERE user_id=$1 AND id=ANY($2::text[]) AND status NOT IN ('DELETED','PURGED')`,[userId,craftsmanIds,status]);
      await writeCase(client);
      await client.query(`INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,[audit.id,audit.actorType,audit.actorId,audit.action,audit.targetType,audit.targetId,audit.createdAt]);
    },onSaved);
  }


  async readTop15OfferData<T>(read: (sql: Pool) => Promise<T>, unavailable: T): Promise<T> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return unavailable;
    return read(this.db());
  }

  commitTop15Offer<T>(write: (sql: PoolClient) => Promise<T>, publish: (value: T) => void = () => {}): Promise<T> {
    const next = this.saveQueue.then(async () => {
      if (!this.pool) throw new Top15OfferError('OFFER_STORAGE_REQUIRED',503);
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        const value = await write(client);
        await client.query('COMMIT');
        publish(value);
        return value;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { client.release(); }
    });
    this.saveQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  saveCraftsmanDraft(userId: string, draft: CraftsmanDraft, onSaved: () => void): Promise<void> {
    return this.commitCraftsmanAction(async client => {
      await client.query('INSERT INTO public.craftsman_drafts(user_id,step,data,updated_at) VALUES($1,$2,$3::jsonb,$4) ON CONFLICT(user_id) DO UPDATE SET step=EXCLUDED.step,data=EXCLUDED.data,updated_at=EXCLUDED.updated_at',
        [userId,draft.step,JSON.stringify(draft.data),draft.updatedAt]);
    }, onSaved);
  }

  updateCraftsmanProfile(craftsmanId: string, userId: string, patch: Partial<Pick<Craftsman, 'name' | 'description' | 'workingHours' | 'phoneVisible' | 'bankAccount'>>, updatedAt: string, onSaved: () => void): Promise<void> {
    const columns: Record<string, string> = { name:'name', description:'description', workingHours:'working_hours', phoneVisible:'phone_visible', bankAccount:'bank_account' };
    const fields = Object.entries(patch).filter(([key, value]) => Object.hasOwn(columns, key) && value !== undefined);
    return this.commitCraftsmanAction(async client => {
      if(typeof patch.name==='string')await assertNicknameAvailable(client,patch.name.trim(),craftsmanId);
      const args: any[] = [craftsmanId,userId,updatedAt];
      const assignments = fields.map(([key,value]) => {
        args.push(key === 'workingHours' ? JSON.stringify(value) : value);
        return `${columns[key]}=$${args.length}${key === 'workingHours' ? '::jsonb' : ''}`;
      });
      const result = await client.query(`UPDATE public.craftsmen SET updated_at=$3${assignments.length ? ',' + assignments.join(',') : ''} WHERE id=$1 AND user_id=$2 AND status NOT IN ('DELETED','BLOCKED','PURGED')`, args);
      if (result.rowCount !== 1) throw new Error('Craftsman profile is no longer available.');
    }, onSaved);
  }

  saveTop15Candidate(reservation: Top15Reservation, onSaved: () => void): Promise<void> {
    return this.commitCraftsmanAction(async client => {
      await client.query("INSERT INTO public.top15_reservations(id,craftsman_id,city_id,profession_id,amount_minor,currency,expires_at,status) VALUES($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),'CANDIDATE')",
        [reservation.id,reservation.craftsmanId,reservation.cityId,reservation.professionId,reservation.amountMinor,reservation.currency,reservation.expiresAt]);
      if (reservation.specialOffer) await client.query('UPDATE public.top15_reservations SET special_offer=$2::jsonb WHERE id=$1',[reservation.id,JSON.stringify(reservation.specialOffer)]);
      if (reservation.referralDiscount) await client.query('UPDATE public.top15_reservations SET referral_discount=$2::jsonb WHERE id=$1',[reservation.id,JSON.stringify(reservation.referralDiscount)]);
    }, onSaved);
  }

  saveTop15ReservationStates(current: () => Top15Reservation[]): Promise<void> {
    const originals: Array<{reservation:Top15Reservation;status:Top15Reservation['status']}> = [];
    return this.commitCraftsmanAction(async client => {
      const reservations=current();
      const feature=(await client.query("SELECT to_regclass('public.top15_offers') AS relation")).rows[0]?.relation;
      if (feature) {
        const categories=[...new Set(reservations.map(r=>`${r.cityId}:${r.professionId}`))].sort();
        for (const key of categories) {
          const [cityId,professionId]=key.split(':');
          await lockTop15Category(client,cityId,professionId);
          const members=reservations.filter(r=>r.cityId===cityId && r.professionId===professionId);
          const previous=await client.query('SELECT id,status FROM public.top15_reservations WHERE id=ANY($1::varchar[]) FOR UPDATE',[members.map(r=>r.id)]);
          for (const row of previous.rows) originals.push({reservation:members.find(r=>r.id===row.id)!,status:row.status==='PENDING'?'HELD':row.status==='CONFIRMED'?'PAID':row.status});
          const newHolds=members.filter(r=>r.status==='HELD' && originals.find(x=>x.reservation===r)?.status!=='HELD');
          let available=15-(await assertTop15Capacity(client,cityId,professionId,members.map(r=>r.id)))-members.filter(r=>r.status==='HELD'&&!newHolds.includes(r)).length;
          for (const reservation of newHolds) {
            if(available<=0){reservation.status='CANCELLED';continue;}
            if (reservation.specialOffer) {
              const owner=await client.query('SELECT user_id FROM public.craftsmen WHERE id=$1',[reservation.craftsmanId]);
              if (!owner.rows.length) {reservation.status='CANCELLED';continue;}
              try {await claimPaidOffer(client,owner.rows[0].user_id,reservation);}
              catch(error){if(error instanceof Top15OfferError){reservation.status='CANCELLED';continue;}throw error;}
            }
            available--;
          }
        }
      }
      const changes = current().map(r => ({ id:r.id, status:r.status === 'HELD' ? 'PENDING' : r.status === 'PAID' ? 'CONFIRMED' : r.status, expires_at:r.expiresAt }));
      await client.query(`UPDATE public.top15_reservations AS r SET status=changes.status::reservation_status,expires_at=to_timestamp(changes.expires_at/1000.0)
        FROM jsonb_to_recordset($1::jsonb) AS changes(id text,status text,expires_at double precision) WHERE r.id=changes.id`, [JSON.stringify(changes)]);
    }, () => {}).catch(error => {
      for (const original of originals) original.reservation.status=original.status;
      throw error;
    });
  }

  saveFreeCraftsmanRegistration(user: User, c: Craftsman, listing: CraftsmanListing, existingUser: boolean, onSaved: () => void, afterInsert?: (client: PoolClient) => Promise<void>): Promise<void> {
    return this.commitCraftsmanAction(async client => {
      await assertRegistrationTariff(client,c.cityId,c.professionId,0);
      await assertNicknameAvailable(client,c.name,c.id);
      if (existingUser) {
        const result = await client.query("UPDATE public.users SET password_hash=$3,updated_at=NOW() WHERE id=$1 AND phone=$2 AND status='ACTIVE'", [user.id,user.phone,user.password]);
        if (result.rowCount !== 1) throw new Error('Registration account is no longer available.');
      } else {
        await client.query('INSERT INTO public.users(id,phone,password_hash,roles,status,created_at,updated_at) VALUES($1,$2,$3,$4::user_role[],$5::user_status,$6,$6)', [user.id,user.phone,user.password,user.roles,user.status,user.createdAt]);
      }
      await client.query('INSERT INTO public.craftsmen(id,user_id,name,description,phone,phone_visible,city_id,profession_id,working_hours,status,bank_account,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::craftsman_status,$11,$12,$13)',
        [c.id,c.userId,c.name,c.description,c.phone,c.phoneVisible,c.cityId,c.professionId,JSON.stringify(c.workingHours),c.status,c.bankAccount,c.createdAt,c.updatedAt]);
      for (const photo of c.photos) await client.query('INSERT INTO public.craftsman_photos(id,craftsman_id,url,is_primary,display_order,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6)', [photo.id,c.id,photo.url,photo.isPrimary,photo.displayOrder,photo.createdAt]);
      await client.query('INSERT INTO public.craftsman_listings(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at,grace_ends_at,created_at,updated_at) VALUES($1,$2,$3,$4,$5::craftsman_status,$6,$7,$8,$9,$10)',
        [listing.id,c.id,listing.cityId,listing.professionId,listing.status,listing.startsAt,listing.expiresAt,listing.graceEndsAt,listing.createdAt,listing.updatedAt]);
      if (existingUser) await client.query('DELETE FROM public.craftsman_drafts WHERE user_id=$1', [user.id]);
      await afterInsert?.(client);
    }, onSaved);
  }

  saveSupportMessages(messages: ChatMessage[], onSaved: () => void): Promise<void> {
    return this.commitCraftsmanAction(async client => {
      for (const message of messages) await client.query('INSERT INTO public.support_messages(id,craftsman_id,sender,body,flagged_for_human,created_at) VALUES($1,$2,$3::chat_sender_type,$4,$5,$6)',
        [message.id,message.craftsmanId,message.sender,message.body,message.flaggedForHuman,message.createdAt]);
    }, onSaved);
  }

  // Persist a single craftsman photo without synchronizing unrelated accounts.
  // Use the same queue as runtime snapshots. Apply the in-memory change inside
  // the queued step, so a snapshot cannot revive a just-deleted photo.
  async saveCraftsmanPhoto(photo: { id: string; craftsmanId: string; url: string; isPrimary: boolean; displayOrder: number; createdAt: string; updatedAt: string }, userId?: string, onSaved?: () => void): Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') { onSaved?.(); return; }
    const next = this.saveQueue.then(async () => {
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'INSERT INTO public.craftsman_photos(id,craftsman_id,url,is_primary,display_order,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [photo.id, photo.craftsmanId, photo.url, photo.isPrimary, photo.displayOrder, photo.createdAt, photo.updatedAt]
        );
        if (userId) await client.query('DELETE FROM public.craftsman_drafts WHERE user_id=$1', [userId]);
        await client.query('COMMIT');
        onSaved?.();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    });
    this.saveQueue = next.catch(() => undefined);
    return next;
  }

  async deleteCraftsmanPhoto(photoId: string, craftsmanId: string, onDeleted?: () => void): Promise<boolean> {
    if (!this.pool && process.env.NODE_ENV !== 'production') { onDeleted?.(); return true; }
    const next = this.saveQueue.then(async () => {
      const result = await this.db().query(
        'DELETE FROM public.craftsman_photos WHERE id=$1 AND craftsman_id=$2 RETURNING id',
        [photoId, craftsmanId]
      );
      onDeleted?.();
      return (result.rowCount ?? 0) === 1;
    });
    this.saveQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  async updateCraftsmanPhoto(photo: { id: string; craftsmanId: string; url: string; isPrimary: boolean; displayOrder: number; updatedAt: string }, userId?: string, onUpdated?: () => void): Promise<boolean> {
    if (!this.pool && process.env.NODE_ENV !== 'production') { onUpdated?.(); return true; }
    const next = this.saveQueue.then(async () => {
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(
          'UPDATE public.craftsman_photos SET url=$3,is_primary=$4,display_order=$5,updated_at=$6 WHERE id=$1 AND craftsman_id=$2 RETURNING id',
          [photo.id, photo.craftsmanId, photo.url, photo.isPrimary, photo.displayOrder, photo.updatedAt]
        );
        if ((result.rowCount ?? 0) === 1) {
          if (userId) await client.query('DELETE FROM public.craftsman_drafts WHERE user_id=$1', [userId]);
          await client.query('COMMIT');
          onUpdated?.();
        } else {
          await client.query('ROLLBACK');
        }
        return (result.rowCount ?? 0) === 1;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    });
    this.saveQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  // Use the existing write queue and transaction guard, but only touch this
  // account. FK cascades remove its profile children and detach payment history.
  async deleteCraftsmanAccount(craftsmanIds: string[], userIds: string[], audit: AdminAuditLog, hasPendingPayment: () => boolean, onDeleted: () => void): Promise<void> {
    const next = this.saveQueue.then(async () => {
      if (hasPendingPayment()) throw Object.assign(new Error('Bank payment is pending.'), { code: 'BOG_ACCOUNT_PAYMENT_PENDING' });
      if (!this.pool && process.env.NODE_ENV !== 'production') { onDeleted(); return; }
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        if (craftsmanIds.length) {
          // Coordinate with case creation before detaching a payment from its profile.
          await client.query('SELECT id FROM public.craftsmen WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE', [craftsmanIds]);
          const pending = await client.query(`SELECT 1 FROM public.financial_cases
            WHERE craftsman_id=ANY($1::text[]) AND status IN ('OPEN','REVIEWING','AWAITING_PROVIDER','APPROVED') LIMIT 1`,[craftsmanIds]);
          if (pending.rows.length) throw Object.assign(new Error('Unresolved financial case'), {code:'OPEN_FINANCIAL_CASE'});
        }
        await client.query('DELETE FROM public.ai_reports WHERE craftsman_id=ANY($1::text[])', [craftsmanIds]);
        await client.query('DELETE FROM public.craftsmen WHERE id=ANY($1::text[])', [craftsmanIds]);
        await client.query('DELETE FROM public.craftsman_drafts WHERE user_id=ANY($1::text[])', [userIds]);
        await client.query('UPDATE public.top15_prices SET updated_by=NULL WHERE updated_by=ANY($1::text[])', [userIds]);
        await client.query('DELETE FROM public.users WHERE id=ANY($1::text[])', [userIds]);
        await client.query('INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,reason,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [audit.id,audit.actorType,audit.actorId,audit.action,audit.targetType,audit.targetId,audit.reason ?? null,audit.createdAt]);
        await client.query('COMMIT');
        onDeleted();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { client.release(); }
    });
    this.saveQueue = next.catch(() => undefined);
    return next;
  }

  async saveRuntimeState(state:RuntimeState):Promise<void> {
    if (!this.pool && process.env.NODE_ENV !== 'production') return;
    // Freeze at queue execution, after preceding targeted commits publish their
    // memory changes. Requests arriving during SQL cannot split this snapshot.
    const next=this.saveQueue.then(()=>this.persist(structuredClone(state))); this.saveQueue=next.catch(()=>undefined); return next;
  }

  // This shares the runtime snapshot queue. Publish in memory only after the SQL transaction commits.
  async saveBogPayment(intent: PaymentIntent, changes: {
    registration?: { user: User; craftsman: Craftsman; existingUser?: boolean };
    listing?: CraftsmanListing;
    additionalProfession?: CraftsmanListing;
    reservation?: Top15Reservation;
    membership?: Top15Membership;
    reviewCraftsmanId?: string;
  }, onCommitted: () => void): Promise<void> {
    const next = this.saveQueue.then(async () => {
      const client = await this.db().connect();
      try {
        await client.query('BEGIN');
        const nicknameOwner=changes.registration?.craftsman || intent.providerCheckout?.registration?.craftsman;
        if(nicknameOwner)await assertNicknameAvailable(client,nicknameOwner.name,nicknameOwner.id);
        if (intent.providerCheckout?.kind === 'ADDITIONAL_PROFESSION') {
          const owner = await client.query(`SELECT c.id,c.profession_id FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id
            WHERE c.id=$1 AND c.status IN ('ACTIVE','EXPIRED') AND u.status='ACTIVE' FOR UPDATE OF c,u`, [intent.craftsmanId]);
          const professionId = intent.providerCheckout.professionId;
          if (!owner.rows.length || owner.rows[0].profession_id === professionId || intent.amountMinor !== ADDITIONAL_PROFESSION_PRICE_MINOR || intent.currency !== 'GEL' ||
              !(await client.query('SELECT id FROM public.professions WHERE id=$1 AND is_active=true', [professionId])).rows.length) {
            // Failed/reviewed bank receipts still have to be recorded after an account is blocked.
            if (intent.status === 'PENDING' || changes.additionalProfession) throw new Error('Additional profession is not eligible.');
          }
        }
        if (intent.providerCheckout?.specialOffer) {
          const category=await client.query('SELECT city_id,profession_id FROM public.top15_reservations WHERE id=$1',[intent.reservationId]);
          if (!category.rows.length) throw new Top15OfferError('RESERVATION_NOT_FOUND',404);
          await lockTop15Category(client,category.rows[0].city_id,category.rows[0].profession_id);
          await client.query('SELECT id FROM public.top15_offers WHERE id=$1 FOR UPDATE',[intent.providerCheckout.specialOffer.id]);
        }
        const previous = await client.query('SELECT status, provider_transaction_id, provider_checkout FROM public.payment_intents WHERE id=$1 FOR UPDATE', [intent.id]);
        if (previous.rows[0] && (previous.rows[0].status !== 'PENDING' ||
            (previous.rows[0].provider_transaction_id && previous.rows[0].provider_transaction_id !== intent.bankPaymentId))) {
          throw new Error('Bank order was already finalized or does not match.');
        }
        const registration = changes.registration;
        const pendingRegistration=intent.providerCheckout?.registration;
        if (!previous.rows.length && intent.status === 'PENDING' && intent.providerCheckout?.kind === 'REGISTRATION' && pendingRegistration) {
          const c = pendingRegistration.craftsman;
          await assertRegistrationTariff(client,c.cityId,c.professionId,intent.amountMinor,!!intent.providerCheckout.guidedRegistrationId);
        }
        if(pendingRegistration?.referral && intent.status==='PENDING') {
          await bindRegistrationReferral(client,pendingRegistration.user,pendingRegistration.craftsman,pendingRegistration.referral,true,intent.id);
        }
        const acceptedReferral=previous.rows[0]?.provider_checkout?.registration;
        if(acceptedReferral?.referral && intent.status!=='PENDING') {
          await client.query('UPDATE public.referral_bindings SET status=$2 WHERE craftsman_id=$1 AND status=\'PENDING\'',
            [acceptedReferral.craftsman.id,registration?'REGISTERED':'CANCELLED']);
        }
        if (registration) {
          const { user, craftsman: c } = registration;
          if (registration.existingUser) {
            const account = await client.query("SELECT id FROM public.users WHERE id=$1 AND phone=$2 AND status='ACTIVE' FOR UPDATE", [user.id,user.phone]);
            if (!account.rows.length) throw new Error('Registration account is no longer eligible.');
            await client.query('DELETE FROM public.craftsman_drafts WHERE user_id=$1', [user.id]);
          } else {
            await client.query('INSERT INTO public.users(id,phone,password_hash,roles,status,created_at,updated_at) VALUES($1,$2,$3,$4::user_role[],$5::user_status,$6,$6)',
              [user.id,user.phone,user.password,user.roles,user.status,user.createdAt]);
          }
          await client.query(`INSERT INTO public.craftsmen(id,user_id,name,description,phone,phone_visible,city_id,profession_id,working_hours,status,bank_account,financial_terms_version,financial_terms_accepted_at,created_at,updated_at)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::craftsman_status,$11,$12,$13,$14,$14)`,
            [c.id,c.userId,c.name,c.description,c.phone,c.phoneVisible,c.cityId,c.professionId,JSON.stringify(c.workingHours),c.status,c.bankAccount,c.financialTermsVersion,c.financialTermsAcceptedAt,c.createdAt]);
          for (const photo of c.photos) await client.query('INSERT INTO public.craftsman_photos(id,craftsman_id,url,is_primary,display_order,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$6)',
            [photo.id,c.id,photo.url,photo.isPrimary,photo.displayOrder,photo.createdAt]);
        }
        const listing = changes.listing;
        if (listing) {
          const active = await client.query("UPDATE public.craftsmen SET status='ACTIVE',updated_at=$2 WHERE id=$1 AND status NOT IN ('BLOCKED','DELETED','PURGED')", [listing.craftsmanId,listing.updatedAt]);
          if (active.rowCount !== 1) throw new Error('Listing no longer eligible.');
          await client.query(`INSERT INTO public.craftsman_listings(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at,grace_ends_at,last_payment_id,created_at,updated_at)
            VALUES($1,$2,$3,$4,'ACTIVE',$5,$6,$7,$8,$9,$10) ON CONFLICT(craftsman_id) DO UPDATE SET status='ACTIVE',starts_at=EXCLUDED.starts_at,expires_at=EXCLUDED.expires_at,
            grace_ends_at=EXCLUDED.grace_ends_at,last_payment_id=EXCLUDED.last_payment_id,updated_at=EXCLUDED.updated_at`,
            [listing.id,listing.craftsmanId,listing.cityId,listing.professionId,listing.startsAt,listing.expiresAt,listing.graceEndsAt,listing.lastPaymentId,listing.createdAt,listing.updatedAt]);
        }
        if (changes.membership && await hasAdditionalProfessionTable(client)) {
          const member = changes.membership;
          const owner = await client.query('SELECT profession_id FROM public.craftsmen WHERE id=$1', [member.craftsmanId]);
          if (owner.rows[0]?.profession_id !== member.professionId) {
            await lockTop15Category(client,member.cityId,member.professionId);
            const extra = await client.query(`SELECT a.id FROM public.craftsman_additional_professions a JOIN public.craftsmen c ON c.id=a.craftsman_id JOIN public.users u ON u.id=c.user_id
              WHERE a.craftsman_id=$1 AND a.city_id=$2 AND a.profession_id=$3 AND a.status='ACTIVE' AND a.expires_at >= $4
                AND c.status IN ('ACTIVE','EXPIRED') AND u.status='ACTIVE' AND c.city_id=a.city_id FOR UPDATE OF a,c,u`,[member.craftsmanId,member.cityId,member.professionId,member.expiresAt]);
            if (!extra.rows.length || member.specialOffer || intent.amountMinor <= 0 ||
                await assertTop15Capacity(client,member.cityId,member.professionId,[intent.reservationId]) >= 15 ||
                (await client.query("SELECT id FROM public.top15_memberships WHERE craftsman_id=$1 AND city_id=$2 AND profession_id=$3 AND status='ACTIVE' AND expires_at>now()",[member.craftsmanId,member.cityId,member.professionId])).rows.length) throw new Error('Secondary TOP 15 is not eligible.');
          }
        }
        const reservation = changes.reservation;
        if (reservation) await client.query(`INSERT INTO public.top15_reservations(id,craftsman_id,city_id,profession_id,amount_minor,currency,expires_at,status)
          VALUES($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8::reservation_status) ON CONFLICT(id) DO UPDATE SET expires_at=EXCLUDED.expires_at,status=EXCLUDED.status`,
          [reservation.id,reservation.craftsmanId,reservation.cityId,reservation.professionId,reservation.amountMinor,reservation.currency,reservation.expiresAt,reservation.status==='PAID'?'CONFIRMED':reservation.status==='HELD'?'PENDING':reservation.status]);
        const membership = changes.membership;
        const additional = changes.additionalProfession;
        if (additional) {
          if (intent.status !== 'SUCCEEDED' || intent.providerCheckout?.kind !== 'ADDITIONAL_PROFESSION' || additional.professionId !== intent.providerCheckout.professionId || additional.craftsmanId !== intent.craftsmanId) throw new Error('Unverified profession activation.');
          await client.query(`INSERT INTO public.craftsman_additional_professions(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at,last_payment_id,created_at,updated_at)
            VALUES($1,$2,$3,$4,'ACTIVE',$5,$6,$7,$8,$9) ON CONFLICT(craftsman_id,profession_id)
            DO UPDATE SET status='ACTIVE',starts_at=EXCLUDED.starts_at,expires_at=EXCLUDED.expires_at,last_payment_id=EXCLUDED.last_payment_id,updated_at=EXCLUDED.updated_at`,
            [additional.id,additional.craftsmanId,additional.cityId,additional.professionId,additional.startsAt,additional.expiresAt,intent.id,additional.createdAt,additional.updatedAt]);
        }
        if (membership) await client.query(`INSERT INTO public.top15_memberships(id,craftsman_id,city_id,profession_id,payment_id,status,starts_at,expires_at,created_at)
          VALUES($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$6)`,
          [membership.id,membership.craftsmanId,membership.cityId,membership.professionId,intent.id,membership.startsAt,membership.expiresAt]);
        if (membership?.specialOffer) {
          await client.query('UPDATE public.top15_memberships SET special_offer=$2::jsonb WHERE id=$1',[membership.id,JSON.stringify(membership.specialOffer)]);
          const use=await client.query("SELECT user_id FROM public.top15_offer_uses WHERE reservation_id=$1 AND status='HELD'",[intent.reservationId]);
          if (!use.rows.length) throw new Top15OfferError('OFFER_CLAIM_NOT_FOUND');
          await completeOfferUse(client,membership.specialOffer.id,use.rows[0].user_id,membership);
        } else if (intent.providerCheckout?.specialOffer && intent.status!=='PENDING') {
          await client.query("UPDATE public.top15_offer_uses SET status='CANCELLED',updated_at=now() WHERE reservation_id=$1 AND status='HELD'",[intent.reservationId]);
        }
        await client.query(`INSERT INTO public.payment_intents(id,reservation_id,craftsman_id,provider,amount_minor,currency,idempotency_key,status,provider_transaction_id,created_at,updated_at,
            financial_terms_version,financial_terms_accepted_at,product_type,service_starts_at,service_ends_at,provider_checkout)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8::payment_status,$9,$10,NOW(),$11,$12,$13,$14,$15,$16::jsonb)
          ON CONFLICT(id) DO UPDATE SET craftsman_id=EXCLUDED.craftsman_id,status=EXCLUDED.status,provider_transaction_id=EXCLUDED.provider_transaction_id,
            service_starts_at=EXCLUDED.service_starts_at,service_ends_at=EXCLUDED.service_ends_at,provider_checkout=EXCLUDED.provider_checkout,updated_at=NOW()`,
          [intent.id,intent.reservationId||null,intent.craftsmanId||null,intent.providerId,intent.amountMinor,intent.currency,intent.idempotencyKey,intent.status,intent.bankPaymentId||null,
            intent.createdAt,intent.financialTermsVersion,intent.financialTermsAcceptedAt,intent.productType,intent.serviceStartsAt||null,intent.serviceEndsAt||null,JSON.stringify(intent.providerCheckout)]);
        if (changes.reviewCraftsmanId) await client.query(`INSERT INTO public.financial_cases(id,craftsman_id,payment_intent_id,reason,description,requested_refund_minor)
          VALUES($1,$2,$3,'NOT_ACTIVATED',$4,$5) ON CONFLICT(id) DO NOTHING`,
          [`case-${intent.id}`, changes.reviewCraftsmanId, intent.id,
            intent.providerCheckout?.processedAmountMinor === undefined
              ? 'BOG confirmed payment, but the service could not be activated. Review the order and the refund.'
              : 'The amount processed by BOG differs from the order. Service was not activated. Review the bank receipt and refund.',
            intent.providerCheckout?.processedAmountMinor ?? intent.amountMinor]);
        await client.query('COMMIT');
        onCommitted();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    });
    this.saveQueue = next.catch(() => undefined);
    return next;
  }

  private async persist(s:RuntimeState):Promise<void> {
    const client=await this.db().connect();
    const pending = new Map<string, any[][]>();
    const up=async(sql:string,args:any[])=>{ const rows=pending.get(sql)||[]; rows.push(args); pending.set(sql,rows); };
    const flush=async()=>{ for(const [sql,rows] of pending) await this.batchUpsert(client,sql,rows); pending.clear(); };
    const sync=async(table:string,key:string,ids:string[])=>{
      // Keep the original table/foreign-key order and transaction boundary.
      await flush();
      return client.query('DELETE FROM public.'+table+' WHERE NOT ('+key+'=ANY($1::text[]))',[ids]);
    };
    try {
      await client.query('BEGIN');
      for(const x of s.users.values()) {
        if (!Array.isArray(x.roles)) throw new Error('User roles must be an array before persistence.');
        await up("INSERT INTO public.users(id,phone,password_hash,roles,status,created_at,updated_at,admin_share_percent) VALUES($1,$2,$3,$4::user_role[],$5::user_status,$6,NOW(),$7) ON CONFLICT(id) DO UPDATE SET phone=EXCLUDED.phone,password_hash=EXCLUDED.password_hash,roles=EXCLUDED.roles,status=EXCLUDED.status,updated_at=NOW(),admin_share_percent=EXCLUDED.admin_share_percent",[x.id,x.phone,x.password||'',x.roles.filter((r)=>String(r)!=='AI_ADMIN'),x.status,x.createdAt,x.adminSharePercent ?? null]);
      }
      await sync('users','id',[...s.users.keys()]);
      const photoIds:string[]=[];
      const nicknameProfiles=[...s.craftsmen.values()].filter(c=>isCraftsmanNickname(c.name));
      const savedNicknames=new Map<string,string>(nicknameProfiles.length?(await client.query('SELECT id,name FROM public.craftsmen WHERE id=ANY($1::varchar[])',[nicknameProfiles.map(c=>c.id)])).rows.map(r=>[r.id,r.name]):[]);
      for(const x of s.craftsmen.values()){
        if(isCraftsmanNickname(x.name)&&savedNicknames.get(x.id)?.trim().toLowerCase()!==x.name.trim().toLowerCase())await assertNicknameAvailable(client,x.name,x.id);
        await up("INSERT INTO public.craftsmen(id,user_id,name,description,phone,phone_visible,city_id,profession_id,latitude,longitude,working_hours,status,bank_account,financial_terms_version,financial_terms_accepted_at,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::craftsman_status,$13,$14,$15,$16,$17) ON CONFLICT(id) DO UPDATE SET user_id=EXCLUDED.user_id,name=EXCLUDED.name,description=EXCLUDED.description,phone=EXCLUDED.phone,phone_visible=EXCLUDED.phone_visible,city_id=EXCLUDED.city_id,profession_id=EXCLUDED.profession_id,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,working_hours=EXCLUDED.working_hours,status=EXCLUDED.status,bank_account=EXCLUDED.bank_account,financial_terms_version=EXCLUDED.financial_terms_version,financial_terms_accepted_at=EXCLUDED.financial_terms_accepted_at,updated_at=EXCLUDED.updated_at",[x.id,x.userId,x.name,x.description||'',x.phone,x.phoneVisible,x.cityId,x.professionId,x.latitude,x.longitude,JSON.stringify(x.workingHours||{}),x.status,x.bankAccount||null,x.financialTermsVersion||null,x.financialTermsAcceptedAt||null,x.createdAt,x.updatedAt]);
        for(const p of x.photos||[]){photoIds.push(p.id);await up("INSERT INTO public.craftsman_photos(id,craftsman_id,url,is_primary,display_order,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET craftsman_id=EXCLUDED.craftsman_id,url=EXCLUDED.url,is_primary=EXCLUDED.is_primary,display_order=EXCLUDED.display_order,updated_at=EXCLUDED.updated_at",[p.id,x.id,p.url,p.isPrimary,p.displayOrder,p.createdAt,p.updatedAt]);}
      }
      await sync('craftsmen','id',[...s.craftsmen.keys()]); await sync('craftsman_photos','id',photoIds);
      for(const [id,x] of s.craftsmanDrafts) await up("INSERT INTO public.craftsman_drafts(user_id,step,data,updated_at) VALUES($1,$2,$3::jsonb,$4) ON CONFLICT(user_id) DO UPDATE SET step=EXCLUDED.step,data=EXCLUDED.data,updated_at=EXCLUDED.updated_at",[id,x.step,JSON.stringify(x.data||{}),x.updatedAt]);
      await sync('craftsman_drafts','user_id',[...s.craftsmanDrafts.keys()]);
      for(const [id,x] of s.top15Prices) await up("INSERT INTO public.top15_prices(id,city_id,profession_id,amount_minor,currency,updated_at,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET city_id=EXCLUDED.city_id,profession_id=EXCLUDED.profession_id,amount_minor=EXCLUDED.amount_minor,currency=EXCLUDED.currency,updated_at=EXCLUDED.updated_at,updated_by=EXCLUDED.updated_by",[id,x.cityId,x.professionId,x.amountMinor,x.currency,x.updatedAt,s.users.has(x.updatedBy)?x.updatedBy:null]);
      await sync('top15_prices','id',[...s.top15Prices.keys()]);
      for(const x of s.craftsmanListings.values()) await up("INSERT INTO public.craftsman_listings(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at,grace_ends_at,last_payment_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5::craftsman_status,$6,$7,$8,$9,$10,$11) ON CONFLICT(id) DO UPDATE SET craftsman_id=EXCLUDED.craftsman_id,city_id=EXCLUDED.city_id,profession_id=EXCLUDED.profession_id,status=EXCLUDED.status,starts_at=EXCLUDED.starts_at,expires_at=EXCLUDED.expires_at,grace_ends_at=EXCLUDED.grace_ends_at,last_payment_id=EXCLUDED.last_payment_id,updated_at=EXCLUDED.updated_at",[x.id,x.craftsmanId,x.cityId,x.professionId,x.status,x.startsAt||null,x.expiresAt||null,x.graceEndsAt||null,x.lastPaymentId||null,x.createdAt,x.updatedAt]);
      await sync('craftsman_listings','id',Array.from(s.craftsmanListings.values(), listing => listing.id));
      for(const x of s.top15Reservations.values()) await up("INSERT INTO public.top15_reservations(id,city_id,profession_id,craftsman_id,amount_minor,currency,reserved_at,expires_at,status) VALUES($1,$2,$3,$4,$5,$6,NOW(),to_timestamp($7/1000.0),$8::reservation_status) ON CONFLICT(id) DO UPDATE SET city_id=EXCLUDED.city_id,profession_id=EXCLUDED.profession_id,craftsman_id=EXCLUDED.craftsman_id,amount_minor=EXCLUDED.amount_minor,currency=EXCLUDED.currency,expires_at=EXCLUDED.expires_at,status=EXCLUDED.status",[x.id,x.cityId,x.professionId,x.craftsmanId,x.amountMinor,x.currency,x.expiresAt,x.status==='PAID'?'CONFIRMED':x.status==='EXPIRED'?'EXPIRED':x.status==='CANCELLED'?'CANCELLED':x.status==='CANDIDATE'?'CANDIDATE':'PENDING']);
      await sync('top15_reservations','id',[...s.top15Reservations.keys()]);
      for(const x of s.top15Memberships.values()) await up("INSERT INTO public.top15_memberships(id,city_id,profession_id,craftsman_id,status,starts_at,expires_at,created_at) VALUES($1,$2,$3,$4,$5::membership_status,$6,$7,$6) ON CONFLICT(id) DO UPDATE SET city_id=EXCLUDED.city_id,profession_id=EXCLUDED.profession_id,craftsman_id=EXCLUDED.craftsman_id,status=EXCLUDED.status,starts_at=EXCLUDED.starts_at,expires_at=EXCLUDED.expires_at",[x.id,x.cityId,x.professionId,x.craftsmanId,x.status,x.startsAt,x.expiresAt]);
      await sync('top15_memberships','id',[...s.top15Memberships.keys()]);
      for(const x of s.paymentIntents.values()) await up("INSERT INTO public.payment_intents(id,reservation_id,craftsman_id,provider,amount_minor,currency,idempotency_key,status,created_at,updated_at,financial_terms_version,financial_terms_accepted_at,product_type,service_starts_at,service_ends_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::payment_status,$9,$9,$10,$11,$12,$13,$14) ON CONFLICT(id) DO UPDATE SET reservation_id=EXCLUDED.reservation_id,craftsman_id=EXCLUDED.craftsman_id,provider=EXCLUDED.provider,amount_minor=EXCLUDED.amount_minor,currency=EXCLUDED.currency,idempotency_key=EXCLUDED.idempotency_key,status=EXCLUDED.status,updated_at=NOW(),financial_terms_version=EXCLUDED.financial_terms_version,financial_terms_accepted_at=EXCLUDED.financial_terms_accepted_at,product_type=EXCLUDED.product_type,service_starts_at=EXCLUDED.service_starts_at,service_ends_at=EXCLUDED.service_ends_at",[x.id,x.reservationId||null,x.craftsmanId||null,x.providerId,x.amountMinor,x.currency,x.idempotencyKey,x.status,x.createdAt,x.financialTermsVersion||null,x.financialTermsAcceptedAt||null,x.productType||null,x.serviceStartsAt||null,x.serviceEndsAt||null]);
      await sync('payment_intents','id',[...s.paymentIntents.keys()]);
      for(const x of s.advertisements.values()) await up("INSERT INTO public.advertisements(id,company_name,phone_number,password,expires_at,image_url,target_url,is_active,payment_status,terms_accepted,price_gel,days_duration,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT(id) DO UPDATE SET company_name=EXCLUDED.company_name,phone_number=EXCLUDED.phone_number,password=EXCLUDED.password,expires_at=EXCLUDED.expires_at,image_url=EXCLUDED.image_url,target_url=EXCLUDED.target_url,is_active=EXCLUDED.is_active,payment_status=EXCLUDED.payment_status,terms_accepted=EXCLUDED.terms_accepted,price_gel=EXCLUDED.price_gel,days_duration=EXCLUDED.days_duration,updated_at=EXCLUDED.updated_at",[x.id,x.company_name,x.phone_number,x.password||'',x.expires_at,x.image_url||'',x.target_url||'',x.is_active,x.payment_status,x.terms_accepted,x.price_gel||0,x.days_duration||30,x.created_at,x.updated_at]);
      await sync('advertisements','id',[...s.advertisements.keys()]);
      await this.saveRows(client,'support_messages',s.supportMessages,(x)=>[x.id,x.craftsmanId,x.sender,x.body,x.flaggedForHuman,x.createdAt],"INSERT INTO public.support_messages(id,craftsman_id,sender,body,flagged_for_human,created_at) VALUES($1,$2,$3::chat_sender_type,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET body=EXCLUDED.body,flagged_for_human=EXCLUDED.flagged_for_human");
      await this.saveRows(client,'ai_reports',s.aiReports,(x)=>[x.id,x.type,x.craftsmanId||null,x.craftsmanName||null,x.periodFrom||null,x.periodTo||null,JSON.stringify(x.content||{}),x.createdAt],"INSERT INTO public.ai_reports(id,report_type,craftsman_id,craftsman_name,period_from,period_to,content,created_at) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT(id) DO UPDATE SET content=EXCLUDED.content,report_type=EXCLUDED.report_type");
      await this.saveRows(client,'audit_logs',s.auditLog,(x)=>[x.id,x.actorType,x.actorId,x.action,x.targetType,x.targetId||null,x.reason||null,x.createdAt],"INSERT INTO public.audit_logs(id,actor_type,actor_id,action,target_type,target_id,reason,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET action=EXCLUDED.action,reason=EXCLUDED.reason");
      await this.saveRows(client,'listing_purge_logs',s.listingPurgeLog,(x)=>[x.id,x.craftsmanId,x.cityId,x.professionId,x.purgedAt,x.reason],"INSERT INTO public.listing_purge_logs(id,craftsman_id,city_id,profession_id,purged_at,reason) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET reason=EXCLUDED.reason");
      this.connected=true; this.connectionError=null; await client.query('COMMIT');
    } catch(e:any) { await client.query('ROLLBACK').catch(()=>undefined); this.connected=false; this.connectionError=e.message; throw e; }
    finally { client.release(); }
  }

  // Parameterized multi-row INSERTs replace one network round trip per record.
  // No cache: every snapshot still reconciles against the authoritative database.
  private async batchUpsert(client: PoolClient, sql: string, rows: any[][]): Promise<void> {
    if (!rows.length) return;
    const match = sql.match(/^(INSERT INTO public\.([a-z_][a-z0-9_]*)\([^)]*\) VALUES)\(([\s\S]*?)\)( ON CONFLICT[\s\S]+)$/);
    if (!match) throw new Error('Unsupported runtime persistence statement.');
    const [, prefix, table, tuple, conflict] = match;
    const width = rows[0].length;
    const maxRows = Math.min(200, Math.floor(60000 / width));
    if (!width || !maxRows) throw new Error('Invalid runtime persistence row.');
    // Avoid rewriting unchanged rows/WAL. Preserve the original conflict-update
    // column list; NOW() bookkeeping changes only when business fields change.
    const updates = [...conflict.matchAll(/\b([a-z_]+)=EXCLUDED\.([a-z_]+)/g)];
    const unchanged = updates.length ? ` WHERE (${updates.map(([, column])=>`${table}.${column}`).join(',')}) IS DISTINCT FROM (${updates.map(([, , column])=>`EXCLUDED.${column}`).join(',')})` : '';
    let batch: any[][] = [];
    let ids = new Set<unknown>();
    const execute = async () => {
      if (!batch.length) return;
      const tuples = batch.map((_, index) => '(' + tuple.replace(/\$(\d+)/g, (_all, parameter) => '$' + (Number(parameter) + index * width)) + ')');
      await client.query(prefix + tuples.join(',') + conflict + unchanged, batch.flat());
      batch = []; ids = new Set();
    };
    for (const row of rows) {
      if (row.length !== width) throw new Error('Inconsistent runtime persistence row.');
      // Duplicate IDs must retain the original sequential upsert semantics,
      // including the first inserted created_at and subsequent limited updates.
      if (batch.length === maxRows || ids.has(row[0])) await execute();
      batch.push(row); ids.add(row[0]);
    }
    await execute();
  }

  private async saveRows<T extends {id:string}>(client:PoolClient,table:string,rows:T[],values:(x:T)=>any[],sql:string):Promise<void> {
    await this.batchUpsert(client,sql,rows.map(values));
    // Offer audit entries are written transactionally alongside their durable
    // campaign ledger, independently of the older in-memory audit collection.
    await client.query('DELETE FROM public.'+table+' WHERE NOT (id=ANY($1::text[]))'+(table==='audit_logs'?" AND target_type IS DISTINCT FROM 'TOP15_OFFER' AND target_type IS DISTINCT FROM 'AGENT_SESSION' AND target_type IS DISTINCT FROM 'GUIDED_REGISTRATION'":''),[rows.map((x)=>x.id)]);
  }

  getStatus() { return { databaseConfigured:Boolean(this.pool), databaseConnected:this.connected }; }
  async checkDatabaseHealth(): Promise<boolean> {
    if (!this.pool) {
      this.connected = false;
      return false;
    }
    const probeSequence = ++this.healthProbeSequence;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const probe = this.db().connect().then(async (client) => {
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL statement_timeout = '3000ms'");
        await client.query('SELECT 1');
        await client.query('COMMIT');
        return true;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    });
    try {
      await Promise.race([
        probe,
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Database health check timed out')), 4000);
        }),
      ]);
      if (probeSequence === this.healthProbeSequence) {
        this.connected = true;
        this.connectionError = null;
      }
      return true;
    } catch (error: any) {
      if (probeSequence === this.healthProbeSequence) {
        this.connected = false;
        this.connectionError = error?.message || 'Database health check failed';
      }
      return false;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  async close() { await this.saveQueue; await this.pool?.end(); }
}

export const storage = new StorageService();

const superAdminAgentRetentionInterval = setInterval(() => {
  if (process.env.NODE_ENV === 'production' && !storage.isDeploymentWriterClaimed()) return;
  void storage.pruneSuperAdminAgentMessages().catch(() => {
    console.warn('[MASTER_BOY] Could not apply superadmin agent chat retention cleanup.');
  });
}, 60 * 60 * 1000);
superAdminAgentRetentionInterval.unref?.();

if (process.env.NODE_ENV !== 'production') void storage.pruneSuperAdminAgentMessages().catch(() => {
  console.warn('[MASTER_BOY] Could not apply superadmin agent chat retention cleanup.');
});


