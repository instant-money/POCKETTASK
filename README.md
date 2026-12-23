# Pocket Task

A mobile-friendly lead registration site + secure staff dashboard for Pocket Task.
This is a Netlify-ready full-stack source project, not a live deployment. No customer records or actual credentials are included.

## Customer flow
1. Enter full name and email and consent to registration/follow-up.
2. Server selects an active receptionist by transaction-serialized round-robin and stores the customer record.
3. A cryptographically random, database-unique code (e.g. PT-2FC61A9D3B0E) appears with name, email and assigned Telegram profile link.
4. After four seconds the browser opens the assigned representative's Telegram conversation. The customer can copy the code or cancel the redirect. The deep link pre-fills the code; the customer must send the message themselves. No email address is included in the Telegram link.

## Roles
- Super administrator: customer records, search and paid/unpaid filtering; staff creation, password reset, disable/enable, Telegram profile-link changes; overall paid/unpaid and total INR collected; per-agent assignments, paid assignments and amounts actually marked paid by that agent; last 50 payment change events. Super admin can verify any code and update its payment.
- Receptionist: sign in with email and password, verify only codes already assigned to their account, see the verified customer's information and mark paid/unpaid with an INR amount. They cannot view a customer directory, manage staff, or see other agents' customers.
- Staff sign-in is available via the three dots in the top-right corner, or /#admin. A hidden shortcut is not security; server-side authorization protects the APIs.

Payment values are manual records, not a payment gateway or confirmation of bank transfer. Marking unpaid clears the current recorded amount; update history retains previous values.

## Deploy using GitHub, Supabase & Netlify

