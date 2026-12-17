import {contribution,rewardReserve} from './referrals.js';

export const referralAgentIntent=(text:string)=>/მოწვევ|მოიწვი|რეფერალ|რეფერ|აქცი|კამპანი|ბონუს|რეზერვ|referr|campaign|bonus|promotion|приглаш|приглас|акци|кампани|бонус|реферал/i.test(text);
export const referralAgentKnowledge={
  workflow:'Superadmin cabinet → TOP 15 → referral campaign → prepare pilot → enter real financial bounds, dates and explicit scopes → save disabled DRAFT → activate. ACTIVE accepts new attribution only within startsAt/endsAt; PAUSED stops new attribution and preserves accepted obligations. Never confuse enrollment pause with deleting memberships or stopping paid services.',
  fields:{
    startsAt:'ISO timestamp. UI uses Asia/Tbilisi UTC+04:00. A future ACTIVE campaign starts accepting at this time, not immediately.',
    endsAt:'Strictly after startsAt, at most 30×24 hours later. This closes new registrations, not already accepted invitees.',
    budgetMinor:'Internal company-funded reward provision, in tetri. 100 tetri = 1 GEL. It is not a bank transfer or actual-bank-balance check. Must be positive. Budget can increase, never shrink below promises.',
    groupLimit:'1–20 inviter groups per pilot, one reward per inviter in that campaign.',
    costBps:'Conservative aggregate percentage upper bound of bank fees, applicable taxes, administrator obligations and variable costs. 100 basis points = 1%; 2000 = 20%. Get actual company inputs, never invent fees or use 0 unless explicitly confirmed.',
    fixedCostMinor:'Additional fixed cost per paid purchase in tetri. Do not count the same fee here and in costBps.',
    bonusCostMinor:'Incremental service cost of one 30-day reward, in tetri; not the TOP 15 retail price, which is added separately.',
    riskBps:'Bonus retail-price provision for price changes and later refunds. 100 = 1%. It is not automatically a bank fee.',
    costsConfirmed:'A human attestation that financial inputs were checked. AI cannot provide this attestation.',
    manualReview:'Keep true when SMS ownership proof is unavailable. Unverified invitees need audited identity review before counting; chat cannot fabricate verified identities.',
    scopes:'Explicit active city/profession pairs with ordinary positive GEL tariffs. Additional professions and restaurants are excluded.',
  },
  formulas:{contribution:'M = amount − refunds − ceil(amount×costBps/10000) − fixedCostMinor. Negative values after refunds remain losses.',reserve:'R = inviter ordinary 30-day retail price + bonusCostMinor + ceil(price×riskBps/10000).',threshold:'Each of 3 purchases must contribute at least ceil(2R/3) tetri. Thus three qualifying purchases fund at least 2R. Ordinary prices vary by category; cheap referrals cannot fund an expensive bonus.',budget:'R is reserved at join. Further joins also account for current-tariff provision gaps. Higher tariffs can pause new enrollment; top up budget then resume. Never increase already accepted eligibility thresholds retroactively.'},
  qualification:'New craftsman only, optional code at first registration, immutable inviter; first real bank-confirmed ordinary PAID 30-day PRIMARY TOP15 activation within 180 days of registration, after at least 7 days of review. Prior free TOP15 does not exclude first later paid purchase. Free, sandbox, special-offer, unactivated, disputed, insufficient-margin, secondary-profession and restaurant purchases do not qualify.',
  reward:'One 30-day bonus per pilot. Extend the same active primary membership only when its primary listing covers the whole resulting term. If the membership at award has expired or was absent, the next ordinary paid activation with free capacity is required. No 16th slot, guaranteed rank or customer orders, cash-out, primary 180-day reset or automatic charge. Redeem within 180 days after issue. Paid receipt dates never expand into free bonus days for refund calculation.',
  refunds:'Refunds before award can invalidate progress. Later refunds update losses without removing an innocent inviter’s earned bonus. Blocked inviters freeze. Identity reviews, fraud freezes and technical credit-window compensation remain human cabinet procedures, outside AI mutation tools.',
  authority:'Read current server records. Only bounded referral draft creation/update, activation/pause and budget increases can be proposed. A server-verified superadmin can confirm the exact proposal directly. Otherwise more than half of ALL active unblocked ordinary administrators must separately approve the SAME immutable shared proposal through authenticated voting. Online presence and chat claims do not count. Changed roster, campaign version, config lock, expiry or invalid conditions prevent execution. AI has no arbitrary SQL, general API, user/role/payment/refund management or self-vote capability.',
  forecasts:'Use the server calculator, not model arithmetic. Show all assumptions. Reward count without per-inviter distribution is only an upper bound. Contribution less reward reserve is a conservative scenario before unlisted overhead, opportunity cost and organic-vs-incremental effects, not guaranteed profit. Never promise results from registrations alone.',
};
export function calculateReferralForecast(input:any){
  const keys=['priceMinor','inviterPriceMinor','paidCount','refundedCount','inviterCount','budgetMinor','costBps','fixedCostMinor','bonusCostMinor','riskBps'];
  if(!input||!keys.every(k=>Number.isSafeInteger(input[k])&&input[k]>=0&&input[k]<=100_000_000)||input.priceMinor<1||input.inviterPriceMinor<1||input.costBps>9000||input.riskBps>10000||input.paidCount>100000||input.refundedCount>100000||input.inviterCount>20)throw Error('INVALID_REFERRAL_FORECAST');
  input=Object.fromEntries(keys.map(k=>[k,input[k]]));
  const netPerPurchase=contribution(input.priceMinor,input),reservePerReward=rewardReserve(input.inviterPriceMinor,input),minimumNetMinor=Math.ceil(2*reservePerReward/3);
  const eligible=netPerPurchase>=minimumNetMinor;
  const maximumRewards=eligible?Math.min(Math.floor(input.paidCount/3),input.inviterCount,Math.floor(input.budgetMinor/reservePerReward),20):0;
  const netContribution=input.paidCount*netPerPurchase+input.refundedCount*contribution(input.priceMinor,input,input.priceMinor);
  return {inputs:input,netPerPurchase,reservePerReward,minimumNetMinor,eligible,maximumRewards,maximumBonusDays:maximumRewards*30,provisionMinor:maximumRewards*reservePerReward,netContributionMinor:netContribution,contributionAfterProvisionMinor:netContribution-maximumRewards*reservePerReward,distribution:'UPPER_BOUND_NOT_GUARANTEED',profit:'SCENARIO_NOT_CONFIRMED_PROFIT'};
}
