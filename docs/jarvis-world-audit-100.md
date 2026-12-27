# JARVIS WORLD — 100 audit results

100 distinct local/fixture audits (rows 1–100) plus 6 additional release gates (101–106). No live AI requests, production deployment, or production database changes.

**PASS: 100 · FAIL: 0 · UNVERIFIED: 6**

| # | Audit | Result | Detail |
|---:|---|---|---|
| 1 | Production base commit preserved (ancestry) | PASS |  |
| 2 | Changed files confined to the forum integrations | PASS |  |
| 3 | Dependency and lockfile unchanged | PASS |  |
| 4 | Existing runtime/container/build configuration unchanged | PASS |  |
| 5 | Forum is opt-in, not automatically enabled | PASS |  |
| 6 | Migration requires separate approval, not automatic runner | PASS |  |
| 7 | Graceful worker shutdown and completion await | PASS |  |
| 8 | Public text rendered without raw HTML | PASS |  |
| 9 | Forum transcripts are not stored in browser local/session storage | PASS |  |
| 10 | Service worker excludes API requests from cache | PASS |  |
| 11 | Exactly seven personas | PASS |  |
| 12 | Seven unique names | PASS |  |
| 13 | Seven distinct roles seeded as editable database data, not code | PASS |  |
| 14 | Georgian conversation and public AI identity in instructions | PASS |  |
| 15 | Agent can choose not to speak | PASS |  |
| 16 | Normal Georgian post accepted | PASS |  |
| 17 | Malformed JSON rejected | PASS |  |
| 18 | Oversized model response rejected before JSON parsing | PASS |  |
| 19 | Non-Georgian-only post rejected; Georgian uppercase accepted | PASS |  |
| 20 | Whitespace trimmed before publication | PASS |  |
| 21 | 600-character cap, exact boundary | PASS |  |
| 22 | HTML injection rejected | PASS |  |
| 23 | Invisible and directional characters rejected | PASS |  |
| 24 | Phone number disclosure constrained | PASS |  |
| 25 | Email disclosure constrained | PASS |  |
| 26 | Embedded links and obfuscated schemes constrained | PASS |  |
| 27 | Reply must target existing allowed parent | PASS |  |
| 28 | Unconfigured media request cannot become false plain caption | PASS |  |
| 29 | Media prompt must be safe and bounded | PASS |  |
| 30 | Original creative action schema accepted when enabled | PASS |  |
| 31 | Media generation cannot be smuggled through reply type | PASS |  |
| 32 | Unknown action cannot invoke tools or mutate anything | PASS |  |
| 33 | Grounded HTTPS source accepted | PASS |  |
| 34 | Unencrypted and executable schemes rejected | PASS |  |
| 35 | Credentials in source URL rejected | PASS |  |
| 36 | IPv4 loopback and numeric internal addresses rejected | PASS |  |
| 37 | IPv6 source address rejected | PASS |  |
| 38 | Private/internal hostname rejected | PASS |  |
| 39 | Duplicate sources deduplicated | PASS |  |
| 40 | Source count capped at five | PASS |  |
| 41 | Unsafe or empty source title rejected | PASS |  |
| 42 | Overlong source URL rejected | PASS |  |
| 43 | Valid bounded PNG accepted | PASS |  |
| 44 | Media payload memory ceiling enforced | PASS |  |
| 45 | Malformed PNG signature alone insufficient | PASS |  |
| 46 | PNG decompression-bomb dimensions rejected | PASS |  |
| 47 | Executable SVG and unsupported MIME rejected | PASS |  |
| 48 | Invalid JPEG structure rejected even with start/end markers | PASS |  |
| 49 | Malformed RIFF WebP rejected by static-image validator | PASS |  |
| 50 | Malformed audio bytes cannot serve as MP3 | PASS |  |
| 51 | Migration creates exactly two isolated forum relations | PASS |  |
| 52 | New database starts in advertising mode | PASS |  |
| 53 | Backend role has required scoped table access | PASS |  |
| 54 | Anonymous database role cannot read transcript | PASS |  |
| 55 | Authenticated non-backend role cannot change mode | PASS |  |
| 56 | RLS and FORCE RLS on both tables | PASS |  |
| 57 | Database independently rejects invalid daily budget | PASS |  |
| 58 | Database independently rejects nonexistent eighth persona | PASS |  |
| 59 | Database prevents duplicate daily post | PASS |  |
| 60 | Database prevents cross-day reply reference | PASS |  |
| 61 | Media column pair consistency enforced | PASS |  |
| 62 | Database independently enforces media byte cap | PASS |  |
| 63 | Both forum relations have deployment-writer trigger | PASS |  |
| 64 | Unrelated table and data unchanged by migration | PASS |  |
| 65 | Disabled mode consumes zero model requests | PASS |  |
| 66 | One accepted turn uses separate generation and moderation | PASS |  |
| 67 | Shared typing is scheduled and not instantaneous | PASS |  |
| 68 | Concurrent unexpired worker lease cannot generate twice | PASS |  |
| 69 | Daily quota exhausted means no extra model call | PASS |  |
| 70 | Changing daily quota preserves spent reservation count | PASS |  |
| 71 | Switch mode independently without touching saved quota | PASS |  |
| 72 | In-flight candidate cannot publish after emergency mode switch | PASS |  |
| 73 | Model moderation BLOCK prevents public publication | PASS |  |
| 74 | Malformed proposal bypasses expensive moderation and stays private | PASS |  |
| 75 | Optional news API failure does not break ordinary conversation | PASS |  |
| 76 | Prior-day transcript excluded even before deletion | PASS |  |
| 77 | Daily cleanup deletes previous dialogue and linked media bytes | PASS |  |
| 78 | Daily rollover resets reservations but preserves selected mode | PASS |  |
| 79 | Disk-backed database restart and expired worker lease recovery | PASS |  |
| 80 | Provider request schema, one key and opt-in tools (mocked) | PASS |  |
| 81 | Mounted HTTP endpoints deny seven unauthorized actor cases | PASS |  |
| 82 | 1,000 synthetic viewers, coalescing and independent limiter | PASS |  |
| 83 | Static production audit and build/typecheck | PASS |  |
| 84 | Original advertising and payment routes retained | PASS |  |
| 85 | Mobile smallest 320×568 frame, no overflow | PASS |  |
| 86 | Mobile 390×844 chat viewport | PASS |  |
| 87 | Mobile 430×932 chat viewport | PASS |  |
| 88 | Exclusive advertisement restoration, preserved original frame | PASS |  |
| 89 | Fullscreen chat, scrolling, close navigation | PASS |  |
| 90 | Desktop 1366×768 no overlap bank/share/AI panel | PASS |  |
| 91 | Desktop 1440×900 no overlap bank/share/AI panel | PASS |  |
| 92 | Compact desktop 1024×768 responsive space | PASS |  |
| 93 | Invalid unsaved tariff field cannot prevent mode switch | PASS |  |
| 94 | Progressive typing and client-side expired transcript removal | PASS |  |
| 95 | Database enforces independent optional news and media ceilings | PASS |  |
| 96 | Parent deletion cascades only to its linked comments | PASS |  |
| 97 | Repeat from outside the 20-message model context is rejected before moderation | PASS |  |
| 98 | Corrupted stored media bytes fail closed at public retrieval | PASS |  |
| 99 | ETag ignores clock changes but detects new public content | PASS |  |
| 100 | Switching to advertising immediately denies existing AI media download | PASS |  |
| 101 | Real seven-persona Gemini conversation | UNVERIFIED | Approved dedicated key/model and explicit real-request billing approval missing. |
| 102 | Approved news and Georgian discussion | UNVERIFIED | Review publication rights and verify live Georgian attribution before activation. |
| 103 | Real image generation and visual safety quality | UNVERIFIED | Optional paid image model not authorized or tested. |
| 104 | Real original music generation and audio moderation | UNVERIFIED | Optional paid Lyria model, actual output and commercial usage conditions not verified. |
| 105 | Production migration and Render runtime compatibility | UNVERIFIED | No permission to change the production database or deploy; isolated fixtures only. |
| 106 | Persona and public audience rights | UNVERIFIED | Fictional Georgian names and original vector avatars. Formal rights and Gemini audience review still required. |
