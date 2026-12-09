# Portal implementation and release status

## Current status — 9 December 2026

The owner reports completing the database/identity rollout and subsequent migration/deployment batches. Do not repeat these migrations solely because older entries below say pending. The dated entries below are a historical implementation log; this summary supersedes their pending lists. Live access controls have not been independently verified in this chat.

## Implemented in code

- Managed client authentication, staff permissions, scoped client APIs, private new uploads, signing authorization and account deactivation checks.
- Support/meeting policies, signed Cal webhooks, workspace mutations, durable workflow notifications and transactional signing/support conversions.
- Durable template storage, document categories/status filters, admin document navigation, SOW summary cards and transactional SOW saves.
- PDF layout and custom HTML rendering, bundled signature fonts, saved legacy dates and locally decoded invoice QR fixtures.
- Payment capture reconciliation and a Finance review queue, with duplicate/conflicting capture handling.
- Client Home action queue, document/project URL navigation and explicit section failures with Retry.
- Node 24 pinning, Next/React/spreadsheet upgrades and the middleware-to-proxy migration.

## Remaining implementation

- Continue extracting client workflows from the dashboard. Meetings and Notifications are now separate components; Home, Documents/Billing, Projects and Support remain in the page.
- Finish CRM/project/admin simplification and shared workflow components from the briefing. Retiring modules requires staff usage and linked-record review; preserve existing routes and records until that review is done.
- Finish maintenance: Recharts major-version migration and existing lint cleanup.
- Inventory and migrate legacy public file links. New private-upload endpoints do not privatize old public objects.

## Remaining live verification

- Two-client and limited-staff isolation walkthrough: publish, view, sign, decline, revise, pay, upload, submit requirements, deactivate and download.
- Provider test-mode callback/webhook retries and race handling, Finance review workflow, and notification delivery after deployment.
- Real signed PDF/custom template downloads, long-content layouts, template persistence across redeploys and serverless Chromium execution.
- Authenticated desktop/mobile navigation, section retry states and visual checks.

Implementation and live verification are separate: completed code is not listed above as an unfinished implementation merely because its production smoke test remains outstanding.

## Local validation

`node scripts/check-portal-security.cjs` covers session signature tampering, expiry, fabricated credentials, account deactivation, ownership mismatch, and missing configuration. A production build passed before the final document authorization changes; rerun type checking/build after changes. These checks do not establish live RLS correctness or end-to-end workflow compatibility.

## Recent interface fixes

Client document categories/counts and status filters, admin tab alignment/wrapping, SOW summary cards, and staff-login client-session switching are implemented locally. Visual regression checks remain pending.

## User-confirmed rollout

The user confirms database and identity rollout is complete. Do not ask them to repeat that rollout. Independent isolation testing remains pending.

Workspace reads now use `/api/client/workspace` with server-derived project ownership, published-file filters, explicit fields, and email-assigned client tasks. Legacy activity logs stay internal because they lack publication controls. Other browser reads/mutations and their database policy audit remain pending.

Notification lists, support-message reads, and mark-read actions now use authenticated server ownership checks. Legacy aliases are accepted only when unique across CRM identities. Support creation/reply, meetings, notification realtime subscriptions, and direct database policy verification remain pending. Notification ownership regression checks are in scripts/check-client-notifications.cjs.

## Support and meetings follow-up (7 December 2026)
- Client ticket creation, replies and closing now use authenticated server endpoints. Ticket ownership, linked project ownership, attachment references and sender identity are checked server-side.
- Support uploads now register published private project files server-side. General requests remain text-only until a project is selected; upload errors are shown rather than ignored.
- Support message refresh uses the authorized endpoint instead of consuming browser database realtime payloads. Client-triggered admin push calls were removed; tickets remain visible in the support queue. Reliable server-side push delivery remains pending.
- Meetings use a server endpoint matching only the verified, unambiguous CRM email; company-name matching and internal meeting notes are excluded.
- Local mocked checks cover foreign ticket/project denial, identity spoofing, closed replies, attachment validation and meeting email ambiguity. Live browser and multi-client checks remain outstanding.
- IMPORTANT: legacy support/meeting SQL includes public-access policies. These endpoints do not themselves revoke direct database access. Review and apply a follow-up RLS migration with staff workflow validation; the previously completed identity rollout is not being repeated.
- Remaining: atomic reply/status/audit updates, broader workspace mutations, stale cached client data, published PDF visual checks and live payment retry/race validation.


