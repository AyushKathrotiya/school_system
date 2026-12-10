/**
 * Email (D-019): a real SMTP server runs inside the test (like Mailpit in development) and
 * catches what the app sends.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SMTPServer } from "smtp-server";
import { and, eq, isNull } from "drizzle-orm";

const inbox: { to: string[]; raw: string }[] = [];
const server = new SMTPServer({
  authOptional: true,
  disabledCommands: ["STARTTLS"],
  onData(stream, session, cb) {
    let raw = "";
    stream.on("data", (c) => (raw += c.toString()));
    stream.on("end", () => {
      inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
      cb();
    });
  },
});
let port = 0;

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.server.address() as { port: number }).port;
  process.env.SMTP_URL = `smtp://127.0.0.1:${port}`;
});
afterAll(async () => {
  const { closeDb } = await import("@/lib/db");
  await closeDb();
  await new Promise<void>((r) => server.close(() => r()));
});

const decode = (raw: string) => raw.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

describe("email", () => {
  it("sends through SMTP", async () => {
    const { sendMail } = await import("@/lib/mail");
    expect(await sendMail({ to: "office@pgvora.test", subject: "Hello", text: "Test body" })).toBe(true);
    const m = inbox.at(-1)!;
    expect(m.to).toEqual(["office@pgvora.test"]);
    expect(m.raw).toContain("Subject: Hello");
    expect(m.raw).toContain("Test body");
  });

  it("emails a setup code in the person's language, only to their own address", async () => {
    const { mailSetupCode } = await import("@/lib/notifications/office-mail");
    expect(await mailSetupCode({ email: null, code: "123456", preferredLanguage: "en" })).toBe(false);
    const before = inbox.length;
    expect(await mailSetupCode({ email: "teacher@pgvora.test", code: "482913", preferredLanguage: "en" })).toBe(true);
    expect(inbox).toHaveLength(before + 1);
    const m = inbox.at(-1)!;
    expect(m.to).toEqual(["teacher@pgvora.test"]);
    expect(decode(m.raw)).toContain("482 913");
    expect(decode(m.raw)).toContain("/setup");
  });

  it("tells the office staff about a forgot-password request, once", async () => {
    const { systemDb } = await import("@/lib/db");
    const { passwordHelpRequests, users } = await import("@/db/schema");
    const { requestPasswordHelp } = await import("@/lib/auth/setup-code");
    const { mailOfficeHelpRequest } = await import("@/lib/notifications/office-mail");
    const [rajesh] = await systemDb.select().from(users).where(eq(users.phone, "9800000011"));
    await systemDb.delete(passwordHelpRequests).where(eq(passwordHelpRequests.userId, rajesh.id));

    const ids: string[] = [];
    await requestPasswordHelp("9800000011", "10.7.0.1", async (id) => void ids.push(id));
    expect(ids).toHaveLength(1);

    const before = inbox.length;
    expect(await mailOfficeHelpRequest(systemDb, ids[0])).toEqual({ sent: 2 });
    const m = inbox.at(-1)!;
    expect(inbox).toHaveLength(before + 1);
    expect(m.to.sort()).toEqual(["admin@pgvora.test", "principal@pgvora.test"]);
    expect(decode(m.raw)).toContain("Rajesh Patel");
    expect(decode(m.raw)).toContain("9800000011");

    // already handled → nothing sent
    await systemDb
      .update(passwordHelpRequests)
      .set({ resolvedAt: new Date(), resolution: "dismissed" })
      .where(and(eq(passwordHelpRequests.id, ids[0]), isNull(passwordHelpRequests.resolvedAt)));
    expect(await mailOfficeHelpRequest(systemDb, ids[0])).toEqual({ sent: 0 });
  });
});