1. Extract the source and push these files to the intended GitHub repository. Never commit credentials or real customer data. The included .gitignore excludes local env files and dependencies.
2. Create or select a Supabase PostgreSQL project. Confirm the plan and quota first. In Supabase SQL Editor, apply `supabase/migrations/20261221000100_create_pocket_task.sql` to the intended fresh database. It creates the private `pocket_task` schema, enables RLS on all app tables, and removes browser API roles' access. For a fresh environment also apply `supabase/setup/restricted_runtime.sql` once; it creates a restricted, non-login database role and the hashed integration key table. Apply `supabase/setup/telegram_rotation.sql` to enable the persisted round-robin queue. Privately provision a strong runtime role password and enable login (do not put the password or verifier in source). The browser never connects directly to Supabase.
3. In Supabase Dashboard click Connect. Select the shared transaction pooler connection string (port 6543), use the restricted `pocket_task_runtime.<project-ref>` username and its actual password privately, and enable validated TLS (see Supabase's SSL documentation). The backend uses parameterized, unnamed PostgreSQL queries and transactions. No service-role key or publishable key is required in client JavaScript.
4. Connect your GitHub repository to the intended Netlify project via Import from Git. `netlify.toml` sets the public directory and functions path; no frontend build step is required.
5. In the Netlify environment variables panel, configure these for the server:
   - DATABASE_URL — Supabase PostgreSQL pooled URL with TLS (secret).
   - SUPER_ADMIN_EMAIL — your selected work email.
   - SUPER_ADMIN_PASSWORD — required only for an unseeded database (secret). For an existing seeded Super Admin, omit this value.
   - Integration API key: generate a random `pt_` key with 64 lowercase hex characters and store only its SHA-256 hash in `pocket_task.integration_keys`. Never store the raw key in code or GitHub.
   Use Functions scope where available. If your plan only offers all scopes, review this broader access before setting any secret. Never place these values in the repo or frontend.
6. When ready and authorized to deploy, deploy the site. The first API request seeds the first super administrator. Change the initial password in your dashboard after sign-in; changing the environment password does not change an existing user's password.
7. Staff menu: click the three dots, sign in as Super Administrator, then create at least one receptionist with that person's public Telegram profile link (https://t.me/username), then use Reset Password to set their login credentials.
8. Test the entire workflow with non-sensitive data in a test database before advertising. Verify staff access isolation, Telegram profile links, payment status updates, privacy notice, data retention, backups and relevant advertising requirements. Avoid sharing preview links with real customer data.

Reference: [Supabase PostgreSQL connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase SSL](https://supabase.com/docs/guides/database/psql), [Netlify Functions](https://docs.netlify.com/build/functions/get-started/).

## API
All endpoints are on the deployed Netlify domain and return JSON. POST endpoints require JSON bodies. Keep credentials and API keys out of public frontend code. Browser staff actions use an HttpOnly SameSite session cookie with a 12-hour expiry. There is no public customer-data API or exposed database credential.

| Method & path | Auth | JSON fields |
|---|---|---|
| POST /api/register | Public, throttled | name, email, consent=true |
| POST /api/login | Staff credentials, throttled | email, password |
| POST /api/logout | Staff session | {} |
| GET /api/me | Staff session | — |
| POST /api/verify | Staff session + assigned customer or super | code |
| POST /api/payment | Staff session + verified customer | code, status, amount (INR decimal if paid) |
| POST /api/password | Staff session | current_password, new_password |
| GET /api/dashboard?page=1&search=&status=all | Super only | — |
| POST /api/staff-create | Super only | name, email, telegram_link (full HTTPS profile URL) |
| POST /api/staff-update | Super only | id, name, telegram_link, active |
| POST /api/staff-reset-password | Super only | id, new_password |
| GET /api/integration-stats | Bearer integration key | — |

The optional integration endpoint validates the SHA-256 hash of a live integration key from the database and only returns aggregate totals; it never returns personal information. Deactivate the stored key hash to revoke it. Call it from a private backend, not client-side JavaScript:
```sh
curl -H "Authorization: Bearer $INTEGRATION_API_KEY" "https://YOUR-NETLIFY-DOMAIN/api/integration-stats"
```
GitHub stores source code. The live API and its secrets belong on Netlify, not in a GitHub repository.

## Development and validation
Use Node.js 22+ and npm.
```sh
npm ci
npm run check
npm test
```
For a full local integration test, apply the Supabase migration to a separate PostgreSQL test database, set the env variables in your local shell and start `netlify dev`. No production deployment is included in this archive.

### Hosted Edge API (no pooler hostname required)

The production deployment can use the Supabase Edge Function located in `supabase/functions/pocket-task`. It obtains the database host from Supabase's automatically provided connection URL, replaces the privileged username/password with the restricted Pocket Task runtime role and credential, and performs all database operations with that restricted role. Netlify forwards same-origin API requests over HTTPS, using a Pocket Task-only credential stored privately in Netlify (`POCKET_TASK_DB_SECRET`). Configure `POCKET_TASK_EDGE_URL` to the deployed Function URL. The published source contains only the SHA-256 credential fingerprint, not the credential; rotate the fingerprint together with the runtime role password and Netlify secret. The main API logic is identical to the local connection mode (`lib/api.mjs`); keep the Edge function copy synchronized on future changes.

### Session cookie handling

Netlify must reissue only the Pocket Task session cookie, not Supabase gateway cookies. The proxy validates the opaque token, creates a host-only HttpOnly/Secure/SameSite=Strict cookie, and clears it at logout. Successful staff logins also reset that account's failed-attempt counter; the IP-based rate limit stays active.

### Telegram rotation and staff passwords

Paste a public HTTPS profile URL such as https://t.me/username. The server normalizes it to an internal unique username; customers see the full link and go to that profile with a prefilled code. Invite links and unrelated URLs are rejected. A monotonically increasing assignment turn and a transaction advisory lock ensure each active representative receives one registration before the cycle repeats (including concurrent registrations). Staff creation no longer requires a temporary password. A random inaccessible credential is stored until the Super Admin chooses Reset Password, which also revokes the receptionist's previous sessions. Existing customers, links and passwords are preserved.

### Fresh app UI

The new staff form can be opened directly at `/?v=staff-control-4#staff`. HTML and script assets use a new versioned URL with no-store response headers to avoid stale forms. Existing tabs must load the page again to execute updated JavaScript. The direct staff page prompts for login when needed and still enforces the same server-side role access.

The staff form accepts a public Telegram profile link, a t.me/username link without a scheme, or @username; it normalizes all three to HTTPS. Save creates the receptionist and immediately displays the saved row and confirmation, without requiring a password. Password reset remains a separate action. Duplicate email and Telegram link errors are shown inline.

Apply supabase/setup/staff_lifecycle.sql before deploying the updated backend. New staff can set a permanent login password on creation or reset it immediately afterward. Disabled staff cannot sign in or receive new registrations. Delete archives the account, removes its login credentials and Telegram identifier, and preserves customer and payment history. Legacy staff have an unknown password status until sign-in/reset.
