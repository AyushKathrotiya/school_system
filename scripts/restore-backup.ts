/**
 * Restore a database backup made by the nightly job (docs/OPERATIONS.md).
 *
 *   RESTORE_DATABASE_URL=postgres://… npx tsx --env-file=.env scripts/restore-backup.ts <file or storage key>
 *
 * <file> is a local path, or a storage key such as backups/daily/2027-01-15.dump.enc (read from the
 * configured storage). Encrypted backups need BACKUP_PASSPHRASE. The target database must exist and
 * the school_app role must exist in that Postgres server; existing objects in it are replaced.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { decryptBackup } from "../src/lib/backup";
import { getFile } from "../src/lib/storage";

async function main() {
  const src = process.argv[2];
  const target = process.env.RESTORE_DATABASE_URL;
  if (!src || !target) {
    console.error("Usage: RESTORE_DATABASE_URL=postgres://… tsx scripts/restore-backup.ts <file or storage key>");
    process.exit(2);
  }
  let data = existsSync(src) ? readFileSync(src) : (await getFile(src))?.body;
  if (!data) throw new Error(`Backup not found: ${src}`);
  if (src.endsWith(".enc")) {
    if (!process.env.BACKUP_PASSPHRASE) throw new Error("BACKUP_PASSPHRASE is needed for an encrypted backup");
    data = decryptBackup(data, process.env.BACKUP_PASSPHRASE);
  }
  const tmp = path.join(tmpdir(), `restore-${Date.now()}.dump`);
  writeFileSync(tmp, data, { mode: 0o600 });
  try {
    await new Promise<void>((resolve, reject) => {
      const p = spawn("pg_restore", ["--no-owner", "--clean", "--if-exists", "--exit-on-error", "-d", target, tmp], { stdio: "inherit" });
      p.on("error", reject);
      p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pg_restore exited ${code}`))));
    });
  } finally {
    rmSync(tmp, { force: true });
  }
  console.log("Restore finished.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
