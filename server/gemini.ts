import {publicRentalSearchReply} from './rental-agent-context.js';
import {retryTransientChat} from './ai-chat-retry.js';
import {providerInput,providerText} from './agent-provider-privacy.js';
import { GoogleGenAI, ThinkingLevel, HarmCategory, HarmBlockThreshold } from '@google/genai';
import { db } from './db.js';
import { Language } from './types.js';
import {storage} from './storage.js';
import {agentInstructions, redactAgentText} from './agent-rules.js';
import {agentSecrets, buildAgentContext, filterAgentReply} from './agent-context.js';
import {registrationGuidance,publicCraftsmanSearchReply} from './agent-guidance.js';
import {isBogCheckoutAvailable} from './bog-checkout-flow.js';

let aiClient: GoogleGenAI | null = null;

export function getAiClient(): GoogleGenAI | null {
  const apiKey = db.geminiApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
    });
  }
  return aiClient;
}

export function resetAiClient(newKey?: string) {
  if (newKey) {
    db.geminiApiKey = newKey;
  }
  aiClient = null;
}

export type AIProviderName = 'gemini' | 'openai';
export type AIProviderFailureKind =
  | 'invalid_key'
  | 'access_denied'
  | 'model_unavailable'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'request_rejected'
  | 'unavailable';

export interface AIProviderFailure {
  provider: AIProviderName;
  kind: AIProviderFailureKind;
  status?: number;
}

export type AIProviderCheckResult =
  | { valid: true }
  | { valid: false; failure: AIProviderFailure };

export class AIProviderError extends Error {
  readonly failure: AIProviderFailure;

  constructor(failure: AIProviderFailure) {
    super('The AI provider request could not be completed.');
    this.name = 'AIProviderError';
    this.failure = failure;
  }
}

function getProviderFailure(provider: AIProviderName, error: unknown, statusOverride?: number): AIProviderFailure {
  const value = error as any;
  const nestedError = value?.error || value?.response?.data?.error || {};
  const rawStatus = statusOverride ?? Number(value?.status || value?.response?.status || 0);
  const status = Number.isFinite(rawStatus) && rawStatus > 0 ? rawStatus : undefined;
  const code = String(nestedError?.code || nestedError?.status || value?.code || value?.status || '').toLowerCase();
  const message = String(nestedError?.message || value?.message || '').toLowerCase();
  const detail = code + ' ' + message;

  let kind: AIProviderFailureKind;
  if (
    status === 401 ||
    /invalid_api_key|api[_ ]key.{0,20}(invalid|not valid|revoked)|invalid.{0,20}api[_ ]key|unauthenticated/.test(detail)
  ) {
    kind = 'invalid_key';
  } else if (
    status === 403 ||
    /permission_denied|permission denied|forbidden|api.{0,20}not enabled|not authorized|access denied/.test(detail)
  ) {
    kind = 'access_denied';
  } else if (
    status === 404 ||
    /model.{0,30}(not found|unavailable|does not exist)|model_not_found|unsupported_model/.test(detail)
  ) {
    kind = 'model_unavailable';
  } else if (
    /insufficient_quota|quota.{0,30}(exceeded|exhausted|limit)|billing.{0,20}(limit|hard)/.test(detail)
  ) {
    kind = 'quota_exceeded';
  } else if (
    status === 429 ||
    /rate_limit_exceeded|resource_exhausted|too many requests|rate limit/.test(detail)
  ) {
    kind = 'rate_limited';
  } else if (
    (status !== undefined && status >= 500) ||
    value?.name === 'AbortError' ||
    /timeout|timed out|fetch failed|network|temporarily unavailable/.test(detail)
  ) {
    kind = 'unavailable';
  } else {
    kind = 'request_rejected';
  }

  return { provider, kind, ...(status ? { status } : {}) };
}

export function aiProviderFailureCode(failure: AIProviderFailure): string {
  switch (failure.kind) {
    case 'invalid_key': return 'AI_KEY_INVALID';
    case 'access_denied': return 'AI_PROVIDER_ACCESS_DENIED';
    case 'model_unavailable': return 'AI_PROVIDER_MODEL_UNAVAILABLE';
    case 'rate_limited': return 'AI_PROVIDER_RATE_LIMITED';
    case 'quota_exceeded': return 'AI_PROVIDER_QUOTA_EXCEEDED';
    case 'unavailable': return 'AI_PROVIDER_UNAVAILABLE';
    default: return 'AI_PROVIDER_REQUEST_REJECTED';
  }
}

