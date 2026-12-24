> Historical pre-conversion recovery runbook. For the current holiday-rental module, use the same restricted schema backup and restore process, including rental_details, and do not restore an event-era archive into the active rental schema.

# Event directory recovery in an isolated database

An events-only archive is **not** a full Master Boy backup. It includes the
`masterboy_events` schema, business records, listings and their moderation
state/revisions, creation timestamps used for staff paging, and create-intent history. Restore all three event tables
together. The archive does not contain the application's accounts, roles,
city records, live writer token, or the contents of remotely hosted photos.

## Back up and restore

1. Use matching PostgreSQL client utilities and a credential mechanism that
   does not put passwords in the shell command. Write the backup into a
   restricted location. The archive contains draft and blocked data, not just
   the public catalogue.
2. Capture a consistent custom archive using a backup role allowed to read
   the complete schema and table contents:

   ```sh
   umask 077
   pg_dump --dbname=service=masterboy_event_backup --format=custom \
     --schema=masterboy_events --file=events.dump
   ```

3. Prepare a **separate, disposable recovery target** with the compatible core
   schema, existing city IDs and role/grant setup (`masterboy_app`, `anon`,
   `authenticated`, and recorded database object owners). Provide the core
   deployment writer-fence function if present on the source. Prepare the core
   without the event schema; do not run the optional events migrations on top
   of a full schema archive. Keep the Events flag off during the exercise.
4. Restore all event objects atomically. Do not use `--clean`, `--no-acl`, or a
   production connection. A blank database lacking compatible core roles and
   dependencies is not a supported target.

   ```sh
   pg_restore --dbname=service=masterboy_event_recovery \
     --exit-on-error --single-transaction events.dump
   ```

5. Verify the restored staff list, public approved-only results in active
   cities, revisions, and successful retry of a pre-backup create intent without
   a duplicate. Verify that the browser DB roles cannot read the schema and
   that the runtime role cannot delete event records. Initialize the target's
   writer separately through its usual deployment mechanism and verify that any
   former writer token cannot modify data. Test that external photo URLs still
   resolve separately; the archive only stores their links.

This procedure was exercised against two disposable PostgreSQL 17.12 clusters
with representative core roles/cities and the existing writer-fence function.
The event archive restored approved, blocked, and draft records with unchanged
IDs, revisions, and staff order, preserved grants/RLS and intent replay, and failed
atomically on a bare destination. This does not establish recovery timing,
availability of a hosted backup, or readiness to restore a live database.
