/**
 * Nightly database backup (D-024): pg_dump (custom format, compressed) → optional AES-256-GCM
 * encryption → storage under backups/daily/ (and backups/monthly/ on the 1st). Old copies are
 * pruned (30 daily, 12 monthly by default). Restore steps: docs/OPERATIONS.md.
 */
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { env } from "@/lib/env";
import { todayIST } from "@/lib/dates";
import { deleteFile, listFiles, putFile } from "@/lib/storage";

const MAGIC = Buffer.from("PGVBK1");

export function encryptBackup(data: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), enc]);
}

export function decryptBackup(data: Buffer, passphrase: string): Buffer {
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not an encrypted backup");
  let o = MAGIC.length;
  const salt = data.subarray(o, (o += 16));
  const iv = data.subarray(o, (o += 12));
  const tag = data.subarray(o, (o += 16));
  const d = createDecipheriv("aes-256-gcm", scryptSync(passphrase, salt, 32), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data.subarray(o)), d.final()]);
}

function pgDump(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn("pg_dump", ["--format=custom", "--no-owner", url], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (c) => out.push(c));
    p.stderr.on("data", (c) => (err += c));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`pg_dump exited ${code}: ${err.slice(0, 300)}`))));
  });
}

async function prune(prefix: string, keep: number) {
  const keys = await listFiles(prefix);
  const old = keys.slice(0, Math.max(0, keys.length - keep));
  await Promise.all(old.map((k) => deleteFile(k)));
  return old.length;
}

export async function runBackup(opts: { databaseUrl?: string; today?: string } = {}) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) return { skipped: "no DATABASE_URL" };
  const day = opts.today ?? todayIST();
  const dump = await pgDump(url);
  const encrypted = !!env.BACKUP_PASSPHRASE;
  const body = encrypted ? encryptBackup(dump, env.BACKUP_PASSPHRASE) : dump;
  const ext = encrypted ? "dump.enc" : "dump";
  await putFile(`backups/daily/${day}.${ext}`, body, "application/octet-stream");
  if (day.endsWith("-01")) await putFile(`backups/monthly/${day.slice(0, 7)}.${ext}`, body, "application/octet-stream");
  const pruned = (await prune("backups/daily/", env.BACKUP_KEEP_DAILY)) + (await prune("backups/monthly/", env.BACKUP_KEEP_MONTHLY));
  return { file: `backups/daily/${day}.${ext}`, bytes: body.length, encrypted, pruned };
}
