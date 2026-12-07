# Restaurant TOP 15: integration and release gates

This module is intentionally independent of craftsman pricing, reservations,
membership and money tables. Both promotions and paid placements use the
same 15-place restaurant display inventory in each city. The ledger and its
unique slot index are the final protection against oversubscription. A pending
bank order with an issued redirect keeps its place until verified settlement
or terminal failure; it does not silently expire while a customer might pay.
Entries without an issued redirect can be released after 15 minutes. A late
payment for such a released entry is flagged for financial review and never
takes a slot away from another venue. Active intervals are exactly 720 hours.
The public ordering uses half-hour buckets; a client must restart paging on
`RESTAURANT_RANKING_WINDOW_CHANGED`.

## Before enabling paid checkout

The audited `feature/restaurants` base does not have the real production BOG
gateway or authenticated checkout/reconciliation flow. Do not enable or use
its legacy payment simulation. The real shared gateway is
`server/bank-gateway.ts` on the verified Render source
`codex/master-boy-supabase-render`; its connection settings and credential
reader must be reused on a reviewed production-aligned integration branch.
The owner router deliberately advertises `paidCheckoutAvailable:false` without
an injected adapter. A matching free campaign does not require a bank call.

1. Reuse existing `createBankCheckout` and the existing merchant connection
   checks. Send the durable restaurant order UUID as both the external order
   ID and the BOG idempotency key; the redirect is returned only after its
   bank ID is durably attached. Do not share a redirect on an SQL write error.
2. Reuse the current raw-body callback and `verifyBogCallback`. After
   verification, dispatch a matching restaurant external order to
   `reconcileRestaurantTop15BankOrder` without touching the craftsman
   settlement function. Existing unrelated orders remain on their current path.
   Never assemble a verified receipt from request parameters or a callback body.
3. Reuse/refactor the gateway's authenticated receipt reader to export a
   verified detailed receipt, matching the local environment, bank ID,
   external order ID, GEL and requested amount. The production helper today
   maps both `refunded` and `refunded_partially` to `REFUNDED` and discards
   cumulative refund amounts. That summary is insufficient for this ledger.
   If an authoritative refund amount is unavailable, map it to
   `REFUND_REVIEW`; never grant/revoke service based on guessed refund totals.
   A partial confirmed refund records the amount and requests a human review,
   but does not automatically cut off an already active term. A confirmed full
   refund revokes placement. The code never issues refunds or purchases on its
   own.
4. Reuse the deployment writer fence and reconcile pending restaurant orders in
   a separate bounded batch using `listRestaurantTop15BankPending`. Rotate
   on pending statuses and keep receipts/environment immutable. Test repeat
   callbacks, out-of-order statuses, timeouts after bank creation, failed SQL
   attachment, partial/full refunds, and amounts on isolated DB + BOG sandbox
   before enabling paid checkout. Verify the server's owner status flow and
   Super Admin review UI against the same records. Use restaurant financial
   terms reviewed for this product; do not silently repurpose a craftsman-only
   consent label.
5. Deploy code with feature and paid checkout off. Apply only the reviewed
   additive migrations (including the restaurant schema first) after approval.
   Keep the existing craftsman settings/callback path unchanged. If rollback
   is needed, stop new restaurant checkouts, preserve the ledger, continue
   reconciling existing orders until settled, then restore the preceding
   code revision if needed. Do not drop payment or customer data.
