export const REFERRAL_TERMS = 'master-boy-referrals-v2';
export const SIMPLE_REFERRAL_INVITER_LIMIT = 14;
export const REFERRAL_DAY = 86_400_000;
export type ReferralScope = {cityId:string;professionId:string};
export type ReferralCampaignInput = {
  startsAt:string;endsAt:string;budgetMinor:number;groupLimit:number;
  costBps:number;fixedCostMinor:number;bonusCostMinor:number;riskBps:number;
  costsConfirmed:boolean;manualReview:boolean;scopes:ReferralScope[];
};
export type ReferralCampaign = ReferralCampaignInput & {
  program?:'LEGACY'|'SIMPLE_V1';discountBps?:number;
  id:string;status:'DRAFT'|'ACTIVE'|'PAUSED';version:number;committedMinor:number;
  groups:number;rewards:number;used:number;termsVersion:string;contributionMinor:number;refundedMinor:number;
};
export type ReferralRegistration = {code:string;phoneVerified:boolean};
export type ReferralSummary = {
  program?:'LEGACY'|'SIMPLE_V1';
  available:boolean;canJoin:boolean;pausedByFreeTariff?:boolean;campaignId?:string;code?:string;status?:string;rewardId?:string;canShare?:boolean;
  history?:Array<{rewardId:string;code:string;status:string;progress:number;pending:number;rewardExpiresAt:string|null}>;
  progress?:number;pending?:number;rewardExpiresAt?:string|null;minimumNetMinor?:number;
  eligibleCategories?:ReferralScope[];deadline?:string;termsVersion?:string;
};
