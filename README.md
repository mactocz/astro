# 10x Astro Starter

![](./public/template.png)

A modern, opinionated starter template for building fast, accessible web applications.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v22.14.0 (as specified in `.nvmrc`)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run smoke` - Smoke test the auth flow and role access against a running server (`BASE_URL`, defaults to `http://localhost:4321`); creates accounts in a local Supabase, see [Smoke test](#smoke-test)
- `npm run test:e2e` - Browser tests of the assignment page (Playwright, Chromium) against a **local** Supabase only; they build and serve the app themselves and need `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (from `npx supabase status -o env`) and once `npx playwright install chromium`; run after a change to the assignment page; in CI it is the job `e2e`
- `npm run deploy:check` - Read-only check that every migration of `supabase/migrations/` is applied on the linked Supabase project (exit 0 all applied, 1 some missing, 2 not checked); needs `npx supabase login`, see [Deployment](#deployment)
- `npm run deploy` - Release to production: `deploy:check`, then `npm run build`, then `wrangler deploy`; apply the migrations first, see [Deployment](#deployment)

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Astro layouts
│ ├── pages/ # Astro pages
│ │ └── api/ # API endpoints
│ ├── components/ # UI components (Astro & React)
│ └── assets/ # Static assets
├── public/ # Public assets
├── wrangler.jsonc # Cloudflare Workers config
```

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM.

1. Create your `.env` file:

```bash
cp .env.example .env
```

2. Initialize the local Supabase project (creates a `supabase/` config folder):

```bash
npx supabase init
```

3. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

4. Copy the credentials printed by the CLI into your `.env` and `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key from CLI output>
```

5. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://localhost:54323`.

Besides Supabase Auth's built-in `auth.users` table, the app has tables of its own: `public.employees`, `public.shifts`, the three that make up a weekly schedule draft, `public.schedules`, `public.schedule_staffing` and `public.schedule_employees`, and `public.schedule_assignments`, which puts an employee on a shift on a day of a schedule. The migrations in `supabase/migrations/` define the schema: `*_role_helpers.sql` adds the role helper functions `public.current_app_role()` and `public.is_planner()`, `*_employees.sql` creates the `employees` table, `*_shifts.sql` creates the `shifts` table (the shift dictionary: name, start and end time), `*_schedules.sql` creates the schedule tables (the schedule with its start date and label, the required headcount per shift and day, and the employees it covers) and the function `public.save_schedule`, which saves a whole schedule in one transaction when it is called through the app (the invariants of a schedule, such as at least one cell and one employee, at most 350 cells and the confirmation before assigned cells or people are removed, are kept by the app and `save_schedule`, not by the table grants: a planner's token that bypasses the app can still delete rows of the child tables through PostgREST), all with row-level security that opens them to planners only (no policy lets anyone delete a schedule; the only one the app removes is the draft of a new version, see below), `*_employee_accounts.sql` adds the columns `employees.user_id` (the Auth account of the employee) and `employees.invited_at`, a policy that lets an employee read their own row, and column grants so that no session writes those two columns, `*_employee_account_activation.sql` adds `employees.activated_at` (when the employee first set a password) and the function `public.mark_account_active()` that records it, and `*_schedule_assignments.sql` creates `schedule_assignments` (an assignment hangs on a staffing cell and a roster entry of its schedule, so the database refuses one in a cell without staffing or for a person outside the schedule; its `source` is `manual` or `generated`) and replaces `public.save_schedule` with a version that saves only the difference, keeps the assignments of what stays and needs a confirmation to drop a cell or person that has them. A fresh local stack applies them on `npx supabase start`, `npx supabase db reset` applies them to an existing one, and `npx supabase db push` applies them to a hosted project. The `*_schedule_assignments.sql` migration drops the old signature of `save_schedule`, so the matching code had to be deployed right after its `db push`. `*_schedule_summaries.sql` adds the read-only view `public.schedule_summaries` (`security_invoker`, `select` for signed-in users only, so the planner-only row-level security of its three tables decides): one row per schedule with the number of people and the total required headcount, which the list at `/schedules` reads, newest first and at most 100 rows, with a note on the page when more exist. Run `npx supabase db push` before deploying the code that reads it, because until then the list page fails.