## Support and meetings policy rollout — 7 December 2026

Prepared locally; not executed against Supabase. This is a new follow-up to the identity rollout already completed by the owner.

1. Deploy the current code, including all `/api/client/notifications`, `/api/client/support` and `/api/client/meetings` routes. Clients use these ownership-checked server routes; they get no direct table access.
2. If Cal.com integration is enabled, set `CAL_WEBHOOK_SECRET` in deployment settings and the same secret in Cal.com's webhook configuration. Raw request bodies are checked against `X-Cal-Signature-256`. Source: https://github.com/calcom/help/blob/main/webhooks.mdx . Unsigned requests now fail closed.
3. If meeting reminders are scheduled, set a separate `CRON_SECRET`; configure the scheduler to POST `/api/meetings/cron` with `Authorization: Bearer <CRON_SECRET>`. Missing credentials now fail closed.
4. In Supabase SQL Editor run `supabase/portal_support_meetings_cutover.sql`. It removes all existing policies on four tables, revokes public/anonymous and inherited column grants, and reinstates SELECT/INSERT/UPDATE/DELETE only behind staff permission checks. It preserves data and may be rerun. No identity migration needs repeating.
5. Run `supabase/portal_support_meetings_verify.sql`. It raises an exception if RLS, grants or policy structure are unexpected, otherwise lists the 16 policies. This is structural validation, not an end-to-end authorization test.
6. Test Founder access and a limited staff account, then two separate client accounts. Each client should see and reply only to its own support tickets and see meetings for its unique verified email. Direct anon and client-JWT table reads/writes must fail or return no rows. Confirm staff can reply, close tickets, update meetings and view communication logs according to their permissions.

Permission mapping: support tables use `support`; meetings use `meetings`; communication logs use `communications`. Reading meeting logs also allows `meetings:read`; CRM detail reads allow `crm:read`. Reply creation uses `support:update` and requires a support ticket and sender role `team`. Project/marketing notification creation is limited to non-support types. Founder/all/module-wide permissions continue through the existing `portal_staff_access` helper. Accounts with no matching permission receive no database access.

Meeting create/cancel/sync/draft/send APIs now check active staff permissions before privileged database operations. The generic push-send API also requires `communications:create` (or broader module/all access); unauthenticated internal push calls must be moved to a trusted server helper before push delivery can be restored. In-app support actions remain available through their own server endpoints. Existing users with only the legacy singular `communication` permission should be assigned the canonical `communications` permission as appropriate.

The old support, meetings and publishing setup scripts no longer create public-access policies. Local checks cover rejected service-role entry points, signature tampering, missing cron credentials, client ticket/project isolation and meeting ownership. SQL execution and live staff/client smoke tests remain pending because no connected SQL execution service or running local PostgreSQL instance is available in this chat.


## User-confirmed support/meetings deployment
The owner confirms the webhook secret, code deployment and support/meeting SQL rollout are complete. Independent live isolation testing is still outstanding; do not repeat the completed rollout.

## Workspace actions and cache follow-up
- Requirement submissions and approval decisions now use `/api/client/workspace/actions`. It derives project ownership and the acting identity from the authenticated client, validates enabled response types and published file references, and permits only Pending approval decisions.
- Requirement insertion and status update use the service-role-only `portal_submit_requirement` transaction. The row lock rejects double submissions and submissions after completion; a staff-requested revision can be resubmitted.
- All client uploads register their file row server-side. Client handlers no longer insert file/submission/approval records directly or issue unauthenticated push calls for these actions. Server push delivery remains a separate pending item.
- Removed persistent client portal snapshots and their fallback restoration. Legacy snapshots are cleared on mount; focus triggers revalidation. This does not claim immediate remote revocation of already-rendered data.
- NEW rollout, distinct from completed support/meetings work: run `supabase/portal_workspace_actions_cutover.sql`, then deploy this batch and run `supabase/portal_workspace_actions_verify.sql`. The migration preserves records, protects requirements/submissions/approvals/files, and installs the transactional submission function. Between migration and deployment, old client mutations will be blocked, so perform these steps together.
- Verify one text/link/file requirement, a revision, duplicate approval clicks, a general upload, and foreign-client rejection. Local mocked route checks cover these authorization/validation conditions; live database transaction and browser testing remain outstanding.


