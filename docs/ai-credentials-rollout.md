# AI provider credential protection

Gemini and OpenAI API keys saved from the Super Admin cabinet are write-only.
The existing `ai_provider` row keeps model/selection metadata unchanged; each
saved provider key is an authenticated encrypted envelope. Staff permissions,
the provider verification flow and database role grants are unchanged. The
data migration does not add a table or require a schema migration.

## Before release

- Keep the existing `PAYMENT_CREDENTIAL_ENCRYPTION_KEY` stable. It supplies a
  domain-separated AI encryption key when no dedicated key is configured.
  Alternatively, configure a distinct `AI_CREDENTIAL_ENCRYPTION_KEY` (canonical
  base64 encoding of 32 random bytes) **before the first rollout**. Do not switch
  the chosen key source or change its value after rollout without a controlled
  re-encryption procedure. A mismatch is a startup failure, not a silent
  fallback to another provider credential.
- Check both existing provider credentials are independently replaceable from
  their respective providers if needed. Do not print their current values or
  export the secret row for migration.
- On successful startup, the existing deployment writer atomically removes
  both legacy plaintext JSON fields while preserving provider selection, models,
  and verification timestamp. When activation fails before the writer commits,
  the previous row and previous deployment remain intact.
- Once deployed, check that both providers retain their configured status and
  verify them using the existing admin flow. Confirm migration by checking
  field presence only. Rotate the provider keys afterward, because older
  backups may still contain the legacy fields; the conversion cannot erase
  historical copies.

## Rollback

Use a release containing this credential reader for later application rollbacks.
A release older than this change does not read encrypted keys. Emergency
rollback to an older release can use its existing Render server-only
`GEMINI_API_KEY` and `OPENAI_API_KEY` environment fallback, preferably with
fresh provider-generated credentials. Do not put the legacy plaintext fields
back into the database. Preserve the encryption key and leave the encrypted
row intact so the current release can be recovered safely.
