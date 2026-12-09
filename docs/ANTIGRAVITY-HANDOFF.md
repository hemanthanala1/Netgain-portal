# Netgain Portal — remaining work and implementation handoff

Updated: 9 December 2026 (Asia/Calcutta).

Repository: `C:\Users\heman\Downloads\Netgain Operating Portal\Netgain-portal`

Production: https://erp.netgainstudio.com

## Start here

Continue the existing implementation. Do not restart the security rollout or count completed fixes as pending. This handoff distinguishes **unfinished implementation** from **implemented features awaiting live verification**.

The owner reports completing the SQL/identity rollout and subsequent migration/deployment batches. Deployment of the most recent component extraction has not been independently established. No production deployment or live Supabase inspection was performed by this agent.

1. Read `AGENTS.md` and relevant installed Next.js documentation under `node_modules/next/dist/docs/` before changing framework code.
2. Run `git status --short` and inspect the existing diff. There are intentional uncommitted changes from several completed batches. Preserve them; do not reset the checkout or replace files from an older commit.
3. Read the current summary at the top of `docs/portal-cutover.md`. Later sections are a historical log: their old “pending” statements are superseded by the current summary and this handoff.
4. Work in small, reviewable batches. Record what changed, checks run, live checks still outstanding, and whether deployment or a new SQL migration is needed.
5. Do not print secrets, copy production records into fixtures, or run live payments as a test. Use staging and provider test mode for destructive or financial scenarios.

## Already implemented — do not redo as pending work

- Managed client authentication/invitation/reset flow, session validation and account deactivation checks.
- Staff permission checks; server-scoped client documents, workspace, notifications, support and meeting APIs.
- Private new file upload/download routes; support/meeting policy changes and signed Cal.com webhook handling.
- Workspace actions, durable workflow notifications, transactional signing/support operations and support conversions.
- Database-backed template storage; client document categories, counts and filters; admin document tab alignment; SOW status cards.
- SOW parent/item transactional save and document field migration, including the missing `client_address` field issue.
- PDF layout improvements, custom HTML PDF renderer, bundled signature fonts, saved legacy dates and locally verified QR rendering.
- Razorpay capture reconciliation and Finance “Payments to review”, including duplicate/conflicting capture handling.
- Client Home action queue; project/document URL state; explicit section failures with Retry and incomplete-data warnings.
- Meetings and Notifications extracted into `components/client-portal/`, with shared types.
- Node 24 engine pin, Next/React/spreadsheet upgrades, middleware-to-proxy migration and install-script configuration.

These features still need some live checks below. A missing live test does not mean the implementation is missing.

## Pending implementation — four work packages

### 1. Finish client workflow extraction and section independence

**Status:** **Implemented locally & locally verified** (9 December 2026). Pending `owner-deployed` and `live-verified`. Extracted `HomeSection`, `DocumentsBillingSection`, `DocumentViewerSection`, `ProjectsWorkspaceSection`, `SupportSection`, and shared `SectionLoadingState` / `SectionErrorBanner` under `components/client-portal/`; split blocking batched loading in `app/client/dashboard/page.tsx` into 5 independent `useSWR` section loaders (`coreDocs`, `notifications`, `meetings`, `adsReports`, `workspace`); added `Quotation` client approval support to `app/api/document-actions/route.ts` and individual `approval` deep-link resolution in `ProjectsWorkspaceSection`.

**Start with:**

- `app/client/dashboard/page.tsx`
- `components/client-portal/meetings-section.tsx`
- `components/client-portal/notifications-section.tsx`
- `components/client-portal/types.ts`
- `lib/client-portal-fetch.ts`
- `app/api/client/` routes

**Implementation steps:**

1. Extract Documents/Billing next, then Projects, Support and Home. Move each section's rendering and workflow-specific state into focused components/hooks with explicit props and types.
2. Keep authorization server-side. Reuse the existing authenticated endpoints; do not reintroduce direct client-table reads, broad realtime subscriptions or persisted private caches.
3. Preserve current document type/status filters and recognizable interface. The owner explicitly disliked an undifferentiated document list.
4. Preserve `tab`, `project`, `doc` and `type` URL state, browser Back/Forward and refresh restoration. A document link must resolve only against the authorized collection and matching type.
5. Inspect the current batched loader before introducing per-section loading. Explicit errors are already implemented, but requests still share the main loading cycle. Give independently loaded sections their own loading/error/empty/retry state where useful; a delayed report must not prevent billing/support use.
6. Keep Home's “all caught up” hidden when action data is incomplete. Do not restore stale client data after logout or identity changes.
7. Audit approval deep links: project/document navigation is implemented, but an individual approval link should be verified and implemented if still absent. Resolve the target only within the authorized project approvals.

