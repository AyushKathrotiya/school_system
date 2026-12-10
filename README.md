# school_system

Attendance & school management PWA and official website for **Pravinkumar G. Vora School**, Mira Road (E), Thane.

- **Project brief:** [`CLAUDE.md`](CLAUDE.md)
- **Feature checklist (approval tracking):** [`docs/FEATURES.md`](docs/FEATURES.md)
- **Decisions log:** [`docs/DECISIONS.md`](docs/DECISIONS.md)
- **Milestone screenshots:** [`docs/screenshots/`](docs/screenshots/)

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL 16 (Drizzle ORM, Row Level Security) · Redis 7 (BullMQ) · Web Push · next-intl (EN / HI / GU).

## Run locally

Requirements: Node 22, Docker (or a local PostgreSQL 16 + Redis 7).

```bash
cp .env.example .env          # then: npm run vapid  -> paste the keys into .env
docker compose up -d          # postgres, redis, minio
npm install
npm run db:migrate
npm run db:seed               # demo data from the mockups
npm run dev                   # http://localhost:3000
npm run worker                # in a second terminal: sends parent notifications
```

### Demo logins (password `School@123`)

| Role | Login |
| --- | --- |
| Office admin | `admin@pgvora.test` |
| Principal | `principal@pgvora.test` |
| Teacher: Mrs. Kavita Shah (class teacher 7-B) | `9800000001` |
| Teacher: Mr. Nilesh Patel | `9800000002` |
| Parent: Rajesh Patel (Aarav 7-B, Riya 3-A) | `9800000011` |
| Parent: Meena Patel (same children, Gujarati, must change password) | `9800000012` |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js app |
| `npm run worker` | Background worker (BullMQ): parent notifications |
| `npm test` | Vitest: RLS, attendance save, notification idempotency (uses database `school_test`) |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm run db:generate` | Create a migration from `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` | Apply migrations / load demo data (wipes data!) |

## Layout

```
src/app/(auth)        login, change password
src/app/(app)/teacher teacher PWA screens
src/app/(app)/parent  parent PWA screens
src/app/(app)/admin   office dashboard
src/app/actions       server actions (mutations)
src/lib               db + withUser() RLS helper, auth, attendance, notifications, queue, i18n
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
