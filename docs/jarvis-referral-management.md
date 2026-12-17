# Jarvis and the fixed TOP 15 referral campaign

The production campaign has only enable/disable controls. The owner still sets
ordinary TOP 15 tariffs separately for each city/profession. No campaign price,
budget, fee, date or category inputs are required.

- The system maintains fourteen concurrent randomly selected active primary TOP 15
  invitation holders, or all eligible members when fewer than fourteen exist. Vacated
  rights rotate randomly through the existing minute worker; enabling fills
  vacancies immediately. Historical groups are not counted as active slots. New invitations and code
  registrations are rejected once the inviter TOP 15 timer expires, including
  previously copied links. Accepted referral rights remain protected. The
  superadmin TOP 15 member cards display current invitation eligibility.
- A newly referred craftsman's first eligible primary TOP 15 purchase pays 70%
  of its CURRENT ordinary tariff, rounded up to a tetri. At 10 GEL it is 7 GEL.
  The server derives the discount from immutable registration attribution;
  clients cannot supply their own price or another person's discount.
- Three first eligible live bank-confirmed discounted activations, after the
  existing seven-day payment/dispute/identity review, earn one 30-day extension.
  Automatic redemption extends the current membership if its primary listing
  covers the entire term; otherwise the earned reward stays available under the
  existing listing/paid-reactivation rules. Paid receipt dates never change.
- Pause stops new attribution. Existing bindings, accepted discounts, memberships,
  earned rewards and 180-day listing timers remain intact.
- Free TOP 15 offer activation and referral campaign activation are mutually
  exclusive. Their status changes share SQL locks and refresh the cabinet.
  Already accepted obligations remain valid after switching.
- Additional professions and restaurants keep their existing rules and are
  excluded from referral discounts/rewards. Ordinary tariffs remain independent.

Jarvis knows these rules. It can prepare only a fixed toggle proposal for this
program. Existing authenticated superadmin confirmation or an authenticated
majority of all active unblocked ordinary admins in the shared chat authorizes
execution. Text, role claims and duplicate votes cannot authorize an operation.
Legacy pilot records remain readable and retain their original terms.

Apply 20261217000300_simple_referral_discount.sql before deploying the change.
It adds program metadata and a durable reservation discount snapshot; existing
memberships and payment periods are not rewritten. Run npm run test:referrals,
the existing registration/payment audit and the required GitHub checks.
