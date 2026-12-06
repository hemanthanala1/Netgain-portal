## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

For existing Supabase deployments, apply [`supabase/add_member_permissions.sql`](./supabase/add_member_permissions.sql) before deploying. It adds per-member permission overrides; `NULL` keeps the member's role-based permissions.
