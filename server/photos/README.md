# Restaurant dish photos

This candidate mounts only authenticated restaurant dish upload/view routes and the checked public photo read endpoint. Craftsman photos and registration continue using their existing production implementation. Generic helpers retain independent tests but do not expose additional craftsman endpoints.

The browser compresses a selected image to static WebP, at most 800 pixels and 100,000 bytes, and removes metadata. The server issues a scoped, non-overwriting signed capability for an opaque object key. Upload uses raw binary PUT without app authorization or cookies. Confirmation verifies ownership and actual stored bytes before swapping the SQL reference. A failed replacement preserves the old reference; retired objects are purged only after their grace period. Public reads recheck venue, owner, dish availability and current reference.

Provision `masterboy-managed-photos` separately as a private bucket, `image/webp` only, limit 100000 bytes, versioning disabled. Configure server-only `PHOTO_STORAGE_SUPABASE_URL`, `PHOTO_STORAGE_SERVICE_KEY` and `MANAGED_PHOTOS_ENABLED=true`. No startup bucket mutation or browser service key is used. Storage preflight and strict signed-URL validation fail closed on incompatible settings.

Cleanup runs a bounded item in the existing process and is stopped/drained on shutdown. All upload receipt writes use the restricted deployment-fenced pool.

See `docs/restaurants-integration.md` for staging tests, configuration and release ordering. Mock Storage wire tests do not prove live browser CORS or provisioning.