## Remaining client reads — implemented locally
The owner confirms the workspace-actions migration and deployment are complete.

This next batch removes all direct Supabase queries and raw realtime subscriptions from the client dashboard. Company details come from the authenticated session endpoint. Support lists resolve only assigned manager names on the server and omit staff IDs/emails from the response. Document history comes from the authorized published document list, matches both document ID and type, and includes only sent/viewed/downloaded/signed/completed events without internal notes or staff names. Token matching also uses ID and type, preventing collisions across document tables.

Visible portals refresh through server endpoints every 30 seconds and on focus. A failed session check clears the session and redirects to login; an open document closes when no longer present in the published list. The connection label reflects a successful portal refresh rather than a raw database subscription.

Deploy this batch, then run `supabase/portal_client_reads_cutover.sql` and `supabase/portal_client_reads_verify.sql`. This new migration protects 15 remaining project and document metadata tables (including internal notes, work logs, timelines and signatures) with staff-only operation permissions. It removes public table/column grants, preserves records, and aborts atomically if a required table is missing. It does not repeat the identity, support/meeting or workspace-action migrations. Original schema installers no longer recreate the permissive policies for these tables.

Local verification: `scripts/check-client-read-boundaries.cjs` checks authenticated ownership filters, document ID/type collisions, private field exclusion, assigned-manager-only output, rejected sessions, and absence of direct dashboard database access. Workspace and notification regression checks also pass. SQL execution, limited-staff workflow checks and two-client browser tests remain pending; this chat has no connected SQL runner.


## Workflow notifications — 8 December 2026
Implemented locally; migration and deployment not yet confirmed for this batch.

- Database triggers commit in-app notifications and per-device push jobs in the same transaction as requirement submissions, project approval decisions, new support tickets, support replies, and document status transitions (signing, approvals/revisions and paid invoices). Both the payment verification endpoint and webhook use the same invoice transition trigger.
- Unchanged status updates emit nothing. Event keys and per-device unique constraints prevent duplicate queue inserts. Worker claims use row locks, leases and a maximum of eight attempts. Transient failures retry with exponential delays; expired devices are removed. A worker crash after the push provider accepts a message can still cause a retry; stable notification tags reduce duplicate display. Delivery is at-least-once, not exactly-once.
- Failed in-app persistence aborts the underlying transaction instead of silently losing its notification. SQL errors must be resolved before retrying that action.
- Registration and unregistration derive ownership from verified sessions. Staff registration sends its managed-auth bearer token. The new service-only subscription table supports multiple devices and excludes unverified legacy registrations. Existing permitted browsers re-register on portal load; do not manually copy old subscription rows.
- Push messages contain a generic portal-update message; details remain in the authenticated in-app inbox. Registration accepts known HTTPS push providers only. Web Push remains optional: denying browser permission does not prevent in-app notifications.
- Removed redundant browser document/support alerts and best-effort signature/payment notification inserts. Manual staff push sending remains separate from the durable workflow queue.

Rollout:
1. Run `supabase/portal_workflow_notifications.sql`, then deploy this code as one coordinated rollout. Old signature/payment code can briefly duplicate notifications if used between these steps.
2. Run `supabase/portal_workflow_notifications_verify.sql` and `supabase/portal_workflow_notifications_test.sql`. The latter uses temporary fixture tables and rolls back every notification/queue entry. Neither sends push messages.
3. Keep existing VAPID keys if configured: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_EMAIL` (a mailto address). If absent, configure a matching Web Push key pair; never regenerate a working pair just for this change.
4. Configure the hosting scheduler to POST `https://erp.netgainstudio.com/api/push/dispatch` every minute with header `Authorization: Bearer <CRON_SECRET>`. Reuse the existing server CRON_SECRET; do not put it in a URL or client-side variable. The dispatcher claims up to 20 jobs per call. If VAPID is absent, it returns 503 without consuming queued jobs.
5. Open staff/client portals to refresh subscriptions, submit one requirement, make one approval decision, send a support reply, and complete a provider test payment/signature. Check the in-app inbox immediately and browser push after the next dispatch. The verification query reports pending and exhausted jobs; investigate failures before resetting attempts on exhausted jobs.

