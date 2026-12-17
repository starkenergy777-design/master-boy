# Jarvis referral campaign management

Staff-only extension of the existing referral pilot. No new tariff, enrollment,
bank operation or campaign is enabled by installing this change.

## Use

In the superadmin's private Jarvis chat or the administrator assistant, ask about
the referral campaign. Jarvis receives current campaign settings and aggregate
results, the field dictionary and qualification/reward rules. It can explain
fields and prepare a scenario or proposal. In the shared staff chat, address
Jarvis using its existing invocation names. No additional public access exists.

Forecast arithmetic runs on the server using integer tetri and basis points.
The output lists assumptions, fees on refunds, reward provision and a maximum
possible reward count. It is a scenario, not confirmed profit. Unspecified
financial inputs must be requested rather than guessed.

Open **Campaign proposals** inside the relevant chat to review every parameter.
Confirm the checkbox only after checking actual financial inputs and budget.
Superadmins can confirm directly. Ordinary administrators can vote only in the
shared chat. More than half of all currently ACTIVE ordinary ADMIN accounts
(excluding SUPER_ADMIN) must separately approve the identical proposal.
Online presence is irrelevant. A user has one replaceable vote per proposal.
A superadmin can also reject a shared proposal directly.

Creation saves a disabled DRAFT. Activation is a separate proposal. Existing
campaign safety checks still apply. Supported changes are draft creation/editing,
activation/pause and budget increases. No arbitrary SQL/API, user management,
identity approval, fraud unfreezing, bank charge or refund tool is exposed.

## Safety and rollout

- Install `20261217000200_referral_agent_governance.sql` before using proposals.
  It adds two backend-only RLS tables and the existing deployment writer fence.
- Proposals expire within 24 hours; shared proposals also expire at the current
  72-hour chat reset. A chat-cycle mismatch prevents voting.
- A changed admin roster invalidates majority authorization. A changed campaign
  version invalidates the proposal for everyone. Superadmin direct authority
  does not depend on the admin roster.
- The existing configuration lock must be open at execution. The checkbox and
  current server-side role/status checks are mandatory. AI text is never a vote.
- The existing transaction queue, SQL locks and campaign versions serialize
  votes and execution; repeated confirmations cannot execute a proposal twice.
- The audit retains normalized campaign parameters, authorization evidence and
  results, never copied chat bodies. Existing chat cleanup stays unchanged.
- No passwords, staff contact/identity mappings or individual payment records
  enter this campaign context. Public, craftsman and restaurant chats retain
  their existing scopes.

Run `npm run test:referrals` and the existing role-aware agent/staff chat checks.
Publish through a PR to the Render source branch, never `main`. Before rollout,
verify the current production source and available rollback/snapshot, apply only
the additive migration, then deploy the reviewed commit. Verify authenticated
proposals and anonymous denial without creating a real campaign as a smoke test.
