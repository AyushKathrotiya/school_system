# Decisions Log

Choices made with Ayush and the school. Newest first.

| # | Date | Decision | Why / notes |
| --- | --- | --- | --- |
| D-004 | 2026-12-10 | Features are tracked in `docs/FEATURES.md`. A feature is ticked only after Ayush explicitly approves it. | Keeps a clear record of what's been demoed and accepted. |
| D-003 | 2026-12-10 | **Hosting (proposed, needs confirmation):** a single VPS with Docker Compose (web, worker, Postgres, Redis, Caddy). | A long-running BullMQ worker and Redis need an always-on server. Expected cost ~₹500–900/month. Alternative: Vercel + managed Postgres + managed Redis. |
| D-002 | 2026-12-10 | **Redis 7 + BullMQ** for OTPs, rate limiting, job queues (notifications, PDFs, reminders, backups), caching and pub/sub. | Asked for by Ayush ("use Redis if needed"). These are the places it's needed. |
| D-001 | 2026-12-10 | **No Supabase. Self-managed PostgreSQL 16** with Drizzle ORM. Auth via Better Auth, files on S3-compatible storage (Cloudflare R2 / MinIO in dev), realtime via SSE. Row Level Security is kept in Postgres. | Ayush's choice: full control, no vendor lock-in. |

## Open points raised by these decisions
- **Phone OTP login needs SMS**, and Indian SMS needs DLT registration plus a small cost per OTP (~₹0.15–0.25). Alternatives: WhatsApp OTP, or a password for parents set by the office. **To decide before building AUTH-02.**