Local tests: `scripts/check-workflow-notifications.cjs` covers forged registration identity, owned deletion, push-host validation, worker auth, successful acknowledgement, transient retry, and expired-device cleanup. Existing support, workspace-action, meeting-entry and payment-matching tests pass; TypeScript passes. Real SQL trigger execution and live push-provider testing remain unverified in this chat.


## Atomic signing and support follow-up — 8 December 2026
The owner confirms the workflow notification rollout is done. Do not repeat that migration.

This batch replaces multi-request signing writes with a service-only database transaction. It locks the document, checks ownership/token validity and current publication, rejects a changed document snapshot, and writes the signature, signed status, timeline, version snapshot and token usage together. Existing workflow notification triggers run inside the same transaction. A matching retry returns the stored verification certificate; a different signing attempt against an already signed version is rejected. Existing duplicate signatures are reported for review, never silently deleted.

Client and staff support replies now use a transaction that locks the ticket and saves the message, status and audit entry together. Reply IDs are retained across failed requests, including uploaded attachment references. Matching retries do not create another message/notification or reopen a ticket closed afterward. Client closing also appends its audit entry atomically. A support audit merge trigger preserves concurrent timeline additions from existing staff metadata editors. Staff task/project conversion actions are separate workflows and have not been made transactional in this batch.

Rollout: run `supabase/portal_atomic_workflows.sql`, deploy the code, then run `supabase/portal_atomic_workflows_verify.sql` and `supabase/portal_atomic_workflows_test.sql`. The test creates isolated fixture records and rolls back all changes/notifications. Review any duplicate signature rows returned by verification. Test a signed document, repeated signing request, reply retry, and reply/close race using separate browser sessions.

Local mocked route checks cover stable signing retry keys, authoritative certificate results, foreign ownership, input validation, transaction conflict handling, and server-derived support identity. They do not execute PostgreSQL transactions or establish live concurrency correctness; the provided SQL regression test and live race tests remain pending.

## Support conversion transactions (December 8, 2026)

User confirmed the atomic signing/support-reply migration and deployment. The next batch moves support-to-milestone and support-to-requirement conversions to a staff-only API requiring both support:update and projects:update (or module/all permission).

Run `supabase/portal_support_conversions.sql` before deploying this code. Run `supabase/portal_support_conversions_test.sql` in SQL Editor afterward; it rolls back its fixtures and checks permissions, cross-client rejection, retry deduplication, milestone preservation, and audit counts. Local route checks: `node scripts/check-support-conversions.cjs`.

The transaction locks the ticket and project, rejects ambiguous legacy client labels or a different client, updates the project and both audit trails, and records one conversion per ticket/project/kind. Repeating that conversion returns the existing result, even with an edited title; edit the created project item to change it. Existing conversions made before this migration are not backfilled into the deduplication ledger. SQL and concurrent database execution still require Supabase validation; local checks mock the RPC.


## Dependency upgrade — 8 December 2026

The owner confirmed the support conversion migration and deployment. This batch upgrades Next.js to 16.5.1, React/React DOM to 19.3.1, SheetJS to the official 0.20.3 tarball, and compatible UI/transitive packages. Next.js 15.5.29 was evaluated first but its transitive PostCSS advisory led to choosing 16.5.1. Package-lock.json pins the resolved artifacts; npm audit reports zero known vulnerabilities at verification time (not a guarantee of absence of vulnerabilities).

Dynamic API route parameters are awaited, and client detail/signing pages use useParams. Webpack remains explicit in dev/build scripts to retain PDF-related aliases. ESLint now uses its CLI and flat configuration; the stricter rules expose an existing cleanup backlog (110 errors and 16 warnings on the first run), not a passing lint gate. The existing middleware convention still works but has a deprecation warning; migration to proxy is deferred to an authentication-focused change.

