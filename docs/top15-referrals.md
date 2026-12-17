# TOP 15 referral pilot — operation and release notes

This additive extension implements the approved v2 referral project. It does not
restart the primary 180-day listing timer or change ordinary prices, slot
competition, bank verification, restaurants or additional-profession entitlements.

## Cabinet placement

- Super administrator: existing **TOP 15** cabinet section → **TOP 15 referral
  campaign**, collapsed by default. Campaign creation, cost assumptions, budget,
  categories, activation/pause, identity reviews and participant review controls
  are inside that section.
- Eligible craftsman: a collapsed **Invite craftsmen — 30 bonus days** block
  beside the existing TOP 15 controls. It shows only their code, progress and
  rewards. All three interface languages are supported.
- Both registration paths: optional referral-code dialog at final review,
  before submission. A shared `?mb_ref=...` link survives App URL normalization
  in page memory; no persistent browser tracking is added. The first standard
  registration step retains its existing layout.

## Financial configuration

New campaigns are **DRAFT**, never automatically activated by migration/startup.
Enter actual conservative cost bounds before activation:

- `costBps`: aggregate percentage ceiling for bank charges, applicable taxes,
  administrator remuneration obligations and other variable costs; one percent
  is 100 basis points. Do not count a cost twice.
- `fixedCostMinor`: fixed incremental cost per purchase, in tetri.
- `bonusCostMinor`: incremental service cost of one reward, in tetri.
- `riskBps`: provision against bonus-price changes and later refunds.
- `budgetMinor`: funded pilot obligation limit, in tetri; `groupLimit` is at most 20.
- `scopes`: explicitly selected active city/profession ordinary paid tariffs.

For ordinary price `P`, contribution is `P − ceil(P × costBps / 10000) − fixedCostMinor − refunds`.
It may be negative after a refund; reports preserve that loss.
For inviter price `B`, reserve `R = B + bonusCostMinor + ceil(B × riskBps / 10000)`.
Each of three qualifying purchases must contribute at least `ceil(2R / 3)` tetri.
The campaign reserves R atomically when the inviter joins. No unbudgeted new group
can join. One account can earn one 30-day reward in a pilot; no unlimited stacking.

Cost confirmation is an administrator attestation, not automatic bank-fee discovery.
Recheck outstanding liabilities before increasing ordinary tariffs: existing earned
30-day promises are honored under their original conditions. The configured risk
provision and available company funds must cover changes. Contribution is not
incremental profit; compare against an untreated cohort and account for displaced
paid capacity, support and losses before expanding the pilot.

The worker pauses new enrollment if higher current tariffs exceed the provision
and remaining budget. New joins account for that exposure without raising an
already accepted participant's threshold. Superadmin can increase the budget with
an audited version check, then resume enrollment. Expired campaigns pause automatically.

## Attribution and settlement

Only new craftsman registration binds a code. Both forms use the same SQL logic.
Phone verification is derived from the server-consumed SMS proof, never a client
boolean. With SMS disabled, explicit superadmin identity review and an audit reason
are required before counting that participant. Same IP/device alone is not a ban.

An identity HMAC, rather than a plaintext phone, prevents reward recycling after
account deletion while permitting ordinary same-phone registration without a code.
It uses the existing server encryption secret with a separate HMAC domain; that
secret must be stable and stay server-side. Bindings/audits are financial/fraud
evidence: apply the platform's documented retention and erasure policy before
opening enrollment. They do not store passwords, card numbers or IBANs.

A pending paid registration holds its accepted attribution through campaign pause.
A genuinely failed, never-completed registration can retry; a completed/deleted
account cannot recycle the same identity into another referral. Successful bank
receipts and actual primary TOP 15 membership creation produce a durable unique
event in the existing transaction. The existing periodic reconciliation worker
processes at most 60 events and 100 conversion reviews per pass. No AI/bank call
is made by the referral worker.

Only the first real live-bank paid primary TOP 15 activation qualifies. The earlier
free activation does not prevent it. A zero receipt, sandbox receipt, special-offer
purchase, additional profession, insufficient contribution, unresolved case or
money without service does not qualify. Activation must occur within 180 days of
registration. Maturity is at least seven days, not a statutory refund deadline.
New code registrations close at the configured campaign end (up to 30 days);
already accepted invitees retain their full window.

## Reward and refund safeguards

Use extends the same active membership by 30 days under the existing category
lock and persistence queue. It requires the primary listing to cover the entire
resulting term. It creates no 16th place and no bank payment. After the membership
that existed at reward issue expires, a subsequent ordinary paid activation is
required before redemption. If there was no active membership at issue, the same
paid-activation requirement applies. Redemption is available for 180 days after issue.

The original paid receipt's service start/end and amount are never rewritten.
Paid unused-time refunds therefore use the original paid period; bonus time has
zero cash refund value. Refunds before issue can invalidate the conversion;
later refunds update loss reporting without charging or taking an earned reward
away from an innocent inviter. Blocked inviters are frozen; superadmin can review
and restore the original state, with a reason, after the account is eligible.
No control can fabricate bank payment success or directly grant an unearned reward.

For a verified technical outage, superadmin can restore 1–30 days of an existing
earned reward's redemption window with a reason and an idempotent request key.
This does not increase the 30-day service bonus or modify any paid term. An expired
earned credit first re-reserves its budget; a never-earned group cannot use this
operation. Total manual extensions are capped at 180 days per reward.

Expired unearned groups/unused credits release their reserved budget. Used rewards
remain committed expenditure. Pending legitimate bank registrations, processing
events and unsettled conversion reviews are not discarded by ordinary expiry.
Pause preserves existing attribution, outstanding rewards and audit history.

## Verification and release

- `npm run build`
- `npm run audit` (existing roles, bank, persistence, deployment fencing and slots)
- `npm run test:referrals` (isolated PGlite/HTTP plus headless browser; no real funds)
- Existing guided/ordinary registration, mobile theme, staff cabinet navigation,
  additional professions, restaurant and agent regressions.

Browser coverage includes Georgian/Russian/English at 320×568, 390×844, 768×1024
and 1440×900, cabinet nesting, disabled unsafe controls, text/control bounds, both
registration dialogs and code survival after canonical URL normalization.

Apply only `migrations/20261216000100_top15_referrals.sql` through the existing
migration procedure after checking backups and required GitHub checks. It adds
private backend tables, RLS, explicit grants and deployment-writer fences, plus
two receipt triggers. It rewrites no existing business records and enables no
campaign. A real gateway sandbox/end-to-end environment is still a separate
release check; isolated receipt fixtures are not real bank transactions.

Application code tolerates the migration being absent while the campaign is unused.
Operational rollback pauses enrollment and keeps reconciliation for accepted
obligations running. Do not drop the tables or erase earned rights on rollback.
