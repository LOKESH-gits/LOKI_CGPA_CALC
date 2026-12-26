# LOKI_CGPA CALC — deployment checklist

Chosen architecture: **Render Free Web Service + Supabase PostgreSQL (private server-side state) + optional Google Sheets mirror**. Frontend and API are served by the same Render Node service.

## A. Prepare Supabase

1. Create a Supabase project. Choose a nearby region (Singapore is a sensible first choice for users in India if available).
2. Open **SQL Editor → New query**.
3. Paste and run the complete contents of `supabase/schema.sql`.
4. Confirm the table `public.loki_app_state` exists. It must have `id` (text primary key), `payload` (jsonb), and `updated_at` (timestamptz).
5. Open **Project Settings → API Keys**. Copy:
   - Project URL → `SUPABASE_URL`
   - A server-side Secret key beginning `sb_secret_` → `SUPABASE_SECRET_KEY`
6. Do not use the publishable key. Never put the secret key in frontend JavaScript, GitHub, screenshots, or Google Sheets.

The SQL enables RLS and grants access only to the server-side `service_role`. The backend's secret key bypasses RLS, so its environment variable is highly sensitive.

## B. Push the corrected project to GitHub

From Termux, after extracting the corrected ZIP:

```bash
cd ~/LOKI_CGPA_CALC
node --check server.js
npm test
```

Then create/push the repository (if it does not already exist):

```bash
git init
git add .
git commit -m "Prepare LOKI_CGPA CALC for Supabase and Render"
gh repo create LOKESH-gits/LOKI_CGPA_CALC --public --source=. --remote=origin --push
```

If the repository already exists, add its existing remote and push to the intended branch instead of creating a duplicate. Never commit `.env`, database dumps, Supabase keys, Apps Script secrets, or creator passwords. `.gitignore` excludes local database files and should also exclude `.env` files.

## C. Create the Render service

1. Open the Render Dashboard and choose **New → Blueprint** if you want Render to read `render.yaml`, or create a **Web Service** manually from the GitHub repository.
2. Select the repository `LOKESH-gits/LOKI_CGPA_CALC` and the branch you pushed.
3. Confirm these settings:
   - Runtime: Node
   - Plan: Free
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/api/config`
4. Add/confirm these environment variables:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22.16.0` (or a supported Node 22 patch) |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SECRET_KEY` | Supabase `sb_secret_...` key |
| `SESSION_SECRET` | Generate a unique random secret (at least 32 random bytes) |
| `CREATOR_USERNAME` | `lokesh` or your preferred creator username |
| `CREATOR_PASSWORD` | A unique strong password, 12+ characters recommended |
| `SHEETS_WEBHOOK_URL` | Optional; leave blank until Apps Script is deployed |
| `SHEETS_SECRET` | Optional; set the same random secret as Apps Script `SECRET` |

`render.yaml` marks secrets as `sync: false` and generates a `SESSION_SECRET`. Enter the other secret values in Render's environment settings. Never paste secrets into GitHub or chat.

5. Start the first deployment only after the SQL table and required environment variables are ready.

## D. Verify Render and Supabase before enabling real students

1. Open `https://YOUR-SERVICE.onrender.com/api/config`. Expect HTTP 200 and a JSON response containing the site configuration, syllabus and department list.
2. Open the homepage and Creator login. Log in with the configured creator username/password.
3. Register a dedicated test student. Save one GPA and one CGPA calculation.
4. In Supabase Table Editor, confirm `loki_app_state` has one `main` row and a non-empty `payload`.
5. Wait for the save debounce (at least 1 second), then manually restart the Render service. Log in again with the test student and verify the saved records remain.
6. Test Creator Studio account editing, password reset, syllabus editing and audit log. Do not use real student data during this test.
7. Check Render logs for database save/startup errors. The app must not be running in local JSON fallback in production.

## E. Optional Google Sheets metadata mirror

1. Create a Google Sheet and open **Extensions → Apps Script**.
2. Replace the Apps Script editor contents with `apps-script/Code.gs` from this project.
3. Change `SECRET` from the placeholder to a long random value. Set the same value as Render's `SHEETS_SECRET`.
4. Run `setup()` once from the Apps Script editor and approve Sheets permissions only.
   - This clears legacy rows from the Accounts tab if its old header contains `passwordHash`, because old password hashes must not remain in the Sheet.
   - It clears names and register numbers from historical PublicLog rows.
5. Deploy → New deployment → Web app. Execute as **Me**. Access: **Anyone** (the endpoint is protected by the shared secret; do not share the secret).
6. Copy the Web App URL ending `/exec` into Render as `SHEETS_WEBHOOK_URL`. Redeploy/restart if environment variables changed.
7. Log in to Creator Studio → Google Sheet. Test connection, then use **Send everything now**.
8. Confirm Accounts has no password/passwordHash column and PublicLog has no student names or register numbers. Confirm Google Sheets contains profile metadata only; photos remain in the private Supabase Storage bucket.

Google Sheets is a reporting mirror, not the primary database. Supabase remains the source of truth.

## F. Final go-live checklist

- [ ] Supabase schema created; secret key stored only in Render.
- [ ] Production startup succeeds with `NODE_ENV=production`.
- [ ] `/api/config` returns HTTP 200.
- [ ] Student signup/login works.
- [ ] GPA and CGPA calculations match hand calculations.
- [ ] Saved records survive a Render restart.
- [ ] Creator-only APIs reject student sessions.
- [ ] Two test accounts cannot read, edit or delete each other's saved GPA/CGPA records.
- [ ] Public profile directory exposes only name, department, year and bio; profile photo is served on profile detail only.
- [ ] Public profile endpoints never expose register number, email, phone, account status, password hash or saved records.
- [ ] A student can opt in to a public profile, turn it off later, and its hidden direct URL returns 404.
- [ ] Creator account reset works and is audited.
- [ ] Google Sheets contains no password hashes.
- [ ] Public analytics contain no names/register numbers.
- [ ] Syllabus discrepancies are resolved or clearly flagged before official use.
- [ ] Browser end-to-end test completed on a real browser.

## Known limits before production use

- The Supabase adapter stores the app state in one JSONB row. It is suitable only for a small single-instance MVP; move to normalized tables and transactional writes before multi-instance scaling or significant user growth.
- Profile photos use the private Supabase Storage bucket `profile-photos`, resumable TUS uploads, server-issued signed upload tickets, server-side object verification, and short-lived signed read URLs. The Supabase service-role key stays on the server.
- Render Free spins down after inactivity and can take about a minute to wake. Local filesystem changes are ephemeral; production app data is therefore stored in Supabase.
- `test/e2e.cjs` needs Playwright and a compatible browser. It is not included in the dependency-free `npm test` command.
- BME Semester VII still has a source discrepancy: printed total 18 credits, listed course credits sum to 17. Verify against the official curriculum before enabling that semester for authoritative results.