Deployment: no new SQL migration. Use Node.js 22.14+ (Node 24 LTS recommended), deploy package.json and package-lock.json together using npm ci, and run npm run build. All 13 scripts/check-*.cjs checks passed, including new real XLSX/XLS/XLSM import fixtures. Authenticated browser smoke checks and PDF visual checks remain outstanding.

References: https://nextjs.org/support-policy ; https://nextjs.org/docs/app/guides/upgrading/version-16 ; https://docs.sheetjs.com/docs/getting-started/installation/nodejs/

Final local validation: production build completed successfully on Next.js 16.5.1, including TypeScript and generation of 75 static pages. Manifest and lockfile dependency specifications match. The SheetJS regression script passed for all three workbook formats. No deployment was performed by the assistant. Browser smoke testing remains required after deployment.

## Deployment warning follow-up — 8 December 2026

Pinned engines.node to 24.x in the manifest and root lockfile metadata so Vercel cannot select Node 26 from an open-ended range. Renamed middleware.ts/export middleware to proxy.ts/export proxy, preserving routing and cookie behavior. Added a version-specific allowScripts entry for unrs-resolver@1.12.2 after inspecting its native-binding preparation postinstall script and napi-postinstall helper; no blanket script approval is enabled.

The deployment's cache-dir warning has no corresponding repository configuration. If NPM_CONFIG_CACHE_DIR/npm_config_cache_dir is configured in Vercel, replace it with the supported NPM_CONFIG_CACHE/npm_config_cache setting; otherwise it may be supplied by the hosting build environment. No environment variables were changed here.

Recharts 2 deprecation remains pending its v3 chart migration. ESLint 9 deprecation remains pending compatible React lint plugins: the installed eslint-plugin-react declares support through ESLint 9, not 10. These warnings are not suppressed. Proxy routing regression checks pass; authorization still resides in server endpoints and database policies, not cookie presence in the proxy.

## Standard PDF layout validation — 8 December 2026

Rendered and visually inspected all eight pages across synthetic SOW (3), Agreement (3), Quotation (1), and Invoice (1) fixtures. Fixed orphaned Markdown headings, table-header separation, table cell spacing, missing continuation-page top padding, and payment-summary splitting. Bundled regular/bold Noto Sans under its SIL Open Font License so body text supports the rupee glyph. Kept monetary labels formatted as INR. Font tracing explicitly includes the assets in API deployments, verified in the generated PDF route trace.

Validation: `node scripts/check-pdf-layout.cjs` generates samples under output/pdf; Poppler renders inspected visually. Production build including TypeScript passed. The invoice QR was visually inspected, but scanner decoding and a real payment were not tested. Fixtures use dummy recipient/payment details and are not client documents. Existing published PDFs are not rewritten; regenerate to apply layout changes.

Pending, distinct from this completed standard-layout batch: custom HTML PDF fidelity (the download generator currently selects the standard React-PDF layout rather than rendering htmlContent), real signed-document samples, legacy corporate/minimal/elegant theme visual checks, and live template persistence across redeploys. Do not mark the entire PDF workstream complete.

## Custom HTML PDF downloads — 8 December 2026

Completed the custom HTML download implementation listed above: the server now renders stored HTML templates with Chromium instead of replacing them with the standard layout. It preserves saved document numbers, dates, client address, custom fields and totals, adds a client signature certificate, and supports the `{{qrCode}}` payment image placeholder. Canonical document values cannot be overwritten by custom fields. The ad-hoc PDF and HTML preview endpoints now require staff document-read permission; staff callers pass their session token. Existing authorized client document download routes remain in use.

The renderer disables JavaScript and blocks external/file requests. Custom templates must embed images and CSS; external image/stylesheet dependencies produce an explicit error. Windows development uses installed Chrome/Edge (or PDF_CHROME_EXECUTABLE_PATH); production bundles @sparticuz/chromium. Deploy package.json and package-lock.json with the code using Node 24. No SQL migration is needed.

