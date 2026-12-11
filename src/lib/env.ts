import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  VAPID_PUBLIC_KEY: z.string().default(""),
  VAPID_PRIVATE_KEY: z.string().default(""),
  VAPID_SUBJECT: z.string().default("mailto:pgvoraschool@gmail.com"),
  /** "local" = files under STORAGE_DIR (dev/tests, small installs); "s3" = MinIO / Cloudflare R2 (D-020) */
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_DIR: z.string().default(".data/files"),
  S3_ENDPOINT: z.string().default(""),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().default("school-private"),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),
  /** Razorpay (D-022). Empty = online payment off; the office can still record cash/cheque. */
  RAZORPAY_KEY_ID: z.string().default(""),
  RAZORPAY_KEY_SECRET: z.string().default(""),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(""),
  /** Fees module on hold (D-025): "true" turns on reminders, receipts, exports and the payment webhook. */
  FEES_ENABLED: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  /** nightly database backups (D-024) */
  BACKUP_KEEP_DAILY: z.coerce.number().default(30),
  BACKUP_KEEP_MONTHLY: z.coerce.number().default(12),
  /** encrypts backups (AES-256-GCM). Keep a copy with the school: without it a backup cannot be restored. */
  BACKUP_PASSPHRASE: z.string().default(""),
  SMTP_URL: z.string().default(""),
  MAIL_FROM: z.string().default("Pravinkumar G. Vora School <no-reply@pgvora.test>"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

/** Validated server environment. Throws on startup if a required variable is missing. */
export const env = schema.parse(process.env);
