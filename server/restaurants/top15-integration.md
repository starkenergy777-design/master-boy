# Restaurant TOP 15

See [the current integration candidate and release gate](../../docs/restaurants-integration.md).

The restaurant ledger is isolated from craftsman memberships, pricing and reservation arbitration. Its BOG adapter in `bog.ts` reuses the current production bank transport and configuration. `top15-bank.ts` keeps the product boundary injectable for isolated tests. `top15.ts` owns transactional capacity, immutable service dates and financial state transitions.

Only a server-read, identity/amount/currency/environment-verified receipt can settle an order. The shared HTTP callback verifies the existing BOG RSA signature before dispatching restaurant IDs. Public return parameters and redirect success cannot activate a place. Partial refunds do not shorten an existing term; a verified cumulative full refund revokes it. Unknown refund amounts require review.

New orders require the current restaurant consent version and server quote. Pending redirects hold capacity until a terminal bank response. Unlinked stale reservations may be released; any later payment enters review. Existing orders remain reconcilable after the provider or restaurant feature is disabled. An older order always uses its stored bank environment.

Local synthetic tests pass; real staging BOG and Storage verification remain release prerequisites. Nothing in these modules authorizes a production migration or deployment.
