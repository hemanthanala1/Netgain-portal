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

1. Run `supabase/portal_security_audit.sql` against staging and production; review grants, policies, ownership, and storage bucket output.
2. Review `supabase/portal_security_cutover.sql` against the deployed schema. It replaces policies and can disable existing anonymous workflows. Do not apply directly to production.
3. Resolve ambiguous and missing client ownership manually. Add explicit ownership writes for newly created records before cutover.
4. After creating the registry table, run `node --env-file=.env.local scripts/migrate-template-registry.cjs` to preserve existing local templates. The script refuses to overwrite an existing registry.
5. Configure a dedicated `CLIENT_SESSION_SECRET`. Link each client account to managed Auth and generate invitation/reset links through the staff-only `/api/client/invitations` endpoint. Delivery is a separate staff action. Existing passwords no longer authenticate.
6. Inventory and migrate old public upload links. Existing public objects are not made private by the new upload route.

## Required follow-up before release

- Replace the CRM account creation/password-reset UI's legacy password writes with managed invitations.
- Finish scoped server access for workspace records, notifications, meetings, support, and submissions; remove broad browser reads and stale client caches. Extend RLS to these tables and signing metadata.
- Verify staff permissions and every client mutation against the final policies. The SQL has not been executed or tested against live schemas.
- Run two-client staging tests: publish, view, sign, decline, revise, pay, upload, submit requirements, deactivate, and download. Verify the second client and anonymous requests cannot read records or files.
- Validate signing concurrency and transactional signature persistence.
- Fix payment amount/order ownership checks and implement idempotent callback/webhook reconciliation; test Razorpay retries in test mode.
- Upgrade dependency versions after checking current advisories and test in staging.
- Render and inspect all four PDF types, custom HTML templates, rupee glyphs, invoice QR, and persistence across redeploys.
- Finish action-needed Home, section-level errors, project/document deep links, workflow extraction, and remaining CRM/project/admin simplifications.
- Retire duplicate modules only after staff usage and linked-record review; no modules or records have been deleted.

## Local validation

`node scripts/check-portal-security.cjs` covers session signature tampering, expiry, fabricated credentials, account deactivation, ownership mismatch, and missing configuration. A production build passed before the final document authorization changes; rerun type checking/build after changes. These checks do not establish live RLS correctness or end-to-end workflow compatibility.
