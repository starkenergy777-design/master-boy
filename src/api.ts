import type {RentalJarvisSelection} from '../server/shared/holiday-rental.js';
import {measure} from './growthAnalytics.js';
import type {PublicJarvisQuota} from './publicJarvisRetention.js';
import { Language, User, Advertisement, AdminTop15Member } from './types.js';
import { localizeApiError } from './i18n.js';
import type { PlatformInformation } from './platformInformation.js';
import { FINANCIAL_TERMS_VERSION } from './financialTerms.js';

export type TvOrder={id:string;state:'PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';amountMinor:number;durationDays:number;currency:'GEL';redirectUrl?:string;expiresAt:string|null;resumable?:boolean};
export type AccessBlockMode = 'partial' | 'full';
export type CraftsmanBlockReport = {
  schemaVersion:1;caseId:string;accountId:string;blockedAt:string|null;blockedBy:string|null;mode:AccessBlockMode;
  profiles:{id:string;name:string;cityId:string;professionId:string}[];
  phones:string[];bankAccounts:string[];
  observations:{ip:string|null;browserReference:string;firstSeen:string;lastSeen:string}[];
  recordedAt:string;accessedBy:string;reportId:string;checksumSha256?:string;
};
class ApiClient {
  private baseUrl = '/api/v1';
  // Legacy in-memory bearer support for API-only consumers; the PWA uses the cookie.
  private token: string | null = null;
  private browserSession = false;
  private lang: Language = 'ka';

  constructor() {
    // Discard the older PWA's durable credential. One sign-in upgrades old sessions.
    localStorage.removeItem('mb_session_token');
    this.browserSession = localStorage.getItem('mb_browser_session') === '1';
    // A localized public URL determines its own language, independently of saved preferences.
    let pageLang: Language | undefined;
    try { pageLang = JSON.parse(document.getElementById('mb-public-page')?.textContent || '{}').language; } catch {}
    const savedLang = (pageLang && ['ka', 'ru', 'en'].includes(pageLang) ? pageLang : localStorage.getItem('mb_lang')) as Language;
    if (savedLang && ['ka', 'ru', 'en'].includes(savedLang)) {
      this.lang = savedLang;
    }
  }

  setLanguage(lang: Language) {
    this.lang = lang;
    localStorage.setItem('mb_lang', lang);
  }

  getLanguage(): Language {
    return this.lang;
  }

  setToken(token: string | null) {
    this.setBrowserSession(false);
    this.token = token;
  }

  setBrowserSession(authenticated: boolean) {
    this.token = null;
    this.browserSession = authenticated;
    if (authenticated) localStorage.setItem('mb_browser_session', '1');
    else localStorage.removeItem('mb_browser_session');
  }

  getToken(): string | null {
    // This marker is only used to choose an in-app view; it is not a credential.
    return this.token || (this.browserSession ? 'browser-session' : null);
  }

  async request<T = any>(
    path: string,
    options: RequestInit & { idempotencyKey?: string } = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Accept-Language': this.lang,
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    } else {
      headers['X-Master-Boy-Browser'] = 'session-v1';
    }

    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const isGet = !options.method || options.method.toUpperCase() === 'GET';
    const post=options.method?.toUpperCase()==='POST';
    const craftRegistration=post&&['/auth/craftsman/register','/craftsmen/register','/auth/register'].includes(path);
    const restaurantRegistration=post&&path==='/auth/restaurant/register';
    if(craftRegistration){
      measure('craft_registration_submit');
      measure(headers['X-Master-Boy-Registration']?'craft_guided_submit':'craft_standard_submit');
    }
    if(restaurantRegistration)measure('restaurant_registration_submit');
    if(post&&path==='/top15/pay')measure('craft_top15_submit');
    if(post&&path==='/restaurants/me/top15')measure('restaurant_top15_submit');
    if(post&&/^\/card-colors\/craftsman\/[^/]+\/purchase$/.test(path))measure('craft_color_submit');
    if(post&&/^\/card-colors\/restaurant\/[^/]+\/purchase$/.test(path))measure('restaurant_color_submit');
    const maxRetries = isGet ? 2 : 0;
    let lastError: any = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(`${this.baseUrl}${path}`, {
          ...options,
          credentials: 'same-origin',
          headers,
        });

