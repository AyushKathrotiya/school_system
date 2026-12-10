# Decisions Log

Choices made with Ayush and the school. Newest first.

| # | Date | Decision | Why / notes |
| --- | --- | --- | --- |
| D-011 | 2026-12-10 | **Board: Maharashtra State Board (SSC)**, with Pre-primary, Primary and Secondary sections. **Marathi not added for now.** | Confirmed by Ayush. |
| D-010 | 2026-12-10 | **Official logo** supplied by Ayush (watermark removed). Full logo with motto on login/landing; emblem-only crop for headers, favicon and app icons (the motto is unreadable at small sizes). | Replaces the temporary "PGV" shield. |
| D-009 | 2026-12-10 | **Parent alerts are de-duplicated per student + guardian + record version.** Re-saving with no changes or a retried job sends nothing; a changed status sends exactly one "Correction:" alert. | Meets NTF-06; covered by tests. |
| D-008 | 2026-12-10 | **i18n:** next-intl's `createTranslator` with the locale taken from the user's saved preference (pre-login: a cookie), not from the URL. Server components translate and pass strings to client components. | Works cleanly with Cache Components and keeps client bundles small. Hindi/Gujarati text still needs native-speaker review (I18N-07). |
| D-007 | 2026-12-10 | **Next.js 16 with Cache Components on.** Screens that need the logged-in user render inside `<Suspense>`, with skeleton loaders. | Cache Components becomes the default in the next major version, so we start with it. The skeletons also help on slow 4G. |
| D-006 | 2026-12-10 | **Own small auth module instead of Better Auth:** scrypt password hashes, random session tokens (only a SHA-256 is stored in Postgres, cached in Redis for 5 min), httpOnly cookie, Redis lockout after 5 failed logins in 15 min. | Password-only login with office-issued accounts is simple; fewer dependencies, full control. |
| D-005 | 2026-12-10 | **Password-based login for all users.** Parents/teachers: mobile number + password. Admin/principal: email or mobile + password. The office creates accounts with temporary passwords (login slips), users must change the password at first login, and the office resets forgotten passwords. | Ayush's choice. No SMS/DLT cost or setup needed for login. |
| D-004 | 2026-12-10 | Features are tracked in `docs/FEATURES.md`. A feature is ticked only after Ayush explicitly approves it. | Keeps a clear record of what's been demoed and accepted. |
| D-003 | 2026-12-10 | **Hosting: DEFERRED, Ayush will decide later.** Proposed: a single VPS with Docker Compose (web, worker, Postgres, Redis, Caddy). | A long-running BullMQ worker and Redis need an always-on server. Expected cost ~₹500–900/month. Alternative: Vercel + managed Postgres + managed Redis. |
| D-002 | 2026-12-10 | **Redis 7 + BullMQ** for login rate limiting / lockout, job queues (notifications, PDFs, reminders, backups), caching and pub/sub. | Asked for by Ayush ("use Redis if needed"). These are the places it's needed. |
| D-001 | 2026-12-10 | **No Supabase. Self-managed PostgreSQL 16** with Drizzle ORM. Auth via Better Auth, files on S3-compatible storage (Cloudflare R2 / MinIO in dev), realtime via SSE. Row Level Security is kept in Postgres. | Ayush's choice: full control, no vendor lock-in. |

## Open points raised by these decisions
- **Hosting** (D-003): Ayush will decide later. The code stays portable: Docker images for a VPS, and nothing that ties us to one host.
