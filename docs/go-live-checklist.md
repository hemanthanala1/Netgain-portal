# Netgain Portal: controlled launch checklist

Use one limited staff account and two owner-controlled client accounts with separate email addresses and dummy records. Use separate browser profiles. Never send tests or invitations to real customers during this check.

- [ ] From a fresh session, staff and both clients can sign in once and land on the right dashboard. Sign out and confirm dashboard reload requires signing in again.
- [ ] Publish a sample quotation and invoice and attach one project file for Client A. In admin, compare the PDF from All Documents with the individual page. Confirm the template, item prices, totals, payment information, and file all match.
- [ ] Client A sees the published items, but Client B does not. A limited staff account only sees its assigned modules and permissions. Verify unpublished drafts stay hidden.
- [ ] Client A signs or approves a sample document, submits a requirement, and opens a support ticket. Staff replies. Check in-app alerts on both sides, their destination links, and persistence after marking them read and reloading.
- [ ] Complete one provider test-mode payment against a sample invoice. Confirm one paid state and the expected notification. Do not run a real charge.
- [ ] If device notifications are promised, first confirm the current rollout configuration and review any queued notifications before enabling dispatch. Test with an owner-controlled device and account only. Confirm the service worker, web app manifest and icons are served without sign-in. On an iPhone or iPad, add the portal to the Home Screen and enable notifications from there.
- [ ] If clients will connect Google Drive or Calendar themselves, check the consent flow with a permitted external test account. Do not represent an unverified Google integration as ready.
- [ ] Use the current database verification scripts described in [the cutover guide](portal-cutover.md) if deployment state is uncertain. Do not rerun legacy installers over an existing production database.
- [ ] After tests pass, invite one consenting pilot client. Broaden the rollout only after their first document and support workflow succeed.

If access controls, document accuracy or payment fails, pause invitations. If only device push is pending, communicate that notifications are available in the portal before inviting any pilot user.
