# school_system

Attendance & school management PWA and official website for **Pravinkumar G. Vora School**, Mira Road (E), Thane.

- **Project brief:** [`CLAUDE.md`](CLAUDE.md)
- **Feature checklist (approval tracking):** [`docs/FEATURES.md`](docs/FEATURES.md)
- **Decisions log:** [`docs/DECISIONS.md`](docs/DECISIONS.md)
- **Operations (backups, restore, Razorpay webhook):** [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- **Milestone screenshots:** [`docs/screenshots/`](docs/screenshots/)

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL 16 (Drizzle ORM, Row Level Security) · Redis 7 (BullMQ) · Web Push · next-intl (EN / HI / GU).

## Run locally

Requirements: Node 22, Docker (or a local PostgreSQL 16 + Redis 7).

```bash
cp .env.example .env          # then: npm run vapid  -> paste the keys into .env
docker compose up -d          # postgres, redis, minio, mailpit (dev inbox: http://localhost:8025)
npm install
npm run db:migrate
npm run db:seed               # demo data from the mockups
npm run dev                   # http://localhost:3000
npm run worker                # in a second terminal: sends parent notifications
```

Check that everything is up: http://localhost:3000/api/health (database, Redis, worker heartbeat, queue).

### Email in development

Every email the app sends (setup codes to staff with an email address, "forgot password" alerts to the office) is caught by **Mailpit**, which is free and runs in docker compose. Open http://localhost:8025 to read them. Nothing reaches a real inbox. In production, set `SMTP_URL` to the school's mail provider; leave it empty to switch email off.

### Demo logins (password `School@123`)

Accounts start without a password: the office gives a one-time **setup code** (login slip or WhatsApp) and the person chooses their own password at `/setup`. Forgot password → "Forgot password?" on the login screen → the request appears under *Accounts* for the office, which gives a new code (D-015).

| Role | Login |
| --- | --- |
| Office admin | `admin@pgvora.test` |
| Principal | `principal@pgvora.test` |
| Teacher: Mrs. Kavita Shah (class teacher 7-B) | `9800000001` |
| Teacher: Mr. Nilesh Patel | `9800000002` |
| Parent: Rajesh Patel (Aarav 7-B, Riya 3-A) | `9800000011` |
| Parent: Meena Patel (same children, Gujarati), **not set up yet**: open `/setup`, setup code `246 810` | `9800000012` |
| Other parents (`981…`) | not set up: print login slips under *Accounts* to give them codes |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js app |
| `npm run worker` | Background worker (BullMQ): parent alerts, notices, fee and event reminders, nightly backup |
| `npm test` | Vitest: RLS, attendance, alerts, office services, import, exams & results, promotion, notices, events, materials, fees & Razorpay webhooks, privacy, enquiries, backups, result PDF uploads, staff attendance, live events, health (uses database `school_test` and Redis database 15, both emptied before each run) |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm run db:generate` | Create a migration from `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` | Apply migrations / load demo data (wipes data!) |
| `npx tsx --env-file=.env scripts/restore-backup.ts <backup>` | Restore a backup into `RESTORE_DATABASE_URL` (see `docs/OPERATIONS.md`) |

## Layout

```
src/app/(auth)        login, change password
src/app/(app)/teacher teacher PWA screens
src/app/(app)/parent  parent PWA screens
src/app/(app)/admin   office dashboard + plain HTML management screens (students, classes, accounts, import, attendance, settings, audit)
src/app/actions       server actions (mutations)
src/lib               db + withUser() RLS helper, auth, attendance, notifications, queue, i18n
src/lib/services      business logic: accounts, classes, students, importer, attendance-office, school, audit,
                      exams + grading (results), promotion, notices, events, materials, fees, privacy, enquiries, reports
src/lib/pdf           report card, fee receipt, attendance report (pdf-lib)
src/lib/storage.ts    private file storage (local disk in dev, S3/R2 in production)
src/app/files         authorised file downloads; src/app/public-photos: approved website photos
src/app/api/razorpay  payment webhook
src/db                schema.ts, migrations (incl. 0001_rls.sql), seed.ts
src/worker            background worker
messages/             en.json, hi.json, gu.json
tests/                vitest
```

## Security model

Every query made for a logged-in user goes through `withUser()`, which switches the connection to the
restricted `school_app` Postgres role and sets the user id/role for that transaction. Row Level
Security policies in `src/db/migrations/0001_rls.sql` then decide which rows are visible: a parent sees
only their own children, and a teacher only their assigned classes. `school_app` cannot read password hashes.

Office (admin/principal) changes also run as `school_app`: `0003_staff_writes.sql` allows writes only for
staff and only inside their own school, and a trigger stops anyone else changing account details. Services
in `src/lib/services` check the role on the server first (`staffTx`), and write an `audit_log` entry for
every change. Attendance changes are logged by a database trigger with who, when and the note.

## Office workflow (first-time setup)

1. **Settings**: houses, subjects, holidays, alert mode (present+absent or absent-only).
2. **Classes & teachers**: create classes (e.g. `Jr. KG-A`, `7-B`), then import teachers or add them on **Accounts**.
3. **Import**: download the students template, fill it in Excel, upload, fix any reported rows, confirm.
4. **Accounts → Login slips**: print a slip per class. Parents who have not set up their account get a fresh setup code (printing again voids the earlier code).
5. Forgot password → **Accounts → (person) → Reset password**.