Validation: production build and TypeScript passed, as did all 15 non-renderer regression scripts. A synthetic signed custom invoice was rendered, its single page visually inspected, and its QR decoded from the PDF raster with matching payee, amount, currency and document reference. The custom-render test also confirms external image requests are rejected. All three PDF-serving function traces contain Chromium and bundled fonts (approximately 164 MiB of traced files each). Run `node scripts/check-custom-pdf.cjs` with Chrome and Poppler installed to reproduce; samples use dummy details. Live serverless execution has not been tested.

Still pending PDF validation: actual signed-document examples, legacy corporate/minimal/elegant themes, custom templates with their real content, and template persistence/download smoke checks after deployment. QR decoding is now checked locally; no payment was initiated. Existing PDFs require regeneration to receive these changes.

## Signature font reliability and legacy dates — 8 December 2026

The owner confirmed deployment of the custom HTML PDF batch above. In this follow-up, bundled the existing Dancing Script, Alex Brush and Sacramento signature fonts with their SIL Open Font Licenses. Typed signatures no longer require a Google Fonts request during PDF generation. Legacy theme date labels now use the saved document date rather than the date of regeneration.

Ran `node scripts/check-pdf-layout.cjs --signed-themes` without network access. Standard, corporate, minimal and elegant signed Agreement fixtures render with all three signature fonts; seven pages were visually inspected. Text assertions verify a historical saved date, signer name and verification ID in every theme. TypeScript passed. The three legacy examples keep each signature block intact on a second page; this check does not establish pagination for every possible content length. The existing API font-tracing wildcard includes the new TTF files.

Deployment: code and public/fonts assets only, no SQL. These checks use synthetic signatures, not real signed records. Real signed-document downloads, long-content legacy variations, real custom templates and post-deployment persistence checks remain live validation work.
## Razorpay reconciliation

Run `supabase/payment_reconciliation.sql` before deploying the corresponding checkout, webhook and Finance changes. The server records captured payments against the locked invoice. Repeated delivery of the same settlement is acknowledged. A conflicting capture, missing referenced invoice, or amount/currency discrepancy is retained for review. Bookings outside this portal without an invoice reference are ignored by the webhook.

In Finance → Payments to review, compare the payment ID and order ID with the gateway. After resolving the discrepancy, record what was done and select Mark reviewed. This closes the review and records the staff identity. Refunds and financial adjustments are separate actions. Provider test-mode callback and webhook delivery still need an end-to-end check after deployment.
## Client Home and navigation — 9 December 2026

Owner confirmed payment reconciliation deployment. Client Home now places Needs your attention above the dashboard tabs, excludes signed and revision-pending documents from signature requests, and excludes settled/cancelled invoices from payment prompts. Document and project selections are carried in tab URLs. Document notifications generated with a matching document reference offer an Open document action. Unavailable document links show an explicit message. Initial loading failures offer Retry, and incomplete action data suppresses the all-caught-up message.

TypeScript, client access/workspace/notification checks, and the navigation-state regression checks passed. The navigation test exercises the page's URL writer and document-selection effect for restored URLs, close/back state, encoded IDs, duplicate history entries, unavailable documents and type mismatch. Authenticated browser behavior and visual layout still require verification. This batch needs code deployment only.

## Client section loading failures — 9 December 2026

Failed notifications, meetings, reports and workspace requests now produce an explicit unavailable message with Retry instead of appearing as empty collections. Failed document/project collections also block their affected sections. Home reports partial refresh failures, and incomplete action data suppresses the all-caught-up message. Successful empty responses remain valid empty states.

Local request tests cover HTTP denial/server failures, network failure, invalid JSON, valid empty data and retry recovery. Client read-boundary and navigation regression checks pass. Authenticated browser and deployed behavior still need verification. Deploy code only; no SQL migration is required.

## Client workflow extraction — 9 December 2026

Meetings and Notifications now live in separate typed components under components/client-portal. The dashboard retains authenticated fetching, section-error gating, mutation callbacks and document navigation. Shared document/notification record contracts prevent the views from importing the dashboard. Existing booking identity prefill, upcoming-call links, unread state and unambiguous document links are preserved. No database changes are required.
