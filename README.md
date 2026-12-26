# LOKI_CGPA CALC

GPA and CGPA calculator for Pondicherry University students, with three kinds of visitor in one project. Built by **LOKESH B** `<LB/>`.
Zero npm dependencies — Node 20+ recommended. Supabase is accessed through its REST API.

## Run it

```bash
npm start            # http://localhost:3000
npm test             # calculation + API + Sheets + Supabase adapter tests
```

First start prints the **creator login once** (username `lokesh` + a random password). To choose your own, set them before the first start:

```bash
CREATOR_USERNAME=lokesh CREATOR_PASSWORD='YourStrongPass1' npm start
```

Creator Studio: `http://localhost:3000/creator` (or the "Creator login" link in the footer).
Forgot the password? `RESET_CREATOR=1 CREATOR_PASSWORD='NewPass123' npm start`, then start normally again.

On Android Termux: `pkg install nodejs`, unzip, `cd LOKI_CGPA_CALC`, `npm start`.

## The three roles

| | Public user | Account holder | Creator |
|---|---|---|---|
| GPA + CGPA calculators | ✅ | ✅ (details pre-filled) | ✅ (not logged) |
| Save results, dashboard, profile + photo | ❌ (offered "create account") | ✅ | — |
| CGPA auto-fills saved semesters | ❌ (types each semester) | ✅ | — |
| See usage log / statistics | ❌ | ❌ | ✅ |
| Open / edit any account **without its password** | ❌ | ❌ | ✅ |
| Edit syllabus, grade points, intro lines, creator page | ❌ | ❌ | ✅ |
| Public creator profile page | view only | view only | edits it |
| Browse public student profiles (name, department, year, bio; photo on profile detail) | ✅ | ✅ | ✅ |
| View another student's private dashboard, records, register number or contact details | ❌ | ❌ | creator-only account management |

Flow after a calculation: **Save this calculation / Not now** → *Not now* goes to the creator thank-you page (with "Create your account" at the bottom); *Save* → create account → calculation stored → creator thank-you page.

## Google Sheet (accounts auto-saved)

Creator Studio → **Google Sheet** has the full guide and a *Copy Apps Script* button. In short: create a Sheet → Extensions › Apps Script → paste `apps-script/Code.gs`, change `SECRET` → run `setup()` once → Deploy as Web app (Execute as *Me*, access *Anyone*) → paste the URL + secret in Studio → *Test connection*. `setup()` clears legacy password-hash account rows and removes names/register numbers from historical public analytics rows.
Tabs `Accounts` (profile metadata only), `Records`, `PublicLog` and `Creator` (creator account + creator page text) are created automatically. Profile photos are stored in the private Supabase Storage bucket `profile-photos` and served through short-lived signed URLs; Google Sheets receives no image bytes, Drive links or Storage object paths. Signup, profile edits, password resets, saved calculations and anonymous usage entries are pushed within seconds (retried automatically if Google is unreachable).

**Authentication credentials and password hashes are never sent to Google Sheets.** Passwords are scrypt-hashed in the private server-side application state; the creator can reset a password but cannot retrieve the original password.

## Account isolation and public profiles

Every account-holder session is bound to one internal user ID. The `/api/records` endpoints select, create and delete records only for that session's owner; another account cannot read or change those records. Creator APIs require a separate creator session.

The public `Profiles` directory is a separate allow-listed projection: it shows only a student's name, department, year and short bio; the profile photo is fetched only when opening that profile. It never returns register number, email, phone, account status, password hash or GPA/CGPA history. New accounts are private in the directory by default; each account holder can explicitly opt in from My Profile. This visibility choice does not affect their private login or dashboard.

## Syllabus notes

- IT, CSE, AIDS and BME are loaded from your screenshots; every semester's credits match the printed totals **except BME Semester VII** (printed 18, listed courses add up to 17 — the per-course credits are used and Studio flags it).
- **ECE is built in** (all 8 semesters, totals 19/21/20/20/23/21/18/18 match the printed syllabus). Elective slots (Program/Open Elective) are single courses; the creator can rename them per semester in Studio › Syllabus & grades.
- **Register numbers**: `24TH00XX` — year + `TH` + 4 digits, with real digits in place of XX. Lateral-entry students use `24THL0XX` (e.g. `24THL012`). Anything with letters like XX is rejected in the form and on the server.
- CSE open electives (outside the printed total) are optional: leave blank to skip, grade them to include them.

## Hosting (Render Free + Supabase)

Production uses Supabase as the durable store. The backend persists the app's state in one private JSONB row (`public.loki_app_state`). This is a low-change, single-Render-instance MVP adapter; it is not a normalized multi-instance database. Do not scale the Render service to multiple instances until the data layer is migrated to relational tables/transactions.

1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
2. Copy the Project URL and a server-side **Secret key** (`sb_secret_...`) from Settings → API Keys. Never use the publishable key for this server-side connection and never expose the secret key in frontend code.
3. Create a Render Web Service from this repository. `render.yaml` provides the free service configuration and asks for the secrets.
4. Set `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, `CREATOR_USERNAME`, and `CREATOR_PASSWORD`. Optional Google Sheets values: `SHEETS_WEBHOOK_URL` and `SHEETS_SECRET`.
5. Confirm `/api/config` returns HTTP 200, register a test account, restart the service, and confirm the account can still log in.

Render Free services sleep after 15 minutes without traffic and lose local filesystem changes on restarts/redeploys. This application refuses to start in production unless Supabase and stable secrets are configured. Supabase secret keys bypass RLS and must remain server-side only.

See `DEPLOYMENT.md` for the complete step-by-step deployment and verification checklist. Useful variables: `PORT`, `NODE_ENV`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, `CREATOR_USERNAME`, `CREATOR_PASSWORD`, `SHEETS_WEBHOOK_URL`, `SHEETS_SECRET`.

## Structure

```
server.js              API, auth, Google Sheets outbox (no dependencies)
apps-script/Code.gs    Google Apps Script web app for the sheet
public/js/calc.js      GPA / CGPA engine (shared by browser and server)
public/js/syllabus.js  department / semester course data
public/js/views/       home, calc flow, auth, account, public profiles, studio
test/run.mjs           calculation + API + sync tests · test/supabase-smoke.mjs persistence restart test · test/e2e.cjs browser test (optional, needs Playwright)
```
