import { defineConfig } from "vitest/config";
import path from "node:path";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://school:school@localhost:5432/school_test";
// Redis database 15 is for tests only; global setup empties it (rate limits, queues) before each run.
const TEST_REDIS = process.env.TEST_REDIS_URL ?? "redis://localhost:6379/15";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // "server-only" throws outside React Server Components; it's a no-op in tests.
      "server-only": path.resolve(__dirname, "tests/empty.ts"),
    },
  },
  test: {
    environment: "node",
    globalSetup: ["tests/global-setup.ts"],
    env: {
      DATABASE_URL: TEST_DB,
      REDIS_URL: TEST_REDIS,
      NODE_ENV: "test",
      STORAGE_DRIVER: "local",
      STORAGE_DIR: ".data/test-files",
      RAZORPAY_KEY_ID: "rzp_test_dummy",
      RAZORPAY_KEY_SECRET: "test_key_secret",
      RAZORPAY_WEBHOOK_SECRET: "test_webhook_secret",
      BACKUP_PASSPHRASE: "",
      SMTP_URL: "",
    },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
