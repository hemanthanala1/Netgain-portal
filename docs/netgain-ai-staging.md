# Netgain AI: first reviewable increment

Status: gated implementation preview. Production is unchanged. Do not enable against production data or roll out to real customers until installation and permission checks are complete.

## Implemented
- /ai-hub/assistant: private staff conversations, search/rename/archive, streamed text, stop/retry, and native CRM lookup results. Existing AI Studio assets and routes remain.
- /find-client NAME: runs only for authenticated active staff with AI Hub and CRM read access. It uses the same canonical CRM source and user-scoped CRM access. The query and results are not sent to a provider or stored in chat history.
- AI Engine uses the existing workspace AI configuration. Provider keys are encrypted and masked; legacy plaintext keys must be re-entered with the deployment encryption key already configured. SMTP/payment behavior is not changed. OpenRouter, OpenAI, Gemini, Claude, and explicitly allowlisted Groq/Together endpoints support text streaming. Free-only OpenRouter requests use zero-price limits and do not fall back to paid models.
- Model requests are budgeted against per-user UTC daily and monthly request limits. Where supplied by the provider, token counters are stored with private minimal execution status. Activity & Usage shows the last 40 requests for the signed-in actor. Billing estimates and workspace-wide budgets are not implemented.

## Isolated staging
1. Use a separate Supabase project/database and dummy data. Apply the current baseline migrations, then supabase/netgain_ai_foundation.sql. Re-run the migration in staging to confirm repeatability. The legacy direct-access AI tables still require separate policy remediation and migration approval.
2. Keep NETGAIN_AI_ENABLED=false in production. On isolated staging only, configure the deployment encryption key, then save a single provider key and explicit text model through Workspace Settings → AI Engine. Turn the feature on in staging. To test at zero cost, begin with the OpenRouter free router and leave free-only enabled. Do not enter keys into a chat.
3. Verify sign-in with two distinct employee accounts and two client accounts. Verify each employee sees only their conversations, that client accounts and inactive staff cannot access the API, and that an employee without CRM read cannot run the lookup. Use synthetic records only.
4. Verify real free-router text streaming, rate limits, aborts, and missing-provider behavior with synthetic messages; verify no paid fallback. Do not run paid or real customer data tests by default.
5. Add permission-reviewed business writes one operation at a time after the matrix and controlled staging gate. No account creation, credential handling, invoices, publishing, payment recording, or external sending is available in this increment.
6. Pending: exact-payload approval persistence/execution, actual CRM drafting and writes, connected knowledge, skills execution, voice, attachments, model choice/testing, remaining navigation, reporting, automation and wider QA. The current assistant must not claim to do these.

## Provider references
- [OpenRouter free router](https://openrouter.ai/docs/cookbook/get-started/free-models-router-playground)
- [OpenAI Chat API](https://developers.openai.com/api/reference/resources/chat)
- [Gemini streaming](https://ai.google.dev/api/generate-content)
- [Claude streaming](https://platform.claude.com/docs/en/build-with-claude/streaming)

## Private prospect approval prototype

Apply supabase/netgain_ai_prospect_proposals.sql to the isolated staging database after the foundation migration. Set NETGAIN_AI_PROSPECT_PREVIEW=true and set NETGAIN_AI_PROSPECT_STAGING_URL to the exact URL of the separately provisioned staging Supabase project (no trailing slash required). Keep this off anywhere that shares production data. Production-target Vercel deployments explicitly refuse the prototype even if flags are set.

From AI Hub → Prospect approvals, stage a synthetic name/email and optional business/note. The exact proposal is owned by its creator and expires after 30 minutes. Edits create a different proposal; approval only approves the shown private draft. It does not write to CRM, send a message, contact an AI provider, issue a credential or change customer state. The original CRM workflow stays the only way to save a CRM record.

Test with two independent authorized staff accounts and one without CRM create access. Verify that another staff user cannot read or resolve the proposal, a different revision cannot be approved, duplicate retries do not create another draft or reapply a decision, and a pending draft with an existing CRM email cannot be approved. A matching email is checked against the signed-in actor's canonical CRM visibility at approval time; it is not a guarantee against global duplicates or a substitute for future CRM write constraints. No test should use live identities.
