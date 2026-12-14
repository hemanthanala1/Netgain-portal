# Project Google Drive connection

Settings manages the Google Drive connection for the signed-in staff member. A workspace with an explicitly linked folder uses its saved Drive owner, including when a client opens the workspace. It does not switch to another staff member or the client’s separate personal Drive when the saved connection is missing. A workspace without a saved owner uses the viewer’s own connection; a legacy folder without an owner can be explicitly relinked after checking access.

A portal disconnect stops using the saved connection. It does not delete Drive files, unlink a project’s saved folder, revoke independently granted Google sharing permissions, or disconnect Google Calendar. Reconnect from the same Netgain account and select the Google account that has access to the saved folder.

## Owner-controlled release test

Use a test Google account, a dummy project, and an owner-controlled client login. Do not disconnect a production user or use a real client’s files.

1. In staff Settings → Storage Providers, connect the test Drive. Open the dummy project’s Workspace Files and upload a dummy file to the saved folder. From the test client’s Files & Docs, confirm access to the same workspace.
2. Keep both files views open. Disconnect in staff Settings. On tab focus or the next visible-page check, both views should report Drive unavailable/disconnected, stop listing Drive files and offering Drive uploads, and continue to show files stored in the portal.
3. Reconnect the same account. Reopen both views and confirm the original folder and dummy file return; no second folder should appear. Confirm Calendar remains connected.
4. With an unrelated staff Drive connection present, repeat step 2. Neither view should use that account as a fallback.
