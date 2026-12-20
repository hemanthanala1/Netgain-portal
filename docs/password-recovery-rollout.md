# Password recovery rollout

Both Netgain sign-in pages have an opt-in self-service link. Supabase Auth sends and verifies the recovery email; the app never retrieves, stores, or displays existing passwords. An isolated PKCE exchange requires opening the newest link in the browser and profile where it was requested. The established CRM client setup/reset link at `/client/reset-password` remains separate.

Before enabling production:
1. Review the Supabase Auth recovery email template and SMTP delivery. Preserve the managed verification link; do not replace it with a naked portal URL or pass passwords by email.
2. Add exact redirect URLs `https://erp.netgainstudio.com/login/reset-password` and `https://erp.netgainstudio.com/client/login/reset-password` to the Auth allowlist. Retain the existing CRM client setup redirect. Do not add wildcard production or preview domains.
3. Verify Supabase Auth throttling, configured password strength (including existing workspace requirements), and SMTP settings. Validate account recovery with one controlled staff account and one controlled client account in isolated staging, including unknown email, expired or reused links, incorrect browser, and successful sign-in. Do not trigger emails for real users.
4. Set `NEXT_PUBLIC_ENABLE_PASSWORD_RECOVERY=true` and the exact `NEXT_PUBLIC_PASSWORD_RECOVERY_ORIGIN` on the verified environment and rebuild. By default self-service stays off. Staging must use its separate Supabase project and monitored test inboxes.
