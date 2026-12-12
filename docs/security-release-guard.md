# Protect the production release branch

Render currently uses `codex/master-boy-supabase-render`. Do not rename it or protect a different branch in its place. Confirm the actual Render configuration again before any release.

The `Verify Master Boy` workflow runs on pull requests to that branch and rejects high/critical findings in production npm packages. Keep its GitHub token read-only. Work on a separate branch and keep published production credentials out of test jobs and issue/PR attachments.

In repo Settings → Rules → Rulesets, configure an active branch ruleset that targets exactly `codex/master-boy-supabase-render`. Require pull requests before merging, require the successful actual GitHub Actions checks from the reviewed PR (at least `Verify Master Boy` and `Profile regression` as named by GitHub), and prohibit force-pushes and branch deletion. Remove broad bypasses. Before activation confirm the maintainer can still release: do not set an independent reviewer count that the repository's actual maintainer setup cannot satisfy. Confirm a draft test PR is constrained as expected with no production push. Keep release approval and Render deploy separate.

## Rollout notes

- Follow [AI credentials rollout](ai-credentials-rollout.md) for startup conversion, validation and safe rollback. Do not display or commit keys.
- Super Admin UI and protected API data are unchanged. Jarvis uses a provider-safe projection. The private Super Admin chat can handle explicit local craftsman contact requests (including `/contact <name>`) without calling the model. Use the relevant cabinet section for full unredacted records. The shared staff chat remains restricted.
- Verify PWA install on a fresh profile and update on an already-installed profile. Legacy icon URLs continue to work.
- Dependency advisories, performance maturations and backup/restore must be tracked separately from an incident. Do not claim that local tests validate a real payment, a physical phone push or a real recovery operation.
