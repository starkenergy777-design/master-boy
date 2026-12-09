# Craftsman access blocking and records

This feature is disabled unless `CRAFTSMAN_ACCESS_BLOCKS_ENABLED=true`.
It adds only a private database schema and backend/cabinet functionality.
The migration is not an instruction to change a live database or its deployment.

- Confirmed craftsman sign-ins create an HttpOnly, same-origin browser token;
  SQL stores only its digest. In production, connection IPs come only from
  the Render edge's verified client-IP header, not the application proxy address.
  Successful sign-ins and registrations are the sources of observations.
  The eight most recent distinct browser/IP pairs from the preceding 30 days
  are included in a new block case. Unused observations are pruned.
- The existing typed block confirmation still applies. The account, stored
  phone/IBAN and linked recent IP/browser identifiers are restricted. A network
  or browser match returns 403 before the website and API; health and verified
  bank callbacks are not affected. Account state, private case and moderation
  audit commit together. No change is made to bank orders already underway.
- A shared IP can also block other visitors and staff. Keep a separate trusted
  staff connection available. This is not a device fingerprint, an identity
  assessment or a permanent means of recognizing a person on different
  identifiers. Existing blocks get only the phone and IBAN already present;
  no historical connection is inferred. A previously cached offline screen
  cannot be taken back; online app APIs enforce the block.
- Both ADMIN and SUPER_ADMIN can view the blocked craftsman's record in the CRM
  and download its JSON. The staff-only endpoint verifies the current role,
  records each view and download, and prohibits caching. It returns only block
  data and provenance (case, account, actor, and observed timestamps), never
  credentials, cookies, raw browser digests, unrelated financial transactions,
  or chat. The file checksum supports integrity checks, not identity assertion
  or independent chain of custody. Nothing is sent automatically.
- Releasing a block releases its identifiers unless another active case still
  uses them. It removes the protected identifiers from the released case but
  retains access audit entries while the account exists. If the account is
  permanently deleted, its case, observations and access audit rows are
  deleted under the existing account-erasure behavior. Export before unblocking
  or deleting if appropriate and authorized.

## Enablement (operator approval required)

1. Keep enforcement disabled, verify the intended Render service and database,
   confirm the edge's IP header behavior and a separate staff connection, and
   rehearse on an isolated database. Do not use a real customer or payment.
2. Apply the additive migration, then enable the feature and deploy the tested
   revision from the existing Render source branch. Avoid moderation changes
   during cutover. Do not rename, delete or deploy other branches/services.
3. Verify health, public browsing, both staff roles, scoped export, and
   allow/block/unblock from different controlled connections. Check database
   grants and RLS for the three new tables.
4. To roll back rapidly, disable the environment flag and redeploy. Existing
   accounting, staff roles, and account-level blocks remain unchanged. The
   relevant staff should resolve any unblocks performed while the feature was
   disabled before re-enabling it. Keep the additive tables until the owner
   separately approves retention or removal.

Local, isolated reproduction: `npm ci`, `npm run build`, `npm run audit`
(compiles the API to `.audit-build`), then
`node scripts/test-craftsman-access-blocks.mjs`. The isolated test runs against
PGlite with invented accounts and IPs; it does not test Render's edge or
access the production database.
