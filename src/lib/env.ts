import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  VAPID_PUBLIC_KEY: z.string().default(""),
  VAPID_PRIVATE_KEY: z.string().default(""),
  VAPID_SUBJECT: z.string().default("mailto:pgvoraschool@gmail.com"),
  SMTP_URL: z.string().default(""),
  MAIL_FROM: z.string().default("Pravinkumar G. Vora School <no-reply@pgvora.test>"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

/** Validated server environment. Throws on startup if a required variable is missing. */
export const env = schema.parse(process.env);