**Done when:** Sign/pay/download, requirement submission, approval, support and navigation work after extraction; failed reports do not block unrelated sections; no newly introduced direct database access; keyboard and mobile navigation work.

### 2. Finish CRM, project and admin simplification

**Status:** **Implemented locally & locally verified** (9 December 2026). Pending `owner-deployed` and `live-verified`. Updated `app/(dashboard)/crm/[id]/page.tsx` to load documents, projects, reports, and meetings via stable `client.id` / verified `client_email` + permission gates; moved Business Types under CRM Settings (`app/(dashboard)/crm/page.tsx`) and Settings Company section while preserving `/crm/business-types`; led project workspace with `Overview`, `Delivery`, `Files`, `Client Approvals` and moved staff-only tabs under `Staff & Internal Views` (`app/(dashboard)/projects/page.tsx`); added deduplicated `Actionable Operations Queue` on `app/(dashboard)/dashboard/page.tsx`; consolidated AI Studio sidebar entry with Library & Integrations links (`components/layout/sidebar.tsx`, `app/(dashboard)/ai-hub/page.tsx`, `app/(dashboard)/settings/page.tsx`); linked CRM client reports into `/reports?tab=performance&clientId=...`; hid `/campaign-strategy`, `/prd`, and `/marketing` from primary sidebar while preserving routes and records.

**Start with:**

- `app/(dashboard)/crm/page.tsx` and `app/(dashboard)/crm/[id]/page.tsx`
- `app/(dashboard)/projects/page.tsx`
- `app/(dashboard)/dashboard/page.tsx`
- `app/(dashboard)/finance/page.tsx`
- `app/(dashboard)/reports/page.tsx`
- `components/layout/sidebar.tsx`

**Implementation steps:**

1. Make the CRM client record a clear entry point to linked projects, documents, invoices, reports and meetings. Use stable IDs and existing permission checks, not company-name matching.
2. Lead project navigation with Overview, Delivery, Files and Client approvals. Put internal risks, dependencies, notes, work logs and detailed budgets in secondary staff views.
3. Move Business Types under CRM settings/navigation while preserving its existing route and records.
4. Make the admin default overview actionable: overdue invoices, pending signatures, blocked projects, upcoming meetings and open support items. Keep drag/resize customization secondary. Avoid duplicate counts and exclude settled/cancelled items appropriately.
5. Consolidate Meta report import/review/publication into one clear entry point, preserving client/project linkage and published visibility. Keep internal strategy drafts private.
6. Group AI Studio under one staff-only navigation entry; place Providers under Integrations and Skills/Prompts/Knowledge under a library grouping. Check existing deep links and permission visibility.
7. Extract recurring tables/forms/dialogs as these screens change, using the existing UI primitives.
8. Before retiring Development Blueprint, Campaign Strategy, Marketing Intelligence or other candidate duplicates, establish actual staff usage and linked records. Hide navigation first if appropriate; preserve routes/redirects and data. Deletion is not yet justified by the briefing alone.

**Done when:** Staff can follow CRM → quotation/document → project → invoice without hunting across duplicate entries; limited staff see only permitted workflows; old links and both themes remain usable.

### 3. Dependency and lint maintenance

**Status:** **Implemented locally & locally verified** (9 December 2026). Pending `owner-deployed` and browser/theme runtime smoke verification for interactive charts. Upgraded `recharts` to `^3.11.3` (`npm audit --omit=dev`: 0 vulnerabilities), preserved `"node": "24.x"` in `package.json`, updated all 7 Recharts consumers (`components/ui/chart.tsx`, `components/ui/reference-charts.tsx`, `components/ui/analytics-widgets.tsx`, `components/ads/ads-dashboard.tsx`, and `finance`, `marketing`, `reports` pages) for Recharts v3 Tooltip/Legend/Pie/Bar APIs and deprecated `<Cell>` removal, and resolved all 121 baseline ESLint problems (`0` errors, `0` warnings across `app`, `components`, `hooks`, and `lib`).

**Start with:** `package.json`, `package-lock.json`, ESLint configuration and all Recharts imports.

Known chart consumers include `components/ui/chart.tsx`, `components/ui/reference-charts.tsx`, `components/ui/analytics-widgets.tsx`, `components/ads/ads-dashboard.tsx`, and Finance/Marketing/Reports pages.

**Implementation steps:**