export function aiProviderFailureStatus(failure: AIProviderFailure): number {
  switch (failure.kind) {
    case 'invalid_key': return 422;
    case 'access_denied': return 403;
    case 'rate_limited':
    case 'quota_exceeded': return 429;
    case 'unavailable': return 503;
    case 'model_unavailable':
    case 'request_rejected':
    default: return 422;
  }
}

function logProviderFailure(provider: AIProviderName, failure: AIProviderFailure, context: string): void {
  console.warn(
    '[MASTER_BOY] ' + provider + ' ' + context + ' failed (category=' + failure.kind +
    (failure.status ? ', HTTP ' + failure.status : '') + ').',
  );
}

export async function testGeminiKey(apiKey: string, model: string): Promise<AIProviderCheckResult> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const testAi = new GoogleGenAI({ apiKey });
    const testPromise = testAi.models.generateContent({
      model,
      contents: 'Reply only OK.',
      config: {
        maxOutputTokens: 16,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Gemini key verification timeout')), 30000);
    });
    const response = await Promise.race([testPromise, timeoutPromise]);
    if (response.text?.trim()) return { valid: true };
    const failure: AIProviderFailure = { provider: 'gemini', kind: 'request_rejected' };
    logProviderFailure('gemini', failure, 'API key verification');
    return { valid: false, failure };
  } catch (error) {
    const failure = getProviderFailure('gemini', error);
    logProviderFailure('gemini', failure, 'API key verification');
    return { valid: false, failure };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function testOpenAIKey(apiKey: string, model: string): Promise<AIProviderCheckResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions: 'Reply with the single word OK.',
        input: 'OK',
        store: false,
        max_output_tokens: 16,
      }),
      signal: controller.signal,
    });
    if (response.ok) return { valid: true };
    const errorBody = await response.json().catch(() => null);
    const failure = getProviderFailure('openai', errorBody, response.status);
    logProviderFailure('openai', failure, 'API key verification');
    return { valid: false, failure };
  } catch (error) {
    const failure = getProviderFailure('openai', error);
    logProviderFailure('openai', failure, 'API key verification');
    return { valid: false, failure };
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateAIText(input:string,instructions='',jsonOutput=false,options:{publicChat?:boolean;reliableChat?:boolean;privateSuperAdmin?:boolean}={}):Promise<string> {
  // Sanitize what leaves Master Boy once, before any provider or retry.
  const secrets=[
    ...agentSecrets(),
    ...[...db.users.values()].map(user=>user.phone),
    ...[...db.craftsmen.values()].flatMap(profile=>[profile.phone,profile.bankAccount ?? '']),
    db.recipientAccount.iban,
  ];
  input=providerInput(input,secrets);
  instructions=providerText(instructions,secrets);
  if(options.publicChat||options.reliableChat)return retryTransientChat(remainingMs=>generateAITextOnce(input,instructions,jsonOutput,{...options,timeoutMs:remainingMs}),options.privateSuperAdmin?{budgetMs:60000}:{});
  return generateAITextOnce(input,instructions,jsonOutput,options);
}

async function generateAITextOnce(
  input: string,
  instructions = '',
  jsonOutput = false,
  options: {publicChat?:boolean;reliableChat?:boolean;privateSuperAdmin?:boolean;timeoutMs?:number} = {},
): Promise<string> {
  if (db.providerConfig.ai.selectedProvider === 'openai') {
    const apiKey = db.openAiApiKey || process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error('The selected OpenAI API key is not configured.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs??30000);
    try {
      const requestBody: Record<string, unknown> = {
        model: db.providerConfig.ai.openaiModel || process.env.OPENAI_MODEL || (() => { throw new Error('OpenAI model is not configured.'); })(),
        instructions,
        input,
        store: false,
        max_output_tokens: options.privateSuperAdmin ? 6000 : options.publicChat ? 1600 : 800,
      };
      const sendRequest = () => fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      const response = await sendRequest();
      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const failure = getProviderFailure('openai', errorBody, response.status);
        logProviderFailure('openai', failure, 'generation');
        throw new AIProviderError(failure);
      }
      const data: any = await response.json();
      const refusal=(data.output||[]).flatMap((item:any)=>item.content||[]).find((part:any)=>part.type==='refusal'&&typeof part.refusal==='string')?.refusal;
      if(options.publicChat&&refusal?.trim())return JSON.stringify({type:'message',message:refusal});
      const outputText = (data.output || [])
        .flatMap((item: any) => item.content || [])
        .filter((part: any) => part.type === 'output_text' && typeof part.text === 'string')
        .map((part: any) => part.text)
        .join('\n') || data.output_text || '';
      if (typeof outputText !== 'string' || !outputText.trim()) {
        throw new AIProviderError({ provider: 'openai', kind: 'request_rejected' });
      }
      return outputText.trim();
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      const failure = getProviderFailure('openai', error);
      logProviderFailure('openai', failure, 'generation');
      throw new AIProviderError(failure);
    } finally {
      clearTimeout(timeout);
    }
  }

  if (db.providerConfig.ai.selectedProvider !== 'gemini') {
    throw new Error('No AI provider is selected.');
  }
  const client = getAiClient();
  if (!client) throw new Error('The selected Gemini API key is not configured.');
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const controller=new AbortController();
  try {
    const generatePromise = client.models.generateContent({
      model: db.providerConfig.ai.geminiModel || process.env.GEMINI_MODEL || (() => { throw new Error('Gemini model is not configured.'); })(),
      contents: input,
      config: {
        ...((options.publicChat||options.reliableChat)?{abortSignal:controller.signal,httpOptions:{timeout:options.timeoutMs??30000,retryOptions:{attempts:1}}}:{}),
        ...(instructions ? { systemInstruction: instructions } : {}),
        ...(jsonOutput ? { responseMimeType: 'application/json' } : {}),
        ...(options.publicChat ? {maxOutputTokens:2048,safetySettings:[HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,HarmCategory.HARM_CATEGORY_HATE_SPEECH,HarmCategory.HARM_CATEGORY_HARASSMENT,HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT].map(category=>({category,threshold:HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE}))} : {}),
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {controller.abort();reject(new Error('Gemini response timeout'));}, options.timeoutMs??30000);
    });
    const response = await Promise.race([generatePromise, timeoutPromise]);
    if (!response.text?.trim()) {
      throw new AIProviderError({ provider: 'gemini', kind: 'request_rejected' });
    }
    return response.text.trim();
  } catch (error) {
    if (error instanceof AIProviderError) throw error;
    const failure = getProviderFailure('gemini', error);
    logProviderFailure('gemini', failure, 'generation');
    throw new AIProviderError(failure);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

interface SupportReplyResult {
  reply: string;
  flaggedForHuman: boolean;
  disputeCreated?: boolean;
}

export async function generateSupportReply(
  craftsmanId: string,
  userMessage: string,
  lang: Language
): Promise<SupportReplyResult> {
  const craftsman = db.craftsmen.get(craftsmanId);
  const craftsmanName = craftsman ? craftsman.name : 'ხელოსანი';

  // Check if financial dispute keywords are present
  const disputeKeywords = [
    'დამექვითა', 'დაბრუნება', 'ჩამოჭრა', 'დავა', 'გადახდა ვერ', 'შეცდომა გადახდისას', 'დამიბრუნეთ',
    'списали', 'возврат', 'оплата не прошла', 'ошибка платежа', 'верните деньги', 'спор',
    'refund', 'charge', 'money lost', 'payment failed', 'dispute', 'double charge', 'charged twice'
  ];

  const lowerMsg = userMessage.toLowerCase();
  const isFinancialDispute = disputeKeywords.some(keyword => lowerMsg.includes(keyword));

  let replyText = '';

  if (db.providerConfig.ai.configured) {
    try {
      const actor=craftsman&&db.users.get(craftsman.userId);
      if(!actor||actor.status!=='ACTIVE'||!actor.roles.includes('CRAFTSMAN'))throw new Error('AGENT_ACCESS_DENIED');
      const rules=await storage.loadAgentRoleRules();
      const secrets=agentSecrets();
      // This endpoint is the craftsman's support view, even for a mixed-role account.
      const snapshot=buildAgentContext({...actor,roles:['CRAFTSMAN']},userMessage);
      const instructions=agentInstructions('CRAFTSMAN',lang,filterAgentReply(rules.CRAFTSMAN,{...actor,roles:['CRAFTSMAN']}))+
        '\nFor a payment dispute, explain that the existing support process flags it for human review. Do not claim to refund or change a payment.';
      const raw=await generateAIText(JSON.stringify({message:redactAgentText(userMessage,secrets),snapshot,
        paymentAvailable:isBogCheckoutAvailable(),financialDispute:isFinancialDispute,registrationGuidance:await registrationGuidance(lang,{...actor,roles:['CRAFTSMAN']},userMessage)}),instructions,true,{reliableChat:true});
      let parsed:any;try{parsed=JSON.parse(raw);}catch{parsed=null;}
      replyText=await publicRentalSearchReply(raw,lang)??publicCraftsmanSearchReply(raw,lang)??filterAgentReply(typeof parsed?.message==='string'?parsed.message:raw,{...actor,roles:['CRAFTSMAN']}).slice(0,4000);
    } catch {
      console.warn('Configured AI provider failed, using the built-in support reply.');
    }
  }

  // Fallback if client is unavailable or failed
  if (!replyText) {
    if (isFinancialDispute) {
      if (lang === 'ka') {
        replyText = `მოგესალმებით ${craftsmanName}. თქვენი შეტყობინება გადახდასთან ან თანხასთან დაკავშირებით დაფიქსირდა და გადაეცა ადამიანურ ადმინისტრაციას. ადმინისტრატორი განიხილავს ტრანზაქციას და მალე დაგიკავშირდებათ.`;
      } else if (lang === 'ru') {
        replyText = `Здравствуйте, ${craftsmanName}. Ваше обращение по поводу платежа или средств зафиксировано и передано администрации. Администратор проверит историю транзакций и свяжется с вами.`;
      } else {
        replyText = `Hello ${craftsmanName}. Your message regarding payments or funds has been flagged and escalated to human administrators. An admin will review the transaction records and follow up.`;
      }
    } else {
      if (lang === 'ka') {
        replyText = `მოგესალმებით ${craftsmanName}. MASTER_BOY-ის ადმინისტრაცია: Top 15-ის მიმდინარე ფასი, ხელმისაწვდომობა და გადახდის სტატუსი იხილეთ თქვენს კაბინეტში. პროფილის პარამეტრებში შეგიძლიათ შეცვალოთ სამუშაო საათები და ტელეფონის ხილვადობა.`;
      } else if (lang === 'ru') {
        replyText = `Здравствуйте, ${craftsmanName}. Администрация MASTER_BOY: Текущая цена, доступность и статус оплаты ТОП-15 показаны в вашем кабинете. В профиле вы можете настроить часы работы и видимость номера телефона.`;
      } else {
        replyText = `Hello ${craftsmanName}. MASTER_BOY Administration: Your dashboard shows the current TOP 15 price, availability and payment status. You can also edit your profile, working hours, and phone visibility.`;
      }
    }
  }

  let disputeCreated = false;
  if (isFinancialDispute) {
    // Generate dispute report per §3.7
    const disputeId = `rep-dispute-${Date.now()}`;
    db.aiReports.unshift({
      id: disputeId,
      type: 'DISPUTE',
      craftsmanId,
      craftsmanName,
      periodFrom: new Date().toISOString().split('T')[0],
      periodTo: new Date().toISOString().split('T')[0],
      content: {
        craftsmanId,
        craftsmanName,
        phone: craftsman?.phone,
        messageSnippet: userMessage.substring(0, 300),
        disputeStatus: 'PENDING_HUMAN_REVIEW',
        aiAssessment: 'Craftsman reported potential payment anomaly or refund inquiry. Flagged for review.',
      },
      createdAt: new Date().toISOString(),
    });
    disputeCreated = true;
  }

  // Audit log entry for AI_ADMIN
  db.auditLog.unshift({
    id: `audit-${Date.now()}`,
    actorType: 'AI_ADMIN',
    actorId: 'ai-autonomous-agent',
    action: isFinancialDispute ? 'SUPPORT_REPLY_DISPUTE_ESCALATED' : 'SUPPORT_REPLY_SENT',
    targetType: 'CRAFTSMAN',
    targetId: craftsmanId,
    reason: `Support inquiry handled (${lang})`,
    createdAt: new Date().toISOString(),
  });

  return {
    reply: replyText,
    flaggedForHuman: isFinancialDispute,
    disputeCreated,
  };
}

function parseReportJson(value: string): any {
  const cleaned = value.trim()
    .replace(/^\u0060{3}(?:json)?\s*/i, '')
    .replace(/\s*\u0060{3}$/i, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* use Georgian fallback */ }
    }
    return null;
  }
}

function hasGeorgianText(value: unknown): value is string {
  return typeof value === 'string' && /[\u10A0-\u10FF]/.test(value);
}

function reportFallback(type: 'ACCOUNTING' | 'RECOMMENDATIONS' | 'HEALTH', totalCraftsmen: number, activeMemberships: number, activeSessions: number): string {
  if (type === 'ACCOUNTING') {
    return [
      'ფინანსური ანგარიში',
      'ანგარიშში ნაჩვენებია მხოლოდ ხელმისაწვდომი დათვლები. შემოსავლისა და დაბრუნებების მონაცემები აქ არ არის დადასტურებული.',
      'ხელოსნების რაოდენობა: ' + totalCraftsmen,
      'აქტიური Top 15 წევრობები: ' + activeMemberships,
    ].join('\n');
  }
  if (type === 'RECOMMENDATIONS') {
    return [
      'სისტემის რეკომენდაციები',
      'შეადარე ხელოსნების რაოდენობა წინა პერიოდს.',
      'შეადარე აქტიური Top 15 წევრობები წინა პერიოდს.',
      'გადაამოწმე გადახდების სტატუსი შესაბამის საბანკო ჩანაწერებში.',
    ].join('\n');
  }
  return [
    'სისტემის მდგომარეობის ანგარიში',
    'აქტიური სესიები: ' + activeSessions,
    'მუშაობის დრო, ბაზის პასუხის სისწრაფე და შეცდომების მაჩვენებელი ამ ანგარიშში არ იზომება.',
  ].join('\n');
}

export async function generatePeriodicReport(type: 'ACCOUNTING' | 'RECOMMENDATIONS' | 'HEALTH'): Promise<string> {
  const totalCraftsmen = Array.from(db.craftsmen.values()).filter(craftsman => craftsman.status !== 'DELETED').length;
  const activeMemberships = db.getActiveTop15Memberships().length;
  const activeSessions = db.sessions.size;
  const fallback = reportFallback(type, totalCraftsmen, activeMemberships, activeSessions);
  if (!db.providerConfig.ai.configured) return fallback;

  try {
    const reportText = await generateAIText(
      'შექმენი ' + (type === 'ACCOUNTING' ? 'ფინანსური' : type === 'RECOMMENDATIONS' ? 'რეკომენდაციების' : 'სისტემის მდგომარეობის') +
        ' მოკლე ანგარიში MASTER_BOY აპლიკაციისთვის. ხელოსნების რაოდენობაა ' + totalCraftsmen +
        ', აქტიური Top 15 წევრობებია ' + activeMemberships + ', აქტიური სესიებია ' + activeSessions +
        '. ყველა ადამიანისთვის განკუთვნილი ტექსტი დაწერე ქართულად. გამოიყენე მხოლოდ მოცემული მონაცემები, არ გამოიგონო შემოსავალი, uptime, latency ან სხვა მაჩვენებელი. დააბრუნე მხოლოდ JSON ობიექტი ფორმით {"title":"ქართული სათაური","summary":"ქართული შეჯამება","recommendations":["ქართული რეკომენდაცია"]}.',
      'ანგარიში სრულად ქართულ ენაზე დაწერე. რიცხვითი ფაქტები გამოიყენე მხოლოდ მოთხოვნაში მოცემული მონაცემებიდან. მხოლოდ ვალიდური JSON დააბრუნე.',
      true,
    );
    const report = parseReportJson(reportText);
    if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('Invalid report format.');

    const title = hasGeorgianText(report.title) ? report.title.trim() : '';
    const summary = hasGeorgianText(report.summary) ? report.summary.trim() : '';
    const recommendations = Array.isArray(report.recommendations)
      ? report.recommendations.filter(hasGeorgianText).map((item: string) => item.trim()).filter(Boolean).slice(0, 6)
      : [];
    if (!title && !summary && recommendations.length === 0) throw new Error('Report text was not returned in Georgian.');

    const lines = [title || (type === 'ACCOUNTING' ? 'ფინანსური ანგარიში' : type === 'RECOMMENDATIONS' ? 'სისტემის რეკომენდაციები' : 'სისტემის მდგომარეობის ანგარიში')];
    if (summary) lines.push(summary);
    if (type === 'ACCOUNTING') {
      lines.push('ხელოსნების რაოდენობა: ' + totalCraftsmen);
      lines.push('აქტიური Top 15 წევრობები: ' + activeMemberships);
    } else if (type === 'HEALTH') {
      lines.push('აქტიური სესიები: ' + activeSessions);
    }
    if (recommendations.length > 0) {
      lines.push('რეკომენდაციები:');
      lines.push(...recommendations.map((item: string) => '• ' + item));
    }
    return lines.join('\n');
  } catch (error) {
    console.warn('[MASTER_BOY] Configured AI provider failed to generate a Georgian report (' +
      (error instanceof Error ? error.name : 'unknown') + '); using Georgian fallback.');
    return fallback;
  }
}

