/**
 * Private file storage (D-020): result PDFs, receipts, notice attachments, study materials and
 * event photos. Files are never public URLs: the app checks access (RLS) and then streams the file
 * (see src/app/files/[kind]/[id]/route.ts).
 *   local: files under STORAGE_DIR (development, tests, or a small single-server install)
 *   s3:    any S3-compatible store (MinIO in docker compose, Cloudflare R2 in production)
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/lib/env";

const TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gz": "application/gzip",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const contentTypeFor = (key: string) => TYPES[path.extname(key).toLowerCase()] ?? "application/octet-stream";

function safeKey(key: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(key) || key.includes("..")) throw new Error(`Bad storage key: ${key}`);
  return key;
}

let s3: S3Client | null = null;
function client() {
  if (!s3) {
    s3 = new S3Client({
      endpoint: env.S3_ENDPOINT || undefined,
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
    });
  }
  return s3;
}
const localPath = (key: string) => path.resolve(env.STORAGE_DIR, safeKey(key));

export async function putFile(key: string, body: Buffer | Uint8Array, contentType = contentTypeFor(key)): Promise<void> {
  if (env.STORAGE_DRIVER === "s3") {
    await client().send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey(key), Body: body, ContentType: contentType }));
    return;
  }
  const p = localPath(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, body);
}

export async function getFile(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  try {
    if (env.STORAGE_DRIVER === "s3") {
      const r = await client().send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey(key) }));
      return { body: Buffer.from(await r.Body!.transformToByteArray()), contentType: r.ContentType ?? contentTypeFor(key) };
    }
    return { body: await readFile(localPath(key)), contentType: contentTypeFor(key) };
  } catch (e) {
    const code = (e as { code?: string; name?: string }).code ?? (e as { name?: string }).name;
    if (code === "ENOENT" || code === "NoSuchKey") return null;
    throw e;
  }
}

export async function deleteFile(key: string): Promise<void> {
  if (env.STORAGE_DRIVER === "s3") {
    await client().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey(key) }));
    return;
  }
  await rm(localPath(key), { force: true });
}

/** Turn an uploaded file name into a safe, readable one (keeps the extension). */
export function cleanFileName(name: string): string {
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const base = path.basename(name, path.extname(name)).replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";
  return base + ext;
}

/** Keys under a prefix (e.g. "backups/daily/"), sorted. */
export async function listFiles(prefix: string): Promise<string[]> {
  if (env.STORAGE_DRIVER === "s3") {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const r = await client().send(new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: prefix, ContinuationToken: token }));
      for (const o of r.Contents ?? []) if (o.Key) keys.push(o.Key);
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return keys.sort();
  }
  const dir = localPath(prefix.replace(/\/$/, "") || ".");
  try {
    return (await readdir(dir)).map((f) => `${prefix.replace(/\/?$/, "/")}${f}`).sort();
  } catch {
    return [];
  }
}

export type Upload = { name: string; data: Buffer };
export const MB = 1024 * 1024;
/** Check an upload by its first bytes, not by the name the browser sent. */
export function sniff(data: Buffer): "pdf" | "jpg" | "png" | "webp" | "office" | null {
  if (data.subarray(0, 4).toString() === "%PDF") return "pdf";
  if (data[0] === 0xff && data[1] === 0xd8) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP") return "webp";
  if (data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) || data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return "office";
  return null;
}