1. Run `npm run lint` and save a fresh baseline. The historical first run had 110 errors and 16 warnings; do not treat that as the current count without rerunning.
2. Fix high-impact correctness issues first: hook ordering/dependencies, stale closures, unstable component definitions and unsafe state effects. Do not globally disable rules to obtain a green result.
3. Consult the current Recharts v3 migration guide and compatible package versions. Upgrade deliberately and update tooltip/legend types, wrappers and changed APIs across all consumers.
4. Verify chart labels, currency values, legends, tooltips, resize behavior, empty datasets, light/dark themes and mobile widths. Type checking alone does not establish chart correctness.
5. Keep the Node `24.x` pin unless deliberately changing deployment runtime. Do not restore an open-ended `>=` engine range.
6. Verify ESLint/config peer compatibility before changing the ESLint major. Update the lockfile with package changes and review audit output without forcing unrelated breaking upgrades.

**Done when:** The targeted warnings are removed, affected charts render correctly, build/type checks pass, and remaining lint failures are explicitly recorded or resolved.

### 4. Inventory and migrate legacy public files

**Status:** **Tooling implemented locally & locally verified** (9 December 2026); **live inventory/cutover awaiting owner execution** against live Supabase storage/DB. Added `lib/legacy-file-migration.ts`, read-only audit query `supabase/legacy_files_audit.sql`, resumable/checksum-verified CLI `scripts/legacy-files-migrate.cjs` (`inventory|dry-run|apply|verify|rollback|retire-public`), synthetic test suite `scripts/check-legacy-files-migration.cjs`, and expanded authorized private-download resolution in `app/api/project-files/download/route.ts`. Run `supabase/legacy_files_audit.sql` and `node scripts/legacy-files-migrate.cjs --mode=inventory` / `--mode=dry-run` before `--mode=apply` or `--mode=retire-public --confirm-retire`.

**Implementation steps:**

1. Inventory storage buckets, public object URLs and file references in document, project, support and legacy records. Produce a manifest with record ID, bucket/path, owner/client/project, publication state and proposed destination. Do not expose file contents in logs.
2. Identify ambiguous ownership and shared/public assets. Resolve ambiguity before moving access-sensitive files; do not guess ownership from a company label.
3. Build a dry-run migration and backup/rollback plan. Copy approved private content into private storage, verify size/checksum, then update references to the existing authorized download route.
4. Verify authorized staff/client download and denial for another client and anonymous callers before retiring old public copies.
5. Remove public copies or change bucket access only after reviewing all affected links. Disabling a bucket can break legitimate public branding assets and unrelated files.
6. Make the migration resumable/idempotent, with explicit success/failure reporting. Do not delete source objects merely because a database update was attempted.

**Done when:** All sensitive legacy files have verified ownership and authorized access, old public URLs no longer disclose them, and legitimate public assets still work.

## Pending live verification — four check groups, not four new implementations

### A. Access controls and real workflow isolation

Use staging with Client A, Client B, Founder and limited staff accounts. Verify intended grants/policies with read-only inspection before changing them. The owner already applied the migrations.

- Publish/view/sign/decline/revise/pay/upload/submit/download using Client A.
- Attempt the same record IDs and file URLs as Client B and anonymously; access must be denied without revealing private fields.
- Test account deactivation, expired signing links and direct table/storage access.
- Verify limited-staff read/write restrictions and internal notes/budgets remain hidden from clients.
- Test simultaneous signing/submission/conversion retries: one valid transition, preserved audit history, no duplicate child records.

If a check fails, identify the exact route, policy or transaction and repair it with a focused migration/code change. Do not reapply every prior migration indiscriminately.

### B. Payments, notifications and meeting integration

- Use Razorpay test mode: callback-first, webhook-first, duplicate delivery and concurrent delivery. Expect one settled invoice transition.
- Exercise amount/currency/order mismatch, missing invoice and conflicting capture cases. Expect a Finance review record rather than false settlement.
- Verify Payments to review permissions, review notes and reviewer identity. “Mark reviewed” is not a refund or financial adjustment.
- Verify notification queue retry, expired subscriptions and exhausted jobs; check both in-app inbox and actual browser push.
- Verify signed Cal.com booking events reach the intended client's meetings, and invalid signatures fail. The configured endpoint is `/api/webhooks/cal`.

Relevant files: `lib/settle-capture.ts`, `lib/payment-validation.ts`, Razorpay callback/webhook routes, `supabase/payment_reconciliation.sql`, and notification SQL/test scripts listed in `docs/portal-cutover.md`.

### C. PDF, template and deployment behavior

