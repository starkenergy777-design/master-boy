# Accounting cabinet — isolated review branch

This is a review build, not an enabled banking or tax-filing product. Do not merge, migrate production, convert any account, set secrets, or deploy without the owner's subsequent approval.

## Installation after approval
- Apply 20261222000100_accountant_role.sql, commit the enum change, then apply 20261222000200_accounting_cabinet.sql separately (the existing production migration runner is unchanged).
- Use the existing restricted and deployment-fenced database pool. New schema has no browser-role access. Validate encryption key and take an isolated backup/restore before production rollout.
- Provision ACCOUNTING_VAULT_KEY (32 random bytes as 64 hex characters, separately controlled, never GitHub/database) and ACCOUNTANT_TARGET_PHONE (the exact owner-approved target, never committed). In Super Admin > Accounting > Financial administration, reauthenticate and confirm that target; only an active single-role administrator can be converted. Existing sessions are invalidated. Conversion does not execute on migration or startup.
- Accountant is a dedicated server role; all other existing administrator roles, prices, commerce switches and merchant payment flows are unchanged.
- New accounts automatically appear from active staff records. Removed staff retain only payroll history; account credentials are removed with their account. Employee bank accounts are encrypted and require independent review to qualify for any batch.
- Bank statement access is opt-in via BOG_ACCOUNTING_READ_ENABLED=true, BOG_ACCOUNTING_CLIENT_ID, BOG_ACCOUNTING_CLIENT_SECRET, BOG_ACCOUNTING_IBAN (separate Business Online read-only credential and authorized business account). Do not reuse merchant checkout keys. Confirm bank's account number formatting and statement pagination in its test environment.
- The financial switch defaults to paused/zero cap. Real payouts are hard-disabled, and no production payout or RS declaration submission endpoint is included. No automation bypasses human signing. The simulation path is local/test-only (MB_ACCOUNTING_SIMULATION=true; set synthetic MB_ACCOUNTING_SIMULATED_BALANCE_MINOR and MB_ACCOUNTING_SIMULATED_FEE_MINOR). It creates no external bank operation.
- RS: exact owner-provided official link opens separately. AES-256-GCM vault; no passwords to Jarvis, no automatic login or filing. Review vault key recovery/rotation before production.

## Accounting semantics
- Observed receipt totals read the five existing order stores, limited to verified live receipts. They group by order creation month, refunds are cumulative, and they are not accounting-recognized revenue or settled-period cash flows. Historical payment/refund dates and bank fee records are not reliably present in the existing merchant schema. To close a month, authorized staff must enter supported double-entry journal records, reconcile bank statement entries by stable bank transaction ID, review expenses and taxes, and attest completeness. Missing source tables fail closure.
- Journal entries are append-only, evidence-linked and unique by source. Closed periods are immutable. The dashboard provides daily/monthly/quarterly/yearly recognized journal aggregation, trial balance and cash-flow data, provisional profit, approved profit and accountant 20% using integer tetri.
- Tax calculation applies a verified user-entered taxable base/rate and effective/due dates. It does not infer eligibility or status from the web. The accountant may propose tax identifiers/settings for independent approval. For small-business income 1%/3% are supported after confirming eligibility, threshold and applicable law. Payroll deductions and statutory exceptions remain human-verified; no legal advice or self-filing. Owner draw is not automatically payroll.
- Render/Supabase/Gemini/SMS/advertising costs can be recorded with invoices. Their automatic billing API integrations are not included because separate authoritative usage/invoice credentials and settlement rules must be obtained. Missing expenses remain explicitly provisional, rather than silently assumed zero.
- Jarvis sees bounded aggregate data only and has no database mutation, transfer, credential or filing tools. The user can prepare a payroll batch from the chat panel only by an explicit button, using the same deterministic server-side calculations and approval controls.
- Supported reports are CSV (Excel-compatible) and browser print/save PDF, not a separately generated native XLSX or audited statutory financial statement.
- Draft payment packages require closed period, positive approved cap, verified account versions, a distinct Super Admin approval and matching canonical digest. Changes in recipients invalidate the approval. Simulator checks mock balance and fee, records synthetic receipt, and refuses duplicates/insufficient balance.
- Future actual BOG document preparation needs bank-confirmed sandbox testing and beneficiary RTGS/BIC + beneficiary identification as required by the bank, and official treasury details. A pure domestic request builder is included; it makes no network write. It must be wired to a restricted unsigned-document-only credential with status verification, reserved immutable IDs, unknown/timeout handling, limits and bank signing outside the AI before actual funds can move.

