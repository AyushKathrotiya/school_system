import Redis from "ioredis";
import { env } from "@/lib/env";

const globalForRedis = globalThis as unknown as { redis?: Redis };

/** Shared Redis connection (rate limits, session cache, pub/sub publishing, queues). */
export const redis =
  globalForRedis.redis ?? new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false });
if (env.NODE_ENV !== "production") globalForRedis.redis = redis;