`*_absences.sql` creates `public.absences` (an employee away on whole days: a kind of `vacation`, `sick_leave` or `other`, a first and a last day, both included, and a `status` of `requested`, `approved` or `rejected`) with row-level security that opens it to planners (what an employee may do comes with `*_employee_absences.sql`, below), constraints on the kind, the status and the days, a cascade from the employee, and column grants: a session writes the employee, the kind and the two days and changes the kind and the two days, but never the `status`, which defaults to `approved` (the planner's entries and the reports of employees are approved by themselves; a leave request of an employee is stored as `requested`, see `*_vacation_requests.sql` below, and the planner decides about it through `*_vacation_decisions.sql`, further below). Both days are limited to 2020-01-01 to 2099-12-31, like the start date of a schedule, because the date helpers of the rules reject any other date and the live check would be switched off. There is no text column on purpose: an L4 is health data. Run `npx supabase db push` before deploying the code that reads it, because until then `/absences` and the assignment page fail.

`*_my_schedule.sql` adds the function `public.my_schedule(p_since)`, the one way an employee reads their shifts: it gives the caller their own shifts in the approved schedules they are on the roster of and that start on `p_since` or later, with the time of each approval, and the schedule tables get no policy or grant for employees (security definer, executable by signed-in callers only). Run `npx supabase db push` before deploying the code that reads it, because until then `/my-schedule`, where an employee lands after signing in, fails.

`*_schedule_versions.sql` adds the versions of a schedule: the columns `schedules.series_id` (shared by the versions of one schedule) and `schedules.version`, which no session writes, with each number once and at most one draft in a series (the schedules there were become series of their own with version 1), a trigger that keeps the start date of a version 2 and up, and the functions `public.create_schedule_version` (a draft copy of the current approved version) and `public.discard_schedule_version` (removes the draft of a version 2 and up), both security definer, for the planner only. It also makes `public.my_schedule` again, so that an employee gets the current version of a series only, with the two new columns `changed` and `on_roster`, and adds `version` and `superseded` to `public.schedule_summaries`. Run `npx supabase db push` before deploying the code that reads it: until then the schedule pages fail, and `/my-schedule` shows the weeks as it did before the versions.

`*_employee_absences.sql` lets employees report absences. It adds `absences.reported_by` (`planner` or `employee`, set by the database; no session writes it), policies that let an employee read the absences of their own row, insert a sick leave or another absence that starts today or later (the day in Europe/Warsaw) and remove such a report of their own while it does not start before today (nothing is updated), a trigger that refuses a report with `PT429` when the person already has 10 reports that have not ended, and a trigger that makes a report count as the planner's entry once the planner changes its kind or one of its days. This is the first write to the database with the token of an employee that goes to a table directly (before it only `public.mark_account_active` wrote for them), so these limits are kept by the database and not only by the app. Run `npx supabase db push` before deploying the code that reads it, because until then the absence pages, `/my-absences` and the assignment page fail.

`*_vacation_requests.sql` lets employees ask for leave, with no new column or grant: a trigger stores a vacation of an employee as `requested`; the insert and delete policies of employees are replaced, so that they may add such a request from today on and remove it while it waits and does not start before today, but not a leave that was decided; the limit of 10 that have not ended is now one for the requests and another for the other reports; and a trigger refuses with `PT409` a planner's change of the kind or the days of a request that waits (replaced by `*_vacation_decisions.sql`, below). Run `npx supabase db push` before deploying the code that sends such a request: no page reads anything new, but without the migration the database refuses the request and `/api/my-absences` answers 500.

`*_vacation_decisions.sql` lets the planner decide about a leave request, with no new column, table grant or policy. The function `public.decide_leave_request` (security definer, for the planner only) approves or rejects a vacation that waits, once, and changes nothing but its `status`. In place of the trigger above, triggers refuse with `PT409` a planner's removal of a leave request, waiting or decided, and a change of its kind or days; a leave request is a vacation that waits or that the employee entered. Run `npx supabase db push` before deploying the code that calls the function: without it a decision answers 500 and a waiting request can still be removed.

### Using a cloud Supabase project instead

If you prefer to use a hosted Supabase project, add these variables to your `.env` and `.dev.vars` files:

| Variable       | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `SUPABASE_URL` | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY` | `anon` public key from Supabase dashboard → Settings → API |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

### Accounts and email confirmation

Public registration is closed. The app has no sign-up page or endpoint, and `supabase/config.toml` sets `[auth] enable_signup = false`, so Supabase also rejects a direct sign-up call made with the public anon key. Accounts are created through the Supabase Admin API with `email_confirm: true`, which needs no confirmation e-mail: the account can sign in right away. `scripts/smoke.mjs` creates its test accounts this way and `scripts/create-planner.mjs` creates the first planner (see [First planner](#first-planner)). Employee accounts are created by the invitation route (see [Employee invitations](#employee-invitations)).

On a hosted project also switch the sign-up option off in the dashboard (**Authentication → Sign In / Providers → User Signups → Allow new users to sign up**). Leave the **Email** provider itself enabled, otherwise nobody can sign in with e-mail and password.

### First planner

`scripts/create-planner.mjs` is a dependency-free Node script that creates the first planner, or promotes an existing account to planner by setting its `app_metadata.role`. It is meant to run against a hosted project too:

```bash
SUPABASE_URL=https://<project-ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service-role key> PLANNER_PASSWORD=<password> \
  node scripts/create-planner.mjs planner@example.com
```

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are always required. `PLANNER_PASSWORD` is required only for a new account (at least 8 characters, with an upper-case letter, a digit and a special character); an existing account keeps its password and is only promoted. Without `PLANNER_PASSWORD` the script only promotes and fails when no account matches the address.
- It prints the target host before the first request, never prints the password or the key, and checks the input before sending anything. Exit code `0` means done (running it again for the same address changes nothing), `1` an API error or no matching account, `2` invalid input.
- The service-role key bypasses every access policy. For this script pass it in the environment of this one command. The app itself keeps the key only for the invitation route (see [Employee invitations](#employee-invitations)). For the local stack use `http://127.0.0.1:54321` as `SUPABASE_URL` and `SERVICE_ROLE_KEY` from `npx supabase status -o env`.
- An account without a role has no access to the app. Use the script to promote accounts that were created before registration was closed.

### Employee invitations

A planner invites an employee from the employee list (`/employees`) or the edit page with **Zaproś** (**Wyślij ponownie** once the employee has an account, **Resetuj hasło** once the employee has set a password; the list shows "Zaproszony dd.mm.rrrr" until then and "Zarejestrowany dd.mm.rrrr" after). The employee needs an e-mail address: without one the button is disabled. The route `POST /api/employees/<id>/invite` then does one of three things: it creates an account with the `employee` role for an employee who has none, it sends a new link to an account that never set a password (the earlier link stops working), or it sends a password-reset link to an active account (there is no self-service reset). An address that already belongs to an account outside Shiftly is refused with 409. The mail links to `/auth/set-password`, where the employee sets a password (at least 8 characters, an upper-case letter, a digit and a special character), is signed in and lands on their schedule (`/my-schedule`). The link works once and for 24 hours (`otp_expiry = 86400` in `supabase/config.toml`). Once an account is linked, the e-mail of the employee is locked.

- **Service-role key.** The route needs `SUPABASE_SERVICE_ROLE_KEY`: a Worker secret in production (`npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`) and, locally, an entry in `.dev.vars` with the `SERVICE_ROLE_KEY` of the local stack (`npx supabase status -o env`). The key bypasses every access policy, so only `src/lib/supabase-admin.ts` reads it and only the invitation route may import that module (ESLint enforces it). Never put the key of a hosted project in `.dev.vars`. Without the key the route answers 503 and the rest of the app works.
- **Activation.** Once `POST /api/auth/set-password` has saved the password it calls the SQL function `public.mark_account_active()` with the employee's own session. The function (security definer, executable by signed-in callers only) sets `employees.activated_at` on the caller's own row, only for the `employee` role and only while the column is empty, so a later password reset keeps the first date. A failure of that call is logged and does not fail the request; no session writes the column directly.
- **Mail locally.** The local stack catches every mail in Mailpit at `http://127.0.0.1:54324`. The mail templates are `supabase/templates/invite.html` and `supabase/templates/recovery.html`.
- **Mail in production.** Set up your own SMTP sender in the hosted Supabase project before the invitations go live: the default sender mails only members of the Supabase organization, at 2 mails per hour. The checklist, in order, is in `context/deployment/deploy-plan.md`.

### Routes

| Route                             | Description                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/auth/signin`                    | Email/password sign-in form; a signed-in user is sent on to their part of the app (public)                                                                         |
| `/api/auth/signin`                | Form `POST` of `email` and `password`: 302 to the role's home, or back to `/auth/signin?error=<code>` (public)                                                     |
| `/dashboard`                      | Example protected page for any role; others see "Brak dostępu" (401 anonymous, 403 no role), no redirect                                                           |
| `/my-schedule`                    | Own shifts from approved schedules by week (`?past=1`: earlier), a note on a shift during an approved absence; for the planner only a message (any role)           |
| `/my-absences`                    | The employee's own absences with status, the form that reports one or asks for leave, removal of own entries; for the planner only a message (any role)            |
| `/planner`                        | Planner panel with tiles linking to the employee, shift, schedule and absence lists, and the number of waiting leave requests (planner only)                       |
| `/employees`                      | Employee list with each person's FTE, account state and invite button (planner only)                                                                               |
| `/employees/new`                  | Form for adding an employee (planner only)                                                                                                                         |
| `/employees/[id]`                 | Form for editing an employee; an unknown id or one that is not a UUID gets 404 (planner only)                                                                      |
| `/api/employees`                  | `POST` creates an employee from JSON: 201, 409 for a taken e-mail, 422 for invalid fields (planner only)                                                           |
| `/api/employees/[id]`             | `PUT` replaces an employee from JSON: 200, 404, 409, 422 (planner only)                                                                                            |
| `/api/employees/[id]/invite`      | `POST` without a body invites, re-invites or resets the password: 200, 404, 409, 422, 502 (planner only)                                                           |
| `/auth/set-password`              | Password form opened by the link in an invitation or reset mail; opening it spends nothing (public)                                                                |
| `/api/auth/set-password`          | `POST` JSON `{ tokenHash, type, password }` sets the password and signs in: 200 with `home`, 400, 422, 500 (public)                                                |
| `/shifts`                         | Shift list with each shift's hours and duration (planner only)                                                                                                     |
| `/shifts/new`                     | Form for adding a shift (planner only)                                                                                                                             |
| `/shifts/[id]`                    | Form for editing a shift; an unknown id or one that is not a UUID gets 404 (planner only)                                                                          |
| `/api/shifts`                     | `POST` creates a shift from JSON: 201, 422 for invalid fields (planner only)                                                                                       |
| `/api/shifts/[id]`                | `PUT` replaces a shift from JSON: 200, 404, 422 (planner only)                                                                                                     |
| `/schedules`                      | List of weekly schedules, latest period first, with the D6 notice, the version, the status and links to edit and assign, or to view an approved one (planner only) |
| `/schedules/new`                  | Form for a new schedule: start date, label, staffing grid and employees (planner only)                                                                             |
| `/schedules/[id]`                 | Form for editing a schedule (a version keeps its start date), a message for an approved one; an unknown or non-UUID id gets 404 (planner only)                     |
| `/schedules/[id]/assign`          | Assignment view: shift buttons per person and day with the coverage and the versions, read only once approved; an unknown or non-UUID id gets 404 (planner only)   |
| `/api/schedules`                  | `POST` creates a schedule from JSON: 201, 422 for invalid fields or unknown references (planner only)                                                              |
| `/api/schedules/[id]`             | `PUT` saves a whole schedule from JSON: 200, 404, 409, 422; `DELETE` discards the draft of a new version: 200, 404, 409 (planner only)                             |
| `/api/schedules/[id]/versions`    | `POST` without a body makes a new version of the current approved schedule: 201, 404, 409, 503 (planner only)                                                      |
| `/api/schedules/[id]/assignments` | `POST` adds and `DELETE` takes off one assignment from JSON, both idempotent: 200, 404, 409 when approved, 422 (planner only)                                      |
| `/absences`                       | Absence list (person, kind, days, status): the last 12 months, `?all=1` every one, `?requests=1` waiting leave requests; a request opens read only (planner only)  |
| `/absences/new`                   | Form for adding an absence: person, kind (with a hint on "Inna nieobecność"), first and last day (planner only)                                                    |
| `/absences/[id]`                  | Edit or remove an absence; a leave request is read only (impact: waiting or approved; decision: waiting); 404 for an unknown or non-UUID id (planner only)         |
| `/api/schedules/[id]/approve`     | `POST` JSON `{ confirmedKeys, basis, assignments }` approves a draft: 200, 404, 409, 422, 503 (planner only)                                                       |
| `/api/schedules/[id]/generated`   | `POST` JSON `{ basis, assignments, additions }` stores a generated proposal, `DELETE` removes the generated entries: 200, 404, 409, 422, 503 (planner only)        |
| `/api/absences`                   | `POST` creates an absence from JSON: 201, 422 for invalid fields or an unknown employee (planner only)                                                             |
| `/api/absences/[id]`              | `PUT` changes kind and days from JSON: 200, 404, 409, 422; `DELETE` removes one, idempotent: 200; 409 to change or remove a leave request (planner only)           |
| `/api/absences/[id]/decision`     | `POST` JSON `{ decision }` approves or rejects a waiting leave request, once: 200, 400, 404, 409, 415, 422, 500, 503 (planner only)                                |
| `/api/my-absences`                | `POST` JSON reports an absence or asks for leave: 201, 409, 422, 429; `DELETE ?id=` removes an own report or request: 200, 404, 409 (employee only)                |

The invite route answers 200 with `invited`, `reinvited` or `password_reset`, 404 for an unknown employee, 409 `account_exists` for a foreign account, 422 `no_email`, 409 `account_mismatch` when the linked account has another address, 429 `rate_limited`, 500 `sent_not_recorded` (the mail went out), 502 `mail_failed` and 503 `not_configured`. `/api/auth/set-password` answers 400 `invalid_link` for a spent, expired or malformed link, 422 with `errors.password` for a password that breaks the rule (the token is not spent) and 500 `password_not_saved` when the password could not be saved after the link was spent.

Planner-only routes answer anyone else with "Brak dostępu" (401 anonymous, 403 other roles) or, under `/api/`, with JSON of the same status. Employees, shifts, schedules and assignments are stored in the `employees`, `shifts`, `schedules`, `schedule_staffing`, `schedule_employees` and `schedule_assignments` tables, which row-level security opens to planners only. The schedule pages, the assignment view included, show a notice (decision D6) that a weekly draft does not replace the formal work-time schedule of art. 129 § 3 of the Labour Code.

The assignment routes take the JSON `{ shiftId, dayOffset, employeeId }` and answer 200 `{ ok: true }` for an add and for a removal alike (repeating either changes nothing), 404 for a schedule id that is not a UUID, 422 with `errors` for a body that breaks the rules and 422 `unknown_reference` for a cell without staffing or a person outside the schedule. `PUT /api/schedules/<id>` answers 409 `assignments_would_be_removed` with `removed`, the number of assignments, and `removalToken`, the token of that set, when the save would drop an assigned cell or person, until the body sends that `removalToken` back; a set that has changed since the question (an assignment added, taken off or swapped) is refused again with its own number and token.

The assignment view also checks the work-time rules while the planner assigns. Under the people's table it shows a counter ("Wskazania: 1 krytyczne, 2 ostrzeżenia" or "Brak wskazań") and a list of violations, critical first, each with its weight in words and a reason that names the person, the day and the numbers; a mark in the day cell ("Krytyczne: 2") and a column "Wskazania" per person show where they sit. The list is counted again in the browser after every click (nothing is requested or stored). The critical ones are less than 11 h of rest between two shifts, more than 8 h in the 24 hours counted from the start of a shift (a shift longer than 8 h is critical, with the note that the equivalent working-time system, art. 135, is not supported), more than 48 h in the seven days of the schedule and no weekly rest of 35 h (24 h when the shifts before and after the break start at different times of the day). The warnings are a week above the norm of the employee's FTE (40 h times the FTE, less 8 h times the FTE for each holiday on a day other than Sunday and, since absences were added, less the approved absences of the person, see the paragraph on absences below; a warning because the norm of the law is monthly) and a staffing cell with fewer people than it needs; an excess is no violation. Only this schedule is judged: the rest at its edges (the previous and the next week) is not checked, the free time at the end and at the start of the schedule counts as one break, and the page says that Shiftly warns and does not guarantee compliance with the law. The rules are pure functions in `src/lib/services/rules.ts` (with `work-hours.ts`, `calendar.ts` and `fte.ts`); the assignment page and the schedule form pages (`/schedules/new` and `/schedules/<id>`) share one mapping, so their islands all receive each employee's FTE (never the e-mail address) and the start and end of each shift in minutes (these pages are planner-only and sent with `Cache-Control: no-store`).

The assignment view also shows the hours of each person against the weekly norm. The last column of the people's table, "Godziny" (after "Wskazania"), has two lines in each person's row: the hours of the schedule with the norm of the person's FTE ("32 h z 40 h") and the difference in words ("mniej o 8 h", "więcej o 2 h 30 min" or "równo z normą"; a person with no shift reads "0 min z 40 h"). It is counted in the browser after every click, from the same list as the violations (nothing is requested or stored), and a paragraph under the table says what it is made of. The hours are the full durations of the shifts that start in this schedule (a night shift on the last day counts in full). The weekly norm is 40 h times the FTE, less 8 h times the FTE for each holiday on a day other than Sunday among the seven days of the schedule (and, since absences were added, less the approved absences of the person, see the paragraph on absences below), so a full-time employee has 32 h in a week with one holiday and no absence. The norm is rounded to the minute to be shown and the difference is taken from the rounded value, while the warning about the norm in the list compares exactly: with 3/7 of an FTE in a week without a holiday the norm is 1028.57 minutes, shown as 17 h 9 min, so 17 h 9 min of work reads "równo z normą" although the warning is raised for it. The column has no threshold, no status and no colour that carries a meaning: exceeding the norm is the warning in the list. Approved absences lower the norm, as the paragraph on absences below says. The logic is in `src/lib/services/workload.ts` and the hook `src/components/hooks/useWorkload.ts`.

Absences change three things in the assignment view. The planner enters them at `/absences` (leave, sick leave (L4) or another absence, for whole days), and an employee reports a sick leave or another absence, or asks for leave, at `/my-absences` (see below). A shift on a day of an approved absence of its person is a critical item of the list, with a reason that names the person, the shift, the day and the absence; a shift that falls only on a requested absence is a warning, and a rejected absence is ignored. One item is listed for each assignment, with the weight of the strongest absence it falls on. The absence takes whole days on the timeline of the rules, so a night shift that starts the evening before it and runs into its first day is a collision, and a shift that ends exactly at midnight when the absence starts is not. Next, an approved absence lowers the weekly norm by 8 h times the FTE for each day from Monday to Friday that it covers and that is not a holiday (never below 0, and a day that a holiday has already lowered is not lowered twice), in the warning about the norm and in the column "Godziny" alike, from the same data (decision D7 in `context/foundation/work-time-rules.md`, an interpretation of art. 130 of the Labour Code; Shiftly warns and does not guarantee compliance), and the paragraph under the table says so. Last, the day cell of the person shows "Nieobecność: urlop" as text, with "(niezatwierdzona)" after the kind for a requested absence and no note for a rejected one. The page reads the absences of the people of the schedule for its seven days and the day after them (a night shift on the last day runs into the next one), and the check is counted in the browser as before: nothing is requested or stored for it. The coverage is unchanged: a person on leave still counts as assigned. The logic is in `src/lib/services/absence.ts` and `src/lib/services/rules.ts`, the data module is `src/lib/absences.ts`, and the routes are in the table above (`PUT` writes only the kind and the days, `DELETE` is idempotent, and neither changes or removes a leave request, see below). The list at `/absences` is read newest first and cut by the database at 500 rows (with a note that gives the number of rows shown when more exist); by default it shows the absences that ended in the last twelve months or still go on, a link leads to the full list (`?all=1`) and back, and each row writes the number of its days after the range ("3 dni"), so that an absurd length is visible. What the rules need to be complete (the absences of a schedule) is read with an exact count, and an answer shorter than the count is refused rather than judged. For a shift within one day the cell of the grid and the reason of a violation name the same absence; for a night shift that runs into the next day they can differ (the cell names the strongest absence of its own day, the reason the strongest one the shift overlaps).

An employee with an account reports their own sick leave or other absence at `/my-absences` ("Moje nieobecności", linked from `/my-schedule`), laid out for a phone. A report needs no decision of the planner: it is approved at once and counts like an entry of the planner, in the critical collision and in the lower norm alike. It starts today at the earliest; an earlier one is entered by the planner. Leave is not reported but asked for in the same form (see the leave requests below). When the days overlap an absence the employee already has, the page lists those and asks before it stores the report or the request. The page lists their absences that ended in the last 365 days, go on or lie ahead, whoever entered them, each with its status, with a **Usuń** button only on a report or a still waiting request of their own that does not start before today; neither is edited. `POST /api/my-absences` takes `{ type, startDate, endDate, confirmOverlap? }`, always for the person the session belongs to, and answers 201 `{ absence }`, 409 `absence_overlaps` (with the `absences`) until `confirmOverlap` is `true`, 422 with `errors`, 429 `report_limit` (10 reports, or for leave 10 requests, that have not ended), 415 or 400 for a bad body and 500 `failed`; `DELETE /api/my-absences?id=<uuid>` answers 200 (also when the entry is gone already), 404 for an id that is not a UUID, 409 `not_removable` and 500. Both answer 403 to any role but the employee, 409 `not_linked` to an account no employee is linked to and 503 `not_configured`.

The planner's list and edit page mark such an entry "Zgłoszona przez pracownika"; once the planner changes the kind or days of an entry that is not a leave request (which cannot be changed), it counts as the planner's own and the employee cannot remove it. The record of an approval holds nothing entered after it, so the list at `/absences` also links every listed approved absence that falls on a shift of its person in an approved schedule that is still going on or ahead ("Koliduje z zatwierdzonym grafikiem", to the assignment page of that schedule), from which a new version can be made. A superseded schedule and a draft get no link. When more than 15 schedules would have to be read, the schedule list is too long to be sure none is missing while an approved absence is listed, or a read fails, the page says that the collisions could not be checked. The logic is in `src/lib/services/own-absence.ts` and `src/lib/services/approved-collisions.ts`.

An employee asks for leave with the third kind of that form, "Urlop (wniosek)". A request that waits is a `vacation` with the status `requested`, which the database sets. It waits for the decision of the planner: until then a shift on one of its days is a warning in a draft schedule and no norm is lowered, as for any requested absence. The employee sees it as "Wnioskowana" and may withdraw it while it does not start before today. The planner is told in the app only, with no e-mail: the card "Nieobecności" of `/planner` and the list at `/absences` say "Nierozpatrzone wnioski urlopowe: N" (or that the requests could not be checked), and `/absences?requests=1` lists them (at most 500, with a note when cut), past days included, each with "Podgląd" instead of "Edytuj" (as every decided leave request has in the other views). The definition and the number are in `src/lib/services/absence.ts` and `src/lib/absences.ts`.

The planner decides about a request on its page, `/absences/<id>`, with **Zaakceptuj** or **Odrzuć**, each after a confirmation. The decision is final (the app does not take it back) and also works for days that are over, which the page says. A leave request is a vacation that waits or that the employee entered: the planner can neither change nor remove one, waiting or decided, which the database refuses (`PUT` that changes the kind or the days, and `DELETE`, answer 409 `request_locked`). A leave the planner entered is no request and is edited and removed as before. The page of a request that waits or was approved shows "Wpływ na grafik": the shifts of the person on those days, in drafts and in approved schedules (not in superseded versions), each with the staffing left without them and without anybody whose approved absence falls on the shift ("po zdjęciu tej osoby: 1 z 2, brakuje 1 (nieobecne także: 1)"). At most 30 schedules with shifts of the person are read, and the page says when some were left out; when the impact cannot be checked, the page disables **Zaakceptuj** and the request can still be rejected (the route does not check the impact). Accepting removes no assignment: a draft then has a critical item, and an approved schedule is corrected with a new version. `POST /api/absences/<id>/decision` takes `{ "decision": "approved" | "rejected" }` and answers 200, 404 (the employee may have withdrawn the request), 409 `already_decided`, 422 `invalid_body`, 415 or 400 for a bad body, 503 `not_configured` and 500 `failed`. The employee sees "Zatwierdzona" or "Odrzucona" on `/my-absences` and cannot remove such an entry; nothing is sent by e-mail. A shift of an approved schedule that falls on an approved absence of any kind is also marked in two places while the record of the approval stays as it was: on `/my-schedule` with a note under the shift ("W tym czasie masz zatwierdzoną nieobecność: urlop."; when the absences cannot be read, one sentence above the weeks says so instead), and on the assignment page of the current approved version in a section "Kolizje z nieobecnościami". The logic is in `src/lib/services/vacation-impact.ts`, `src/lib/vacation-impact.ts`, `src/lib/services/my-schedule.ts` and `src/lib/services/approved-collisions.ts`.

The planner approves a schedule at the bottom of its assignment view. A critical violation blocks the approval, and the warnings are listed in a confirmation that is always shown. Approval is final: the schedule is locked in the database against every write, and it is shown read only, with the findings and hours stored at that moment and a copy of the shifts and people, so a later edit of the dictionary or the roster does not change it. The server counts the rules again from the database before it approves; `POST /api/schedules/<id>/approve` answers 409 with `critical_violations`, `confirmation_required`, `schedule_changed` or `schedule_approved`, and the save and assignment routes answer 409 `schedule_approved` for an approved schedule. The confirmation compares the keys of the warnings, so a warning that changed its numbers under the same key in the meantime counts as confirmed; the stored record holds the findings as counted by the server. An approved schedule is changed by making a new version of it.

A new version is made on the assignment page of the current approved version with **Utwórz nową wersję**: a draft with the same days, label, staffing, people and assignments, which the planner corrects and approves like any other, or drops with **Odrzuć szkic wersji** (after a confirmation). A series has at most one draft, and the start date of a version stays (another week is a new schedule). The copy keeps the source of each assignment, so **Usuń wygenerowane** in it also removes generated entries that were approved once; its findings are counted on the shifts, people and absences of today, so it can have critical ones the approved version did not have, and the page lists the shifts of the dictionary that have another name or other hours since that approval. The list at `/schedules` keeps every version with its number, marks the older ones "Zastąpiony" and opens them read only. `POST /api/schedules/<id>/versions` answers 201 `{ id }`, 404, 409 `version_draft_exists` (with the `id` of the draft) or `schedule_changed`, 503 and 500; `DELETE /api/schedules/<id>` answers 200, 404, 409 `schedule_approved` or `not_a_version` (an original schedule stays), 503 and 500; `PUT` with another start date for a version answers 422. The rest and the limits between one week and the next are still not checked, and a correction that was once made as a separate schedule is not linked to the one it corrects.

The assignment view of a draft can also fill the staffing by itself. In the section "Generowanie", above the people's table, **Wygeneruj** counts a proposal and saves it at once, and **Usuń wygenerowane** removes the proposed entries after a confirmation. The proposal only adds: it fills cells that have fewer people than they need with people of the schedule, never goes above the required number, and never moves or removes an entry that is there. Nobody gets an addition that would create a critical violation, and a person who already has more than 8 h in a day, more than 48 h in the week or no weekly rest gets nothing. The candidates come in four tiers, tried one after the other: no objection, above the weekly norm, on a requested absence, and both. Within a pass the cell with the fewest spare candidates is filled first (then the earlier day, the earlier start and the shift id), with the person of the lowest tier, then the lowest use of the weekly norm of their FTE, then the fewest minutes, then the lowest id. There is no randomness, so the same data gives the same proposal whatever its order; the generator is greedy and does not go back on a choice, so the proposal is not guaranteed to be the best one or to fill every cell that could be filled, and an entry that was removed can be proposed again. After a generation a message says how many assignments were added, how many people are still missing, how many people got an addition that leaves them above the norm and how many additions fall on a requested absence. A generated entry has an icon in its shift button and the description "wpis wygenerowany" (the name of the button does not change); entries made by hand and approved schedules have none.

The generator is a pure function (`src/lib/services/generator.ts`) that runs in the browser, because the Workers Free plan allows only 10 ms of CPU for a request; it takes about a second for 30 people and 100 cells. The server does not count the rules for it (the approval does). `POST /api/schedules/<id>/generated` stores the proposal only when the page that sends it is up to date (`basis` and `assignments` are compared with the database, as in the approval), in one statement, so either all of it is stored or none: 200 `{ added }`, 404, 409 `schedule_changed` or `schedule_approved`, 422 `invalid_body` (also for more additions than the staffing asks for) or `unknown_reference`, 415 or 400 for a bad body, 503 `not_configured` and 500 `failed`. `DELETE` on the same address has no body, removes every entry with the source `generated` and nothing else, and answers 200 `{ removed }` (0 when there is nothing), 404, 409 `schedule_approved`, 503 or 500.

An employee with an account sees their own schedule at `/my-schedule` ("Mój grafik"), laid out for a phone and rendered on the server. It lists the weeks of the approved schedules the employee is on the roster of, each with the time of the approval, the seven days with their own shifts and the sum of the hours: the weeks still going on or ahead by default (today being the day in Europe/Warsaw), the earlier ones that start at most 365 days back with `?past=1`. Drafts, the label of a schedule, other people and the findings of the rules are not shown, and the schedule tables stay closed to the employee: the data comes from the function `my_schedule`. Of a schedule with versions only the newest approved one is shown, with the note that the week has changed from version 2 on; a person who was on an earlier version and is not on the newest one sees the period, the time of the approval and a sentence saying that the new version does not include them. Two approved schedules for the same days that are not versions of each other are both shown with a note. Of the absences the page shows only the note under a shift that falls on an approved one (see above); it links to `/my-absences` ("Moje nieobecności"), where the employee sees them all, leave requests included. An employee is sent there after signing in, after setting a password and when opening `/` with a session. A planner who opens `/` with a session is sent to `/planner`, and an account without a role stays on `/`, which says that it has no role; their targets after signing in and after setting a password did not change.

Route protection is handled in `src/middleware.ts` through `decideAccess` in `src/lib/services/access.ts`. Access is denied by default: a path missing from the table in `access.ts` is planner-only, so a new route stays closed until you add it on purpose. Roles (`planner`, `employee`) are read from the user's `app_metadata.role`.

## Deployment

This project deploys to [Cloudflare Workers](https://workers.cloudflare.com/). The full order of a release, the read-only checks after it and the settings of the hosted project to compare are in the [release checklist](context/deployment/release-checklist.md); the short version:

1. Apply the migrations of the release to the hosted Supabase project first, because code that reads a new column or function fails until its migration is applied. `npx supabase migration list --linked` only reads: it shows the local migrations next to the ones the project has, and an empty `Remote` column is a migration the project lacks. It uses the login of `npx supabase login`:

```bash
npx supabase migration list --linked
```

Then `npx supabase db push` applies every missing migration at once. It WRITES to the hosted database, so it is the author's step: run it only when the `Remote` column above is empty for a migration, and read those migrations first.

```bash
npx supabase db push
```

2. Release with one command:

```bash
npm run deploy
```

`npm run deploy` runs `npm run deploy:check`, then `npm run build`, then `wrangler deploy`. `deploy:check` only reads the migration history of the linked project and compares its versions with `supabase/migrations/`: it exits 1 and lists the missing ones when a migration is not applied (run `npx supabase db push`, then it again), and exits 2 ("not checked", for example after the login expired: `npx supabase login`) when it could not read the history, which is never a pass. It prints the ref of the linked project first and last: compare it with the project of the Worker, because the check asks about whatever `supabase link` last pointed at. It compares versions, not contents, and a plain `npx wrangler deploy` skips it, so a release is `npm run deploy`.

Set `SUPABASE_URL` and `SUPABASE_KEY` as secrets in your Cloudflare dashboard or via `npx wrangler secret put`. The employee invitations also need the secret `SUPABASE_SERVICE_ROLE_KEY` and, in production, your own SMTP sender in Supabase; follow the checklist in `context/deployment/deploy-plan.md` before you deploy that code.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script that creates real accounts (planner, employee and an account without a role) through the admin API of a local Supabase and walks the auth flow and the access matrix over HTTP (401 for anonymous, 403 for the wrong role, sign-in, sign-out). It checks the start page `/` too: the anonymous page in Polish with its title and "Zaloguj się", the message for an account without a role, and the redirects of the planner and the employee. The sign-in page is checked as well: its Polish text and the link to the start page, a wrong password with its error code, the e-mail given back once, no text from the address shown, and where a signed-in account is sent. It also checks that registration stays closed: an anonymous `POST` to the removed sign-up endpoint gets 401, and a direct sign-up call to Supabase with the anon key is rejected. It also calls the database role helpers (`rpc/is_planner`, `rpc/current_app_role`) with each account's own token and checks that a role forged through `user_metadata` grants nothing. The employee data is covered end to end: the `employees` table through PostgREST, the `/api/employees` routes and the `/employees` pages, each as planner, employee and anonymous (the planner's steps create a test employee whose e-mail starts with `smoke-`). The shift data is covered the same way: the `shifts` table through PostgREST, the `/api/shifts` routes and the `/shifts` pages (the planner's steps create test shifts whose name starts with `Smoke-`). The schedule data is covered the same way, with more depth: the `schedules`, `schedule_staffing` and `schedule_employees` tables and the `save_schedule` function through PostgREST (constraints, foreign keys, atomic save, no delete), the `/api/schedules` routes, and the `/schedules` pages, whose HTML is checked against the data they must show (the list row of a schedule, the cells and ticked employees of its form); the planner's steps create test schedules whose label starts with `Smoke-`. The assignments are covered the same way: the `schedule_assignments` table through PostgREST (the composite foreign keys, the `source` constraint, no update, planner only), the differential `save_schedule` (it keeps the assignments of what stays and refuses with `PT409` to drop an assigned cell or person until the caller confirms, and its old five-argument signature is gone), the `/api/schedules/<id>/assignments` routes (idempotent add and removal) with the 409 of the schedule `PUT`, and the assignment view, whose HTML is checked down to which shift button of which person is on and the coverage counters. The invitation flow is covered too: the `user_id`, `invited_at` and `activated_at` columns and the own-row policy through PostgREST, the `mark_account_active` function (own row only, the first activation stays), the mail templates, the invite route (invite, invite again, password reset, a foreign account, a missing e-mail), the set-password page and route with tokens from the admin API (the smoke test never reads mails), the new employee's session, the activation time that the first password set records, the locked e-mail, and what the planner's pages render (account column, invite button, locked e-mail field, password form). The accounts and rows of all these steps start with `smoke-` / `Smoke-` and are removed by the last steps: the schedules first (a schedule keeps its shifts and employees from being deleted, and its assignments go with it), then the test accounts, then the test employees and shifts. So the local stack needs the migrations applied (`npx supabase db reset` after pulling a new one). Run it against the dev server or the production preview after dependency upgrades:

```bash
npm run dev            # or: npm run build && npm run preview
# values from `npx supabase status -o env`: API_URL, ANON_KEY, SERVICE_ROLE_KEY
BASE_URL=http://localhost:4321 SUPABASE_URL=<API_URL> SUPABASE_KEY=<ANON_KEY> SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY> npm run smoke
```

It needs a local Supabase stack (`npx supabase start`) that the app under test also uses (`.env` / `.dev.vars` with the same `SUPABASE_URL` and `SUPABASE_KEY`, and `.dev.vars` also with the same `SUPABASE_SERVICE_ROLE_KEY`, which the invitation route reads). The script exits before the first request unless the `SUPABASE_URL` host is `127.0.0.1` or `localhost`: never run it against a hosted project or the production Worker, and never put the key of a hosted project in `.dev.vars`.

The assignment page is also checked against the live rules on real data. The steps create a schedule of its own (`Smoke-<runId>-rules`, the week 02.11 to 08.11.2026), four employees with a full FTE, one for each scenario, and a 01:00-09:00 shift, put the people on the cells through the assignment route and read the HTML of `/schedules/<id>/assign`: the counter, the exact ordered list of violations (the weight and the whole reason, built from the data of the step, so a wrong person, day or number fails), the column "Wskazania" of each person and the marks of the day cells. The scenarios are a shift of 9 h alone (more than 8 h in the day, with the sentence about the equivalent working-time system), a break of 8 h between two shifts of a day, a break of exactly 11 h (allowed, so no daily-rest item), seven days in a row (56 h in the week, no weekly rest of 35 h, over the norm) and the shortages (a warning for each cell with fewer people than it needs). The neighbour steps then take one assignment off through `DELETE` at a time and read the page again: only what that assignment caused goes, and the other person on the same shift and day and the same person on another day keep their items.

The column "Godziny" of the assignment page is checked on real data as well. The steps create a schedule of its own (`Smoke-<runId>-hours`) that starts on Tuesday 10.11.2026, so that Wednesday 11.11 is a holiday and the norm of a full-time employee is 32 h and that of a half-time one 16 h, with seven employees (one on 1/2 FTE), put them on the cells through the assignment route and read the HTML of `/schedules/<id>/assign`. They assert the exact text of the column of each person: one shift of 8 h ("8 h z 32 h mniej o 24 h"), two shifts on different days (17 h), a night shift on the last day counted in full (9 h), nobody ("0 min z 32 h mniej o 32 h"), a half-time employee ("8 h z 16 h mniej o 8 h"), exactly the norm ("32 h z 32 h równo z normą") and above it ("40 h z 32 h więcej o 8 h"). They also assert the header, the paragraph under the table and that the column has no `role`, no `aria-live`, no icon and no colour class of a status. The neighbour steps take one assignment off through `DELETE` at a time and read the page again: only the text of the person it belongs to changes. The column of the other schedules of the smoke test (the API, route and rules schedules) is asserted in the page steps that already read their rows.

The absences are checked on real data too. The steps cover the `absences` table through PostgREST (the constraints by name, the column grants that keep `status`, `reported_by` and the person out of a session's reach, every row for the planner only, tried as an employee, who reads the absences of their own row alone, as a role-less account and as an anonymous caller, and the cascade from the employee), the `/api/absences` routes (the exact 422 fields, the idempotent `DELETE`), the `/absences` pages (the list rows with the number of days, the default and the full view of the list with their notes and links, tried with an absence of 2021, the forms with the hint on the kind, the status on the edit page, a missing id, the card in `/planner`, no e-mail address) and the assignment page on two schedules of their own (`Smoke-<runId>-absences`, the week 02.11 to 08.11.2026, and `Smoke-<runId>-absences-holiday`, the week from Tuesday 10.11.2026 with the holiday on Wednesday 11.11) with people of their own. Approved absences are written through `POST /api/absences`, requested and rejected ones with the service-role key, because no session may write a status. The page steps assert the counter, the exact ordered list of reasons, the column "Wskazania", the notes in the day cells and the column "Godziny" for a collision with an approved absence (critical), with a requested one (a warning) and with a rejected one (nothing), a night that runs into the first day of an absence, a shift that ends exactly at the midnight an absence starts at, two overlapping absences (one item, the strongest) and the corrected norm (16 h after three weekdays of absence, and nothing more for a weekend or a holiday that the week already deducts). The neighbour steps then remove one absence at a time through `DELETE /api/absences/<id>` and read the page again: only what that absence caused goes.

The approval is checked too: the lock of an approved schedule and the function `approve_schedule` through PostgREST (as planner, employee, account without a role and anonymous caller, every refusal by its code), the approve route with its 409 answers, and the pages of a draft and of the approved schedule, also after its shift and person have been edited.

The routes of a generated proposal are checked on a schedule of their own (`Smoke-<runId>-generate`): the role gate, a proposal stored with the source `generated` while an entry made by hand stays manual, the refusals for a page that is not up to date and for a cell without staffing (nothing stored), the removal of the generated entries only and the 409 of an approved schedule. The assignment page of that schedule is read for the section "Generowanie" with its two buttons and the mark of the generated entries, and once approved for the absence of both. The smoke test sends the proposals itself: the generator runs in the browser and is covered by unit tests.

The employee's own schedule is checked on schedules of its own (`Smoke-<runId>-my-*`), with dates counted from the day of the run: the function `my_schedule` through PostgREST (the employee gets their own rows only, the planner, an account without a role and an anonymous caller get nothing, and the schedule tables stay closed to an employee who is on rosters), the HTML of `/my-schedule` in both views, and where an employee is sent: the sign-in target, `home` in the answer of the set-password route, `/` with a session and the link "Mój grafik" on the page of a denial.

The versions are checked on schedules of their own (`Smoke-<runId>-ver-*`): the copy, the two functions with every refusal, the columns no session writes, the locked start date and what `my_schedule` gives through PostgREST, the two version routes, the list, the panel of the assignment page and the locked date of the edit page, and last the cards of `/my-schedule` for a week the employee was taken off and for a changed one.

The reports of employees are checked too. The callers that `/my-absences` and `/api/my-absences` turn away (anonymous, a role-less account, the planner, and the employee account before a row is linked to it) are tried among the earlier steps. The rest runs after the versions, in the same planner and employee sessions, because earlier steps read exact sets of absences and approve schedules with none for the employee: what an employee may and may not write and remove through PostgREST (the two kinds of a report, from today on, their own row only, no status, source or update), the limit of 10 and the takeover by a correction of the planner; the answers of the route (503 and 500 excepted) and the HTML of `/my-absences`; the mark on the planner's list and edit page; and then the collision links of `/absences`, on a person and schedules of their own (`Smoke-<runId>-coll-*`): present for a shift of an approved schedule, absent for a day without a shift, for a draft and once a new version without the shift has taken the schedule's place. These steps use far dates (2090 and 2091) or remove what is near today at once; the collision rows are dated from the day of the run.

The leave requests are checked among the same steps: through PostgREST the `requested` status the database gives to a vacation of an employee, the refusals (yesterday, another person, naming or updating the status), what may be removed (not a request that has started, not a leave that was decided), the two separate limits of 10, and the planner's refused change and removal of a request (409 `PT409`) beside a vacation of the planner's own that is still changed and removed; then the route and `/my-absences` with a request, and the planner's side: the number on `/planner` and `/absences` (compared with what the table holds right before), the view `?requests=1`, the page of a request with no form, 409 `request_locked` from `PUT` and `DELETE` and the number after a decision.

The decision about a leave request is checked too: the function `decide_leave_request` through PostgREST (every refusal by its code, the status alone written, once, and a decided request closed to the planner and the employee), the decision route with its answers, the page of a request with its impact on an approved and a draft schedule of their own (`Smoke-<runId>-impact-*`), and, with absences written after the approval, the note on `/my-schedule` and the section of collisions on the assignment page (`Smoke-<runId>-note-*`). The cut-off and failed states of the impact, the note and the section are not covered.

> **Note:** this script exists primarily to guard the development of the starter itself — it is a fast sanity check that dependency upgrades did not break the build, the Cloudflare adapter or the Supabase auth flow. It is **not** a substitute for a real test suite. Once you build your own product on top of this starter, add proper tests (unit, integration, end-to-end) suited to your application.

## CI

GitHub Actions runs four jobs on every push and PR to `master`:

- **ci** — lint, `astro check`, `npm test` and build. Configure `SUPABASE_URL` and `SUPABASE_KEY` as repository secrets for the build step.
- **smoke** — starts a local Supabase via the Supabase CLI (its Mailpit container stays up, because Auth needs a mail server to hand an invitation to), builds, serves the production preview on the Cloudflare runtime and runs `npm run smoke` against it. No secrets required: the service-role key it uses is the one of the throwaway local stack.
- **access** — a local Supabase of its own, then `npm run test:access` (every route and method for every role, and the catalog of the database against its declaration). No secrets required.
- **e2e** — a local Supabase of its own, Chromium installed with Playwright, then `npm run test:e2e` (the browser tests of the assignment page). No secrets required; a failed run uploads `test-results/` as the artifact `e2e-test-results` for 7 days.

A green CI proves that the migrations apply on a fresh database and that the code passes its tests there. The hosted project is checked by `npm run deploy:check` and the [release checklist](context/deployment/release-checklist.md).

## License

MIT
