# Netgain Portal audit: December 12, 2026

Reviewed the repository against the deployed PR #5 baseline. This was a repository and isolated runtime audit, not a certification of every signed-in workflow.

## Changes

- Staff search now requires a verified staff session and checks each module's read permission. Searches use the signed-in staff user's database access, not service-role access. Results do not expose raw project file URLs.
- Search treats punctuation literally, drops superseded responses, distinguishes failed/partial search from no results, and keeps recent searches out of shared browser storage.
- Support drawer queries stay tied to the selected ticket. Status, assignment, priority and internal notes only show success when the database confirms the record change.
- Project files, reports and reviews no longer show success on rejected or no-op writes. Project notifications go to the client linked by CRM ID instead of a company or contact name. An unlinked project reports that no client notification was sent.
- New quick projects and campaign strategies keep the CRM client chosen in the picker. A typed name on its own remains internal; existing ownership is not changed.
- Client notification read status changes locally only for IDs the server confirms.

## Logistics

- No production records, payment configuration, credentials or push scheduling changed.
- The existing [controlled launch checklist](go-live-checklist.md) still applies. Verify two separate client accounts and a limited staff account, then exercise publications and signed PDFs, support and in-app notifications, and a test-mode payment. Test browser/device notifications and Google consent independently if they are part of launch.
- Exercise live staff search first with one authorized and one restricted account. Run searches for dummy records in both allowed and disallowed modules, then confirm access through the corresponding module pages.
- Test project notifications with intentionally similar client display names and verify only the client linked to the project receives the in-app alert. Check unlinked legacy projects before sending notifications.
