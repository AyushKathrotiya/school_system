# Operations guide

How to run, back up and restore the school system. Hosting is still to be decided (D-003); the steps
below work the same on a VPS with Docker Compose or on managed services.

## Processes

| Process | Command | Notes |
| --- | --- | --- |
| Web | `npm run build && npm run start` | Next.js. Behind HTTPS (Caddy on a VPS). |
| Worker | `npm run worker` | BullMQ consumer: parent alerts, notices, fee reminders, event reminders, nightly backup. Exactly one should run. |
| PostgreSQL 16 | | Run `npm run db:migrate` on every deploy, before starting the new web/worker. |
| Redis 7 | | Queues, login lockout, rate limits, session cache. Data can be lost safely (jobs are re-created by the scheduled runs). |

### Scheduled jobs (in the worker, Asia/Kolkata time)

| When | Job | What it does |
| --- | --- | --- |
| Every hour at :05 | `cron.hourly` | Publishes scheduled notices and alerts parents; event reminders (events in the next 26 hours, once). |
| Daily 02:30 | `cron.daily` | Database backup. Fee reminders are skipped while fees are on hold (`FEES_ENABLED=false`, D-025). |

## Health check and monitoring

`GET /api/health` (no login, no personal data) answers **200** when the database and Redis respond and **503**
otherwise, with a JSON body:

```json
{"ok":true,"db":true,"redis":true,"worker":{"alive":true,"lastSeen":"…"},"queue":{"waiting":0,"failed":0,"delayed":2}}
```

- `worker.alive` is false when the worker has not written its heartbeat (every 30 s, kept 2 min) — restart it.
  The site keeps working without the worker; parent alerts wait in the queue until it is back.
- `queue.failed` growing means alerts are failing (check the worker log).
- Point an uptime monitor (e.g. UptimeRobot's free plan) at it and alert on non-200.

## Live dashboard

When attendance is saved, the web process publishes a small event (`{type, classId, date}`) on the Redis
channel `school:<schoolId>:attendance`. Office and principal browsers listen on `GET /api/live/attendance`
(Server-Sent Events, keep-alive every 25 s). Behind a proxy, turn off response buffering for that path
(Caddy streams by default; nginx needs `proxy_buffering off`).

## Security headers

Set for every response in `next.config.ts` (`src/lib/security-headers.ts`): Content-Security-Policy (only
this site, plus YouTube, Google Maps and Razorpay where needed), `X-Frame-Options: DENY`, `nosniff`,
Referrer-Policy, Permissions-Policy, and HSTS (production only, so serve the site over HTTPS before
going live).

## Configuration (`.env`)

See `.env.example`. The settings that matter in production:

- `DATABASE_URL`: owner connection (runs migrations; the app switches to the `school_app` role per request).
- `REDIS_URL`, `APP_URL`, `VAPID_*` (web push), `SMTP_URL` / `MAIL_FROM` (email; empty = off).
- `STORAGE_DRIVER=s3` with `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`
  (Cloudflare R2: region `auto`). Development uses `STORAGE_DRIVER=local` (files under `.data/files`).
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`: online fees. Empty = online payment off;
  office payments still work.
- `BACKUP_PASSPHRASE`: encrypts backups. **Keep a copy outside the server** (school's password manager):
  without it, encrypted backups cannot be restored.

### Razorpay webhook

In the Razorpay dashboard → Webhooks, add `https://<school domain>/api/razorpay/webhook` with the events
`payment.captured`, `payment.failed` and `order.paid`, and the same secret as `RAZORPAY_WEBHOOK_SECRET`.
Each event is processed once (stored in `webhook_events`); a fee is marked paid only when the amount
matches the order created by the server.

## Backups (D-024)

Every night the worker runs `pg_dump` (custom format, compressed), encrypts it with AES-256-GCM when
`BACKUP_PASSPHRASE` is set, and stores it in the file storage:

- `backups/daily/YYYY-MM-DD.dump.enc`: the last `BACKUP_KEEP_DAILY` (30) days
- `backups/monthly/YYYY-MM.dump.enc`: copy made on the 1st of each month, last `BACKUP_KEEP_MONTHLY` (12)

Uploaded files (results, receipts, photos, materials) live in the S3 bucket itself; turn on the
provider's bucket versioning or a lifecycle copy for those.

### Restore

1. Create an empty database (and, on a new server, the roles from `src/db/migrations/0001_rls.sql`:
   `CREATE ROLE school_app NOLOGIN;` plus `GRANT school_app TO <owner user>;`).
2. Run, with the storage settings and passphrase in the environment:

   ```bash
   RESTORE_DATABASE_URL=postgres://owner:password@host:5432/school_restored \
   BACKUP_PASSPHRASE=… npx tsx --env-file=.env scripts/restore-backup.ts backups/daily/2027-01-15.dump.enc
   ```

   A local file path works too. Existing objects in the target database are replaced.
3. Point `DATABASE_URL` at the restored database (or rename it) and restart web and worker.

**Test a restore every month** into a scratch database and compare a few counts (students, invoices,
attendance records). Last tested: 2026-12-10 (dev data: students, invoices, 72 RLS policies, grants and
triggers matched).

## Year-end

See D-017. Office → Promotion: prepare next year, review the plan (pre-filled from the Annual result),
save, assign roll numbers, then "Start new year". Nothing changes for teachers and parents until then.


## Demo content (development only)

`npm run db:demo` adds 30 days of attendance, sample notices, study materials, event photos and a published result to a development database, so every screen has something to show. Never run it on the school's live database.
