export type Role = 'CRAFTSMAN' | 'ADMIN' | 'SUPER_ADMIN' | 'AD_PARTNER' | 'RESTAURANT_OWNER' | 'EVENT_OWNER' | 'ACCOUNTANT';
export type ActorType = 'USER' | 'AI_ADMIN';
export type CraftsmanStatus = 'ACTIVE' | 'UNPAID_DRAFT' | 'EXPIRED' | 'PURGED' | 'BLOCKED' | 'DELETED';
export type ListingStatus = 'UNPAID_DRAFT' | 'ACTIVE' | 'EXPIRED' | 'PURGED' | 'BLOCKED';
export type Language = 'ka' | 'ru' | 'en';

export interface Advertisement {
  id: string;
  company_name: string; // Official legal entity/brand name (REQUIRED)
  phone_number: string;
  password?: string;
  expires_at: string; // ISO Timestamp
  image_url: string;
  target_url: string;
  is_active: boolean;
  payment_status: 'paid' | 'pending';
  terms_accepted: boolean;
  price_gel?: number;
  days_duration?: number;
  created_at: string;
  updated_at: string;
}

export interface AdvertisementPublic {
  id: string;
  company_name: string;
  image_url: string;
  target_url: string;
  expires_at: string;
}

export interface LocalizedString {
  ka: string;
  ru: string;
  en: string;
}

export interface City {
  id: string;
  name: LocalizedString;
  isActive: boolean;
  lat: number;
  lng: number;
}

export interface Profession {
  id: string;
  name: LocalizedString;
}

export interface WorkingHours {
  monday?: string | null;
  tuesday?: string | null;
  wednesday?: string | null;
  thursday?: string | null;
  friday?: string | null;
  saturday?: string | null;
  sunday?: string | null;
}