- Download actual authorized quotation, SOW, agreement and invoice examples, including signed records.
- Inspect standard/corporate/minimal/elegant themes with long deliverables, long client addresses, multi-page tables and signature blocks.
- Verify rupee glyphs, totals, saved dates, QR reference/amount and signature evidence. Do not initiate a payment merely to test a QR.
- Test real custom HTML templates and confirm saved template IDs/defaults persist across redeployment.
- Confirm serverless Chromium execution and bundled fonts in the deployed runtime. Local synthetic rendering already passed; production runtime is still unverified.
- Custom templates intentionally block external/file requests and JavaScript. Embed required assets rather than relaxing renderer restrictions.
- Regenerate a PDF to evaluate current rendering; existing downloaded PDFs do not change automatically.

### D. Browser and deployment smoke checks

- Verify the latest checkout, including untracked new files, is actually included in deployment.
- Test desktop/mobile, light/dark theme, tab URLs, refresh, Back/Forward, document close/open and invalid/foreign links.
- Simulate failed notifications, meetings, reports and workspace requests: show an error/Retry, not a misleading empty result. Restore connectivity and verify recovery.
- Confirm read/unread actions, booking prefill, upcoming-only join links and document notification links after component extraction.
- Verify SOW edit/save with the applied schema and transaction; check fields/items persist together.

## Local validation commands

Run from the repository directory using Node 24. Use `npm ci` when dependency installation is needed; it replaces installed dependencies, so do not run it unnecessarily during an active dev session.

```powershell
npx tsc --noEmit --pretty false
npm run lint
npm run build
git diff --check
```

Run relevant existing checks for the changed workflow:

```powershell
node scripts/check-portal-security.cjs
node scripts/check-proxy.cjs
node scripts/check-client-read-boundaries.cjs
node scripts/check-client-navigation.cjs
node scripts/check-client-section-errors.cjs
node scripts/check-client-meetings.cjs
node scripts/check-client-notifications.cjs
node scripts/check-client-support.cjs
node scripts/check-client-workspace.cjs
node scripts/check-client-workspace-actions.cjs
node scripts/check-meeting-entry-security.cjs
node scripts/check-atomic-signing.cjs
node scripts/check-support-conversions.cjs
node scripts/check-payment-validation.cjs
node scripts/check-workflow-notifications.cjs
node scripts/check-pdf-auth.cjs
node scripts/check-spreadsheet-upgrade.cjs
```

PDF-specific checks may require Chrome/Edge and Poppler; inspect the scripts for prerequisites:

```powershell
node scripts/check-pdf-layout.cjs --signed-themes
node scripts/check-custom-pdf.cjs
```

Many regression scripts use mocks or synthetic fixtures. Passing them does not prove live RLS, browser behavior or provider delivery. SQL fixtures must run in an appropriate test environment after reviewing their prerequisites; never assume an arbitrary SQL file is safe to run in production.

## Latest verification evidence and limitations

- **9 December 2026 (locally verified batch):**
  - `npx tsc --noEmit --pretty false --typeRoots ./node_modules/@types` passed (`0` errors).
  - `npm run lint` (`eslint app components hooks lib --max-warnings=0`) passed (`0` errors, `0` warnings; down from 128 baseline problems).
  - `npm run build` (`next build --webpack`) passed, compiling all 75 routes cleanly after the `recharts@^3.11.3` upgrade and Next 16 lint fixes (`package.json` `engines.node` remains `24.x`).
  - All 19 non-Poppler regression checks in `scripts/check-*.cjs` passed (`EXIT=0`), including `check-legacy-files-migration.cjs` and `check-pdf-layout.cjs --signed-themes` (which rendered modern/corporate/minimal/elegant signed PDFs via headless Chromium outside the sandbox).
  - `node scripts/check-custom-pdf.cjs` generated `output/pdf/custom-signed-invoice.pdf` via Chromium outside the sandbox and exited at `pdftoppm ENOENT` because Poppler (`pdftoppm`) is not installed on the local Windows PATH.
  - Limitations: Many regression scripts use mocks/synthetic fixtures. No authenticated live browser smoke test, live Razorpay/Cal.com/Meta delivery, live database/storage migration execution, or production deployment was performed by this agent.

## Suggested execution order

1. Capture the current diff and deployment state; establish baseline checks.
2. Perform access/legacy-file inventory early because public legacy links remain a security concern. Complete migrations only after ownership and rollback review.
3. Continue client extraction with Documents/Billing, preserving the current design and server contracts.
4. Complete CRM/project/admin simplification in small workflow batches.
5. Migrate Recharts and reduce lint debt in a separate maintenance batch.
6. Finish the live verification matrix and record evidence/failures. Fix failures in their relevant package rather than adding duplicate pending categories.

For each completed batch, update this handoff with a date and precise status: implemented locally, locally verified, owner-deployed, or live-verified. Keep those statuses distinct.