## Official technical references
- https://api.bog.ge/docs/bonline/introduction
- https://api.bog.ge/docs/bonline/auth/token-authentication
- https://api.bog.ge/docs/bonline/accounts
- https://api.bog.ge/docs/bonline/statement/statementV2
- https://api.bog.ge/docs/bonline/statement/pagingV2
- https://api.bog.ge/docs/bonline/documents/domestic
- https://api.bog.ge/docs/bonline/documents/bulk-domestic
- https://www.rs.ge/TreasuryCodes
- https://matsne.gov.ge/ka/document/view/1043717

## Verification
Run npm run typecheck, npm run build, node --import tsx scripts/test-accounting.mjs and node scripts/test-accounting-browser.mjs (CHROME_BIN can select an installed Chrome). Accounting integration uses synthetic accounts, PGlite and a mock bank; no live banking or AI request.
Browser checks 320/390/430/1440px, all three section-navigation languages, the RS link and masked inputs. The existing required CI workflow runs both new regression checks.

## Human-workflow audit corrections
- Bank reconciliation uses the official period summary endpoint (https://api.bog.ge/docs/bonline/statement/summaryV2), verified GEL statement rows and opening/closing balances. Cash journal entries require a real immutable statement ID, exact amount, direction and date; both unmatched statement rows and extra journal entries fail closure. The initial observed opening balance is carried into the trial balance; subsequent periods must agree with the carried book balance. Missing daily balance data fails closed; real bank behavior still requires sandbox verification.
- Period closure requires reviewed zero/nonzero tax drafts for every supported tax category, matching payroll withholding, independently approved compensation, bank reconciliation and no unapproved corrections. Unlinked documents require independent review. The business income-tax liability and approved staff compensation are accrued at closing; the 20% base excludes the accountant's own compensation to avoid a circular calculation. Ambiguous pre-booked payroll/tax expense blocks closing rather than silently counting it twice. Reclassification of an original bank entry is separately proposed and approved as a noncash journal adjustment without editing the original or a closed month.
- Payroll packages exclude unverified recipients and show the exact reasons. Completed simulated recipients cannot be selected again; later separately confirmed recipients get a new package. Treasury packages remain separately identified. Bank/RS write transports are still disabled.
- Georgian reports use explicit local dates, translated headings and GEL formatting; selected timeline CSV exports the displayed grouping. Account saves refresh the staff list; secrets and account review details auto-hide. Jarvis returns deterministic aggregate arithmetic if the AI service is unavailable, not a fabricated AI answer.
- Simulation is intentionally synthetic; production credentials, bank payout signing, actual statutory accounting classification (including VAT and pension treatment), and automatic provider invoice feeds still require independent verification before rollout.

Run the full synthetic human workflow with `node --import tsx scripts/test-accounting-human.mjs` (after build; specify CHROME_BIN, optional MB_HUMAN_WIDTH=390). Unknown outcomes hold the sandbox batch until a scripted review outcome; partial mock payroll receipts reserve only the actually simulated recipients. Positive VAT, other tax classifications and pension liabilities are deliberately blocked from closing until separately implemented and verified; they must not be silently treated as zero or paid through the wrong treasury code.

## Organized finance workspace
The accounting-only workspace now uses a full-width dark-metal 3D design, seven grouped navigation areas, separate incoming/outgoing journals, bank row prefill (never automatic posting), a current-period workflow dashboard, mobile card tables, and status messages at the submitting form. The shared marketplace shell is unchanged outside the accounting route. Open periods keep payout preparation disabled in the interface; server-side restrictions and independent approvals remain unchanged. No real fund transfer is enabled by this presentation update.