        if (!response.ok) {
          // If server is starting up (502, 503, 504), retry if attempts remain
          if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < maxRetries) {
            await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)));
            continue;
          }

          let errData: any = {};
          try {
            errData = await response.json();
          } catch (e) {
            errData = { message: response.statusText };
          }
          const error: any = new Error(localizeApiError(this.lang, errData.code, errData.message || 'API request failed'));
          error.status = response.status;
          error.code = errData.code;
          error.data = errData;
          throw error;
        }

        const result=await response.json();
        if(craftRegistration){
          if(result.redirectUrl)measure('craft_registration_checkout');
          else if(result.sessionEstablished===true||result.craftsman?.id)measure('craft_registration_success');
        }
        if(restaurantRegistration){if(result.sessionEstablished===true)measure('restaurant_registration_success');else if(result.payment?.redirectUrl)measure('restaurant_registration_checkout');}
        if(isGet&&/^\/auth\/restaurant\/registration-payment\/[a-f0-9-]{36}$/i.test(path)&&result.state==='ACTIVE')measure('restaurant_registration_success');
        if(post&&/^\/payments\/bog\/[a-f0-9-]{36}\/status$/i.test(path)&&result.kind==='REGISTRATION'&&result.status==='SUCCEEDED')measure('craft_registration_success');
        return result;
      } catch (err: any) {
        if(craftRegistration)measure('craft_registration_error');
        if(restaurantRegistration)measure('restaurant_registration_error');
        lastError = err;
        // Network error during cold start -> retry if GET
        if (attempt < maxRetries && (!err.status || err.status >= 500)) {
          await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)));
          continue;
        }
        if (!err?.status) {
          throw new Error(localizeApiError(this.lang, undefined, err?.message || 'Network error'));
        }
        throw err;
      }
    }

    throw lastError;
  }

  // Public Endpoints
  getCities() {
    return this.request('/cities');
  }

  getProfessions() {
    return this.request('/professions');
  }

  search(cityId?: string, professionId?: string, page = 1, size = 20) {
    const params = new URLSearchParams();
    if (cityId) params.append('cityId', cityId);
    if (professionId) params.append('professionId', professionId);
    params.append('page', page.toString());
    params.append('size', size.toString());
    return this.request(`/search?${params.toString()}`);
  }

  getCraftsman(id: string, professionId?:string) {
    return this.request('/craftsmen/'+encodeURIComponent(id)+(professionId?'?professionId='+encodeURIComponent(professionId):''));
  }

  getCraftsmanRegistrationPrice(cityId?: string, professionId?: string) {
    const query = cityId && professionId ? '?' + new URLSearchParams({cityId,professionId}) : '';
    return this.request<{ amountMinor: number; currency: string }>('/craftsmen/registration-price'+query);
  }

  getTop15Price(cityId: string, professionId: string) {
    return this.request(`/top15/price?cityId=${cityId}&professionId=${professionId}`);
  }

  getBackendConfig() {
    return this.request('/config/backend');
  }

  getMerchantDisclosure() {
    return this.request<{ legalName: string; identificationCode: string; address: string; phone: string; email: string; configured: boolean; termsVersion: string }>('/merchant-disclosure');
  }

  getPlatformInformation() {
    return this.request<PlatformInformation>('/platform-information');
  }

  // Auth
  requestOtp(phone: string) {
    return this.request('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  verifyOtp(challengeId: string, code: string) {
    return this.request('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ challengeId, code }),
    });
  }

  loginWithPassword(phone: string, password: string, autoSignIn?: {userId:string;signal?:AbortSignal}) {
    return this.request('/auth/password/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password, ...(autoSignIn?{craftsmanAutoSignIn:true,expectedUserId:autoSignIn.userId}:{}) }),
      ...(autoSignIn?.signal?{signal:autoSignIn.signal}:{}),
    });
  }

  logout() {
    return this.request('/auth/logout', { method: 'POST' });
  }

  getMe() {
    return this.request<User>('/auth/me');
  }

  updateAdminPhone(currentPassword: string, phone: string) {
    return this.request<{ success: boolean; user: User }>('/admin/me/phone', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, phone }),
    });
  }

  updateAdminPassword(currentPassword: string, newPassword: string) {
    return this.request<{ success: boolean }>('/admin/me/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  // Craftsman
  saveDraft(step: number, data: any) {
    return this.request('/craftsmen/me/draft', {
      method: 'PUT',
      body: JSON.stringify({ step, data }),
    });
  }

  registerCraftsman(data?: any) {
    return this.request('/craftsmen/register', {
      method: 'POST',
      body: JSON.stringify(data || {}),
    });
  }

  directRegisterCraftsman(data: any) {
    return this.request('/auth/craftsman/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  getBogPaymentStatus(id: string, checkoutProof?: string) {
    return this.request<{ id: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REVIEW'; kind: 'REGISTRATION' | 'LISTING' | 'TOP15' | 'ADDITIONAL_PROFESSION'; redirectUrl?: string }>(`/payments/bog/${encodeURIComponent(id)}/status`, {
      method: 'POST', body: JSON.stringify({ checkoutProof }),
    });
  }

  getPendingBogPayments() {
    return this.request<Array<{ id: string; kind: 'LISTING' | 'TOP15' | 'ADDITIONAL_PROFESSION' }>>('/payments/bog/pending');
  }

  payAdditionalProfession(data:{professionId:string;bankAccount:string;financialTermsAccepted:boolean;financialTermsVersion:string},key:string) {
    return this.request<{id:string;status:string;redirectUrl?:string}>('/craftsmen/me/professions/pay',{
      method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(data),
    });
  }

  getMyCraftsman() {
    return this.request('/craftsmen/me');
  }

  getFinancialTermsConsent() {
    return this.request<{ required: boolean; accepted: boolean; termsVersion: string; disclosureConfigured: boolean }>('/craftsmen/me/financial-terms');
  }

  acceptFinancialTerms() {
    return this.request<{ accepted: boolean; termsVersion: string; acceptedAt: string }>('/craftsmen/me/financial-terms/accept', { method: 'POST', body: JSON.stringify({}) });
  }

  updateMyCraftsman(updates: any) {
    return this.request('/craftsmen/me', {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  getCraftsmanListing() {
    return this.request('/craftsmen/me/listing');
  }

  payCraftsmanListing(providerId: string, financialTermsAccepted: boolean) {
    return this.request('/craftsmen/me/listing/pay', {
      method: 'POST',
      headers: {
        'Idempotency-Key': `idem-list-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
      body: JSON.stringify({ providerId, financialTermsAccepted, financialTermsVersion: FINANCIAL_TERMS_VERSION }),
    });
  }

  renewCraftsmanListing(providerId: string, financialTermsAccepted: boolean) {
    return this.request('/craftsmen/me/listing/renew', {
      method: 'POST',
      headers: {
        'Idempotency-Key': `idem-renew-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
      body: JSON.stringify({ providerId, financialTermsAccepted, financialTermsVersion: FINANCIAL_TERMS_VERSION }),
    });
  }

  getListingPrice() {
    return this.request('/admin/listing/price');
  }

  getRegistrationTariffs() {
    return this.request<{amountMinor:number;currency:string;overrides: Array<{cityId:string|null;professionId:string|null;amountMinor:number}>}>('/admin/listing/registration-tariffs');
  }

  updateRegistrationTariff(cityId:string|null, professionId:string|null, amountMinor:number|null, replaceAll=false) {
    return this.request<{cityId:string|null;professionId:string|null;amountMinor:number|null}>('/admin/listing/registration-tariffs', {
      method:'PUT', body:JSON.stringify({cityId,professionId,amountMinor,replaceAll}),
    });
  }

  updateListingPrice(amountMinor: number) {
    return this.request('/admin/listing/price', {
      method: 'PUT',
      body: JSON.stringify({ amountMinor }),
    });
  }

  addPhoto(url: string, isPrimary = false) {
    return this.request('/craftsmen/me/photos', {
      method: 'POST',
      body: JSON.stringify({ url, isPrimary }),
    });
  }

  updatePhoto(photoId: string, url: string) {
    return this.request(`/craftsmen/me/photos/${encodeURIComponent(photoId)}`, {
      method: 'PUT',
      body: JSON.stringify({ url }),
    });
  }

  deletePhoto(photoId: string) {
    return this.request(`/craftsmen/me/photos/${photoId}`, {
      method: 'DELETE',
    });
  }

  getTop15Availability(cityId: string, professionId: string) {
    return this.request(`/top15/availability?cityId=${cityId}&professionId=${professionId}`);
  }

  reserveTop15Slot(cityId: string, professionId: string, quote?: {amountMinor:number;specialOffer?:import('../server/types.js').Top15OfferSnapshot|null}, bankAccount?: string) {
    if(quote?.amountMinor===0)measure('craft_top15_submit');
    return this.request('/top15/reserve', {
      method: 'POST',
      body: JSON.stringify({ cityId, professionId, specialOffer:quote?.specialOffer, expectedAmountMinor:quote?.amountMinor, bankAccount }),
    });
  }

  getPaymentProviders() {
    return this.request('/top15/providers');
  }

  payTop15(reservationId: string, providerId: string, idempotencyKey: string, financialTermsAccepted: boolean) {
    return this.request('/top15/pay', {
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify({ reservationId, providerId, financialTermsAccepted, financialTermsVersion: FINANCIAL_TERMS_VERSION }),
    });
  }

  getMyMemberships() {
    return this.request('/top15/me/memberships');
  }

  getTop15Offers() {
    return this.request<import('../server/types.js').Top15Offer[]>('/admin/top15/offers');
  }
  saveTop15Offer(input: {cityId:string|null;professionId:string|null;amountMinor:number;limit:number;durationMonths:number;version?:number;confirmPause?:object[]}, id?:string) {
    return this.request<{id:string}>(`/admin/top15/offers${id ? '/'+encodeURIComponent(id) : ''}`,{method:id?'PUT':'POST',body:JSON.stringify(input)});
  }
  setTop15OfferStatus(id:string, version:number, status:'ACTIVE'|'PAUSED',confirmPause?:object[]) {
    return this.request(`/admin/top15/offers/${encodeURIComponent(id)}/status`,{method:'PATCH',body:JSON.stringify({version,status,confirmPause})});
  }

  getSupportMessages(after?: string) {
    return this.request(`/support/messages${after ? `?after=${after}` : ''}`);
  }

  getMyFinancialPayments() {
    return this.request('/financial/payments');
  }

  getMyFinancialCases() {
    return this.request('/financial/cases');
  }

  createFinancialCase(paymentIntentId: string, reason: string, description: string) {
    return this.request('/financial/cases', { method: 'POST', body: JSON.stringify({ paymentIntentId, reason, description }) });
  }

  getAdminFinancialCases() {
    return this.request('/admin/financial/cases');
  }

  reviewFinancialCase(id: string, status: string, decisionReason: string, approvedRefundMinor: number | null, providerRefundReference: string) {
    return this.request(`/admin/financial/cases/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status, decisionReason, approvedRefundMinor, providerRefundReference }) });
  }

  sendSupportMessage(text: string) {
    return this.request('/support/messages', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  }

  // Admin
  getAdmins() {
    return this.request<User[]>('/admin/admins');
  }

  createAdmin(payload: { phone: string; password: string; adminSharePercent: number }) {
    return this.request<User>('/admin/admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getAdminCraftsmen(query = '', status = '', page = 1, size = 50) {
    return this.request(`/admin/craftsmen?query=${encodeURIComponent(query)}&status=${encodeURIComponent(status)}&page=${page}&size=${size}`);
  }

  getCraftsmanBlockReport(id:string, action:'view'|'export', signal?:AbortSignal) {
    return this.request<CraftsmanBlockReport>(`/admin/craftsmen/${encodeURIComponent(id)}/access-block/${action}`,{method:'POST',cache:'no-store',signal});
  }

  getAdminUsers(query = '', page = 1) {
    return this.request(`/admin/users?query=${query}&page=${page}`);
  }

  getCraftsmanAccessBlockWarnings(signal?:AbortSignal) {
    return this.request<{profileIds:string[]}>('/admin/craftsmen/access-block-warnings',{cache:'no-store',signal});
  }

  blockUser(id: string, mode?:AccessBlockMode) {
    return this.request(`/admin/users/${id}/block`, { method: 'PUT', ...(mode?{body:JSON.stringify({mode})}:{}) });
  }

  unblockUser(id: string) {
    return this.request(`/admin/users/${id}/unblock`, { method: 'PUT' });
  }

  deleteCraftsman(id: string) {
    return this.request(`/admin/craftsmen/${id}`, { method: 'DELETE' });
  }

  getAdminTop15Prices() {
    return this.request('/admin/top15/prices');
  }

  getAdminTop15Members() {
    return this.request<AdminTop15Member[]>('/admin/top15/members');
  }

  updateTop15Price(cityId: string, professionId: string, amountMinor: number) {
    return this.request('/admin/top15/prices', {
      method: 'PUT',
      body: JSON.stringify({ cityId, professionId, amountMinor }),
    });
  }

  updateBulkTop15Prices(cityId:string|null,professionId:string|null,amountMinor:number,expectedCategories:number) {
    return this.request<{prices:Array<{cityId:string;professionId:string;amountMinor:number;currency:string;updatedAt:string;updatedBy:string}>}>('/admin/top15/prices/bulk',{
      method:'PUT',body:JSON.stringify({cityId,professionId,amountMinor,expectedCategories,confirmed:true}),
    });
  }

  getAnalytics() {
    return this.request('/admin/analytics');
  }

  getReports(type = '', page = 1) {
    return this.request(`/admin/reports?type=${type}&page=${page}`);
  }

  generateReport(type: string) {
    return this.request('/admin/reports/generate', {
      method: 'POST',
      body: JSON.stringify({ type }),
    });
  }

  getAuditLog() {
    return this.request('/admin/audit-log');
  }

  // Super Admin
  getProviders(type: string) {
    return this.request<any[]>(`/admin/providers/${type}`);
  }

  addProvider(type: string, data: any) {
    return this.request(`/admin/providers/${type}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  updatePaymentProvider(id: string, data: any) {
    return this.request<{ success: true; provider: { id: string; name: string; isActive: boolean; clientId?: string; secretKeyConfigured?: boolean } }>(`/admin/providers/payment/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  verifyBogCredentials(clientId: string, secretKey: string, environment: 'live' | 'sandbox') {
    return this.request<{ verified: true }>('/admin/providers/payment/prov-bog/verify', {
      method: 'POST',
      body: JSON.stringify({ clientId, secretKey, environment }),
    });
  }

  updateAiProvider(provider: 'gemini' | 'openai', apiKey?: string, model?: string) {
    return this.request('/admin/providers/ai', {
      method: 'PUT',
      body: JSON.stringify({ provider, apiKey, model }),
    });
  }

  getAiProviderStatus() {
    return this.request('/admin/providers/ai/status');
  }

  async getPublicJarvisSession() {
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
    try{return await this.request<{quota:PublicJarvisQuota}>('/public/jarvis/session',{cache:'no-store',signal:controller.signal});}
    finally{clearTimeout(timeout);}
  }

  sendPublicJarvisMessage(message: string, history: Array<{role:'user'|'assistant';content:string}>, signal?: AbortSignal, conversationId?:string, context?:'holiday_rentals', rentalSelection?:RentalJarvisSelection) {
    return this.request<{name:'jarvis';avatar:string;message:string;expiresAt:string;quota:PublicJarvisQuota}>('/public/jarvis/chat', {method:'POST',body:JSON.stringify({message,history,...(conversationId?{conversationId}:{}),...(context?{context}:{}),...(rentalSelection?{rentalSelection}:{})}),signal});
  }

  getSuperAdminAgent() {
    return this.request<{ enabled: boolean; rules: string; messages: Array<{ role: 'user' | 'assistant'; content: string; createdAt: string }> }>('/admin/agent');
  }

  getAgentRoleRules() {
    return this.request<{rules: import('../server/agent-rules.js').AgentRoleRules}>('/admin/agent/rules');
  }

  saveAgentRoleRule(role: import('../server/agent-rules.js').AgentRuleRole, rules: string) {
    return this.request<{rules: import('../server/agent-rules.js').AgentRoleRules}>(`/admin/agent/rules/${role}`, {method:'PUT',body:JSON.stringify({rules})});
  }

  sendAdministratorAssistantMessage(message: string,history?:Array<{role:string;content:string}>) {
    return this.request<{message:string;role:'ADMIN'}>('/admin/assistant/chat', {method:'POST',body:JSON.stringify({message,history})});
  }

  updateSuperAdminAgent(settings: { enabled?: boolean; rules?: string }) {
    return this.request('/admin/agent/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  sendSuperAdminAgentMessage(message: string) {
    return this.request('/admin/agent/chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  clearSuperAdminAgentChat() {
    return this.request('/admin/agent/chat', {
      method: 'DELETE',
    });
  }

  getRecipientAccount() {
    return this.request('/admin/payment/recipient-account');
  }

  updateRecipientAccount(data: any) {
    return this.request('/admin/payment/recipient-account', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  getConfigLock() {
    return this.request('/admin/config/lock');
  }

  activateConfigLock() {
    return this.request('/admin/config/lock', { method: 'POST' });
  }

  unlockConfig(credential: string) {
    return this.request('/admin/config/unlock', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
  }

  migrateBootstrap(newPhone: string, newPassword: string, otpCode: string) {
    return this.request('/admin/bootstrap/migrate', {
      method: 'POST',
      body: JSON.stringify({ newPhone, newPassword, otpCode }),
    });
  }

  getBootstrapStatus() {
    return this.request('/admin/bootstrap/status');
  }

  // --- Advertisements & Partner System ---
  getAdminAds() {
    return this.request<Advertisement[]>('/admin/advertisements');
  }

  createAdminAd(payload: { company_name?: string; phone_number: string; password: string; days?: number; price_gel?: number }) {
    return this.request('/admin/advertisements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateAdminAd(id: string, payload: any) {
    return this.request(`/admin/advertisements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  blockAndDeleteAdminAd(id: string) {
    return this.request(`/admin/advertisements/${id}/block-and-delete`, {
      method: 'POST',
    });
  }

  getPartnerAd() {
    return this.request<{ ad: Advertisement & {days_duration?:number;paidStartsAt?:string}; paymentAvailable?: boolean;orders?:TvOrder[];termsVersion?:string }>('/partner/ad');
  }

  acceptPartnerTerms() {
    return this.request('/partner/accept-terms', { method: 'POST' });
  }

  payPartnerAd(payload:{requestKey:string;expectedAmountMinor:number;expectedDurationDays:number;termsVersion:string}) {
    return this.request<TvOrder>('/partner/pay', { method: 'POST', body:JSON.stringify(payload) });
  }
  partnerPaymentStatus(id:string) {
    return this.request<TvOrder>('/partner/pay/'+encodeURIComponent(id)+'/status',{method:'POST',body:'{}'});
  }

  updatePartnerAd(payload: { company_name?: string; image_url?: string; target_url?: string }) {
    return this.request('/partner/ad', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  getPersistenceStatus() {
    return this.request<{
      databaseConfigured: boolean;
      databaseConnected: boolean;
      lastCheck: string;
      config: any;
    }>('/admin/persistence/status');
  }
}

export const api = new ApiClient();

