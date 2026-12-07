# Portal implementation and release status

This branch is a staging implementation, not a completed production security cutover.

## Implemented

- Managed-auth client password verification, server-authoritative session restoration, required signing secret, and account deactivation checks.
- Removed fabricated staff/client credential bypasses in the shared guard and Drive endpoint.
- Server-scoped published document reads; authorized document PDF, action, and signature routes. Signing links authorize one document only.
- Private project upload/download endpoints with identity, project ownership, publication, size, and type checks.
- Database-backed template registry and production settings writes without a filesystem fallback.
- Consolidated admin Documents navigation; client Home, Projects, Documents, Billing, Support navigation and tab URLs.

## Database and identity rollout — not executed

1. User reports running `portal_security_audit.sql` and `portal_security_cutover.sql`. Output and live policies have not been independently verified.
2. Review `supabase/portal_security_cutover.sql` against the deployed schema. It replaces policies and can disable existing anonymous workflows. Do not apply directly to production.
3. Resolve ambiguous and missing client ownership manually. Add explicit ownership writes for newly created records before cutover.
4. User reports completing template preservation. Migration command: `node --env-file=.env.local scripts/migrate-template-registry.cjs` to preserve existing local templates. The script refuses to overwrite an existing registry.
5. Local session secret is configured and CRM invitation UI is implemented. Production must configure a dedicated `CLIENT_SESSION_SECRET`. Link each client account to managed Auth and generate invitation/reset links through the staff-only `/api/client/invitations` endpoint. Delivery is a separate staff action. Existing passwords no longer authenticate.
6. Inventory and migrate old public upload links. Existing public objects are not made private by the new upload route.

## Required follow-up before release

- DONE locally: CRM account creation/reset uses managed setup links; user confirmed the setup flow works.
- Finish scoped server access for workspace records, notifications, meetings, support, and submissions; remove broad browser reads and stale client caches. Extend RLS to these tables and signing metadata.
- Verify staff permissions and every client mutation against the final policies. The user ran the SQL; deployed grants and workflow compatibility remain independently unverified.
- Run two-client staging tests: publish, view, sign, decline, revise, pay, upload, submit requirements, deactivate, and download. Verify the second client and anonymous requests cannot read records or files.
- Validate signing concurrency and transactional signature persistence.
- Implemented checkout ownership and authoritative amounts; callback/webhook match captured payments against provider order, invoice, amount and currency. Conditional updates suppress duplicate transition logs. Still pending: provider test-mode retry/race tests, durable notification delivery and reconciliation of mismatched payments.
- Upgrade dependency versions after checking current advisories and test in staging.
- Render and inspect all four PDF types, custom HTML templates, rupee glyphs, invoice QR, and persistence across redeploys.
- Finish action-needed Home, section-level errors, project/document deep links, workflow extraction, and remaining CRM/project/admin simplifications.
- Retire duplicate modules only after staff usage and linked-record review; no modules or records have been deleted.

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