export interface CraftsmanPhoto {
  id: string;
  craftsmanId: string;
  url: string;
  displayOrder: number;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CraftsmanListing {
  id: string;
  craftsmanId: string;
  cityId: string;
  professionId: string;
  status: ListingStatus;
  startsAt?: string | null;
  expiresAt?: string | null; // starts_at + 180 days
  graceEndsAt?: string | null; // expires_at + 30 days
  lastPaymentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListingPrice {
  amountMinor: number;
  currency: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ListingPurgeLog {
  id: string;
  craftsmanId: string;
  cityId: string;
  professionId: string;
  purgedAt: string;
  reason: string;
}

export interface Craftsman {
  id: string;
  userId: string;
  name: string;
  description: string;
  phone: string;
  phoneVisible: boolean;
  latitude: number | null;
  longitude: number | null;
  workingHours: WorkingHours | null;
  status: CraftsmanStatus;
  cityId: string;
  professionId: string;
  bankAccount?: string | null;
  financialTermsVersion?: string | null;
  financialTermsAcceptedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  photos: CraftsmanPhoto[];
}

export interface CraftsmanPublic {
  isAdditionalProfession?: boolean;
  id: string;
  name: string;
  fullName?: string;
  description: string;
  phone?: string | null;
  phoneVisible: boolean;
  workingHours: WorkingHours | null;
  cityId: string;
  cityName: string;
  professionId: string;
  professionName: string;
  status: CraftsmanStatus;
  photos: CraftsmanPhoto[];
  primaryPhotoUrl?: string;
  isTop15?: boolean;
  highlightUntil?: string;
}

export interface CraftsmanDraft {
  step: number;
  data: Record<string, any>;
  updatedAt: string;
}

export interface User {
  id: string;
  phone: string;
  password?: string;
  roles: Role[];
  status: 'ACTIVE' | 'BLOCKED' | 'DELETED';
  createdAt: string;
  adminSharePercent?: number | null;
}

export interface Top15Price {
  cityId: string;
  professionId: string;
  amountMinor: number;
  currency: string;
  updatedAt: string;
  updatedBy: string;
}

export type ReferralDiscount={bindingId:string;campaignId:string;baseAmountMinor:number;amountMinor:number;percent:30};
export interface Top15Reservation {
  referralDiscount?: ReferralDiscount | null;
  specialOffer?: Top15OfferSnapshot | null;
  id: string;
  craftsmanId: string;
  cityId: string;
  professionId: string;
  amountMinor: number;
  currency: string;
  expiresAt: number; // Unix timestamp ms
  status: 'CANDIDATE' | 'HELD' | 'PAID' | 'EXPIRED' | 'CANCELLED';
}

export interface Top15Membership {
  specialOffer?: Top15OfferSnapshot | null;
  id: string;
  craftsmanId: string;
  cityId: string;
  cityName: string;
  professionId: string;
  professionName: string;
  startsAt: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED';
}

export interface Top15OfferSnapshot {
  id: string;
  version: number;
  amountMinor: number;
  currency: string;
  durationMonths: number;
}

export interface Top15Offer extends Top15OfferSnapshot {
  cityId: string | null;
  professionId: string | null;
  limit: number;
  used: number;
  pending: number;
  remaining: number;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  createdAt: string;
  updatedAt: string;
}

export interface PaymentProvider {
  id: string;
  name: string;
  code: 'bog' | 'stripe' | 'flitt';
  icon: string;
  isActive: boolean;
}

export interface PaymentIntent {
  id: string;
  reservationId: string;
  craftsmanId: string | null;
  providerId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  status: 'SUCCEEDED' | 'FAILED' | 'PENDING';
  createdAt: string;
  financialTermsVersion?: string | null;
  financialTermsAcceptedAt?: string | null;
  productType?: 'LISTING' | 'TOP15' | null;
  serviceStartsAt?: string | null;
  serviceEndsAt?: string | null;
  bankPaymentId?: string | null;
  providerCheckout?: BogCheckout | null;
}

export interface BogCheckout {
  referralDiscount?: ReferralDiscount | null;
  specialOffer?: Top15OfferSnapshot | null;
  kind: 'REGISTRATION' | 'LISTING' | 'TOP15' | 'ADDITIONAL_PROFESSION';
  professionId?: string;
  environment: 'live' | 'sandbox';
  redirectUrl?: string;
  phone?: string;
  proofHash?: string;
  guidedRegistrationId?: string;
  registration?: { user: User; craftsman: Craftsman; existingUser?: boolean; referral?: import('./referral-types.js').ReferralRegistration };
  needsReview?: boolean;
  processedAmountMinor?: number;
  verifiedRefundMinor?: number;
}

export interface ChatMessage {
  id: string;
  craftsmanId: string;
  sender: 'CRAFTSMAN' | 'AI_ADMIN';
  body: string;
  flaggedForHuman: boolean;
  createdAt: string;
}

export interface AiReport {
  id: string;
  type: 'ACCOUNTING' | 'RECOMMENDATIONS' | 'HEALTH' | 'DISPUTE';
  craftsmanId?: string | null;
  craftsmanName?: string | null;
  periodFrom?: string | null;
  periodTo?: string | null;
  content: Record<string, any>;
  createdAt: string;
}

export interface AdminAuditLog {
  id: string;
  actorType: ActorType;
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface ProviderConfig {
  payment: {
    id: string;
    name: string;
    apiKeyMasked: string;
    apiKey?: string;
    secretKey?: string;
    clientId?: string;
    webhookSecret?: string;
    isActive: boolean;
  }[];
  sms: { id: string; provider: string; senderId: string; isActive: boolean }[];
  email: { id: string; provider: string; host: string; isActive: boolean }[];
  ai: {
    configured: boolean;
    verifiedAt: string | null;
    lastCallOk: boolean;
    provider: string;
    selectedProvider: 'gemini' | 'openai' | null;
    geminiConfigured: boolean;
    openaiConfigured: boolean;
    geminiModel?: string;
    openaiModel?: string;
  };
}

export interface RecipientAccount {
  iban: string;
  bankName: string;
  beneficiary: string;
  taxNumber: string;
  updatedAt: string;
}

// Public merchant disclosure required by the payment provider.  This is kept
// separate from the receiving IBAN so bank-account data is never published.
export interface MerchantDisclosure {
  legalName: string;
  identificationCode: string;
  address: string;
  phone: string;
  email: string;
  updatedAt: string;
}

export interface ConfigLock {
  locked: boolean;
  lockedUntil: string | null;
  lockedAt: string | null;
  unlockCredentialHash?: string;
}
