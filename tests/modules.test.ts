/** Notices, events & photos, study materials, fees & Razorpay, privacy, enquiries, backups, reports. */
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import ExcelJS from "exceljs";
import { closeDb, systemDb, type UserContext } from "@/lib/db";
import { feeInvoices, notices, notifications, payments, subjects } from "@/db/schema";
import { redis } from "@/lib/redis";
import { getFile } from "@/lib/storage";
import { ServiceError } from "@/lib/services/common";
import { createNotice, getNotice, listNotices, publishNotice, runScheduledNotices, websiteNotices } from "@/lib/services/notices";
import { addPhotos, createEvent, listEvents, publicGallery, setPhotosPublic } from "@/lib/services/events";
import { createMaterial, dueThisWeek, listMaterials, subjectSummary } from "@/lib/services/materials";
import {
  confirmCheckout,
  createFeeStructure,
  feeSummary,
  generateInvoices,
  handleRazorpayWebhook,
  listInvoices,
  myInvoices,
  receiptPdf,
  recordOfflinePayment,
  startOnlinePayment,
} from "@/lib/services/fees";
import type { RazorpayApi } from "@/lib/payments/razorpay";
import { exportMyData, hasConsent, recordConsent, requestDeletion } from "@/lib/services/privacy";
import { listEnquiries, submitEnquiry } from "@/lib/services/enquiries";
import { decryptBackup, encryptBackup, runBackup } from "@/lib/backup";
import { dashboard, monthlyRegisterXlsx, studentAttendance } from "@/lib/services/reports";
import { noticeAlerts } from "@/lib/notifications/alerts";
import { todayIST } from "@/lib/dates";
import { classId, studentByName, userByEmail, userByPhone } from "./helpers";

const fakeSend = async () => ({ sent: 1, failed: 0, subscriptions: 1 });
const PDF = Buffer.from("%PDF-1.4\n%test\n");
let admin: UserContext, kavita: UserContext, nilesh: UserContext, rajesh: UserContext, meena: UserContext;
let c7b: string, c3a: string, c9a: string;

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof ServiceError ? e.code : String((e as Error).message);
  }
}
const subjectId = async (name: string) => (await systemDb.select().from(subjects)).find((s) => s.name === name)!.id;

beforeAll(async () => {
  admin = await userByEmail("admin@pgvora.test");
  kavita = await userByPhone("9800000001");
  nilesh = await userByPhone("9800000002");
  rajesh = await userByPhone("9800000011");
  meena = await userByPhone("9800000012");
  [c7b, c3a, c9a] = await Promise.all([classId("7-B"), classId("3-A"), classId("9-A")]);
});
afterAll(async () => {
  await closeDb();
  redis.disconnect();
});

describe("notices", () => {
  it("teachers post only to their own classes and never to the website", async () => {
    expect(await code(createNotice(kavita, { category: "event", titleEn: "x", bodyEn: "y", publish: "now" }))).toBe("invalid");
    expect(await code(createNotice(kavita, { category: "event", titleEn: "x", bodyEn: "y", targetClassIds: [c3a], publish: "now" }))).toBe("forbidden");
    expect(await code(createNotice(kavita, { category: "event", titleEn: "x", bodyEn: "y", targetClassIds: [c7b], showOnWebsite: true, publish: "now" }))).toBe("forbidden");
    expect(await code(createNotice(admin, { category: "event", titleEn: "x", bodyEn: "y", publish: "now", attachment: { name: "a.pdf", data: Buffer.from("not a pdf") } }))).toBe("invalid");
  });

  it("parents see published notices for their children's classes, in their language", async () => {
    const own = await createNotice(kavita, { category: "homework" as never, titleEn: "x", bodyEn: "y", targetClassIds: [c7b], publish: "now" }).catch(() => null);
    expect(own).toBeNull(); // unknown category
    const forB = await createNotice(kavita, { category: "meeting", titleEn: "7-B PTM", bodyEn: "Saturday 10 am", titleGu: "7-B વાલી સભા", targetClassIds: [c7b], publish: "now" });
    expect(forB.notifyNow).toBe(true);
    const for9 = await createNotice(admin, { category: "exam", titleEn: "9-A unit test", bodyEn: "Monday", targetClassIds: [c9a], publish: "now" });
    const all = await createNotice(admin, { category: "holiday", titleEn: "Diwali holidays", bodyEn: "School closed", showOnWebsite: true, publish: "now", attachment: { name: "diwali", data: PDF } });
    const draft = await createNotice(admin, { category: "circular", titleEn: "Draft circular", bodyEn: "...", publish: "draft" });
    const later = await createNotice(admin, { category: "circular", titleEn: "Scheduled circular", bodyEn: "...", publish: new Date(Date.now() + 3600_000) });
    expect(draft.notifyNow || later.notifyNow).toBe(false);

    const titles = (await listNotices(rajesh, "gu")).map((n) => n.title);
    expect(titles).toContain("7-B વાલી સભા");
    expect(titles).toContain("Diwali holidays"); // falls back to English
    expect(titles).not.toContain("9-A unit test");
    expect(titles).not.toContain("Draft circular");
    expect(titles).not.toContain("Scheduled circular");
    expect(await code(getNotice(rajesh, for9.id, "en"))).toBe("not_found");

    const [n] = await systemDb.select().from(notices).where(eq(notices.id, all.id));
    expect((await getFile(n.attachmentKey!))?.body.subarray(0, 4).toString()).toBe("%PDF");
    expect((await websiteNotices(systemDb)).map((w) => w.id)).toContain(all.id);
    expect((await websiteNotices(systemDb)).map((w) => w.id)).not.toContain(forB.id);

    await publishNotice(admin, draft.id);
    expect(await code(publishNotice(admin, draft.id))).toBe("invalid");
    await systemDb.update(notices).set({ publishAt: new Date(Date.now() - 1000) }).where(eq(notices.id, later.id));
    expect((await runScheduledNotices(systemDb)).notices).toBeGreaterThanOrEqual(1);
    const [sent] = await systemDb.select().from(notices).where(eq(notices.id, later.id));
    expect(sent.notifiedAt).not.toBeNull();
    expect((await runScheduledNotices(systemDb)).notices).toBe(0);
  });

  it("alerts go once per parent", async () => {
    const n = await createNotice(admin, { category: "event", titleEn: "Sports day", bodyEn: "Friday", targetClassIds: [c7b], publish: "now" });
    const first = await noticeAlerts(systemDb, n.id, fakeSend);
    const again = await noticeAlerts(systemDb, n.id, fakeSend);
    expect(first.created).toBeGreaterThan(0);
    expect(again.created).toBe(0);
    const rows = await systemDb.select().from(notifications).where(eq(notifications.userId, rajesh.id));
    expect(rows.filter((r) => r.dedupeKey === `notice:${n.id}:${rajesh.id}`)).toHaveLength(1);
  });
});

describe("events and photos", () => {
  it("resizes uploads, keeps photos private until the office approves them", async () => {
    const upcoming = await createEvent(admin, { title: "Annual Day", venue: "School hall", startsAt: new Date(Date.now() + 5 * 86400_000), showOnWebsite: true });
    const past = await createEvent(admin, { title: "Science Fair", startsAt: new Date(Date.now() - 30 * 86400_000), showOnWebsite: true });
    expect(await code(createEvent(kavita, { title: "x", startsAt: new Date() }))).toBe("forbidden");
    expect((await listEvents(rajesh, "upcoming")).map((e) => e.id)).toContain(upcoming);
    expect((await listEvents(rajesh, "past")).map((e) => e.id)).toContain(past);

    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#3A7BE0" } }).jpeg().toBuffer();
    expect(await code(addPhotos(admin, past, [{ name: "x.txt", data: Buffer.from("hello") }]))).toBe("invalid");
    const ids = await addPhotos(kavita, past, [{ name: "a.jpg", data: big }, { name: "b.jpg", data: big }]);
    expect(ids).toHaveLength(2);
    const ev = await listEvents(admin, "past");
    expect(ev.find((e) => e.id === past)?.photos).toBe(2);
    const gallery0 = await publicGallery(systemDb);
    expect(gallery0.flatMap((g) => g.photos ?? [])).toHaveLength(0);

    expect(await code(setPhotosPublic(kavita, ids, true))).toBe("forbidden");
    await setPhotosPublic(admin, [ids[0]], true);
    const gallery = await publicGallery(systemDb);
    const album = gallery.find((g) => g.id === past)!;
    expect(album.photos.map((p) => p.id)).toEqual([ids[0]]);
  });
});

describe("study materials", () => {
  it("validates, scopes to own classes and lists homework due this week", async () => {
    const eng = await subjectId("English");
    expect(await code(createMaterial(kavita, { classId: c7b, subjectId: eng, title: "Video", type: "video", videoUrl: "https://example.com/v" }))).toBe("invalid");
    expect(await code(createMaterial(kavita, { classId: c7b, subjectId: eng, title: "Notes", type: "notes" }))).toBe("invalid");
    expect(await code(createMaterial(kavita, { classId: c3a, subjectId: eng, title: "HW", type: "homework" }))).toBe("forbidden");
    await createMaterial(kavita, { classId: c7b, subjectId: eng, chapter: "Ch 3", title: "Poem notes", type: "notes", file: { name: "poem.pdf", data: PDF } });
    await createMaterial(kavita, { classId: c7b, subjectId: eng, title: "Grammar video", type: "video", videoUrl: "https://youtu.be/dQw4w9WgXcQ" });
    const due = new Date(Date.parse(todayIST()) + 2 * 86400_000).toISOString().slice(0, 10);
    await createMaterial(kavita, { classId: c7b, subjectId: eng, title: "Essay on rain", type: "homework", dueDate: due });

    const mine = await listMaterials(rajesh, { classId: c7b });
    expect(mine.map((m) => m.title)).toEqual(expect.arrayContaining(["Poem notes", "Grammar video", "Essay on rain"]));
    expect((await dueThisWeek(rajesh)).map((m) => m.title)).toContain("Essay on rain");
    expect((await listMaterials(rajesh, { classId: c9a })).length).toBe(0);
    const summary = await subjectSummary(rajesh, c7b);
    expect(summary.find((s) => s.subjectId === eng)?.files).toBeGreaterThanOrEqual(3);
  });
});

describe("fees and Razorpay", () => {
  let invoiceId: string, onlineInvoiceId: string;
  const orders: string[] = [];
  const api: RazorpayApi = {
    async createOrder(i) {
      const id = `order_test_${orders.length + 1}`;
      orders.push(id);
      return { id, amount: i.amount, currency: "INR" };
    },
    async fetchPayment(id) {
      return { id, order_id: orders[orders.length - 1], amount: payAmount, status: "captured", method: "upi" };
    },
  };
  let payAmount = 0;
  const sign = (s: string, secret: string) => createHmac("sha256", secret).update(s).digest("hex");

  it("generates invoices per grade and records an office payment with a receipt number", async () => {
    expect(await code(createFeeStructure(kavita, { grade: "7", name: "Term 2", amount: "6500", dueDate: "2027-01-15" }))).toBe("forbidden");
    const fs = await createFeeStructure(admin, { grade: "7", name: "Term 2 fees", amount: "6500.50", dueDate: "2027-01-15" });
    const g = await generateInvoices(admin, fs);
    expect(g).toBe(76);
    expect(await generateInvoices(admin, fs)).toBe(0);

    const aarav = await studentByName("Aarav", "Patel");
    const inv = (await listInvoices(admin, { classId: c7b })).find((i) => i.studentId === aarav.id && i.title === "Term 2 fees")!;
    expect(inv.amountPaise).toBe(650050);
    invoiceId = inv.id;
    expect(await code(recordOfflinePayment(admin, invoiceId, { method: "barter" }))).toBe("invalid");
    await recordOfflinePayment(admin, invoiceId, { method: "cash", reference: "Counter 1" });
    expect(await code(recordOfflinePayment(admin, invoiceId, { method: "cash" }))).toBe("invalid");
    const [paid] = await systemDb.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
    expect(paid.status).toBe("paid");
    expect(paid.receiptNo).toMatch(/^[A-Z]+\/\d{4}-\d{2}\/\d{6}$/);

    const { pdf } = await receiptPdf(rajesh, invoiceId);
    expect(Buffer.from(pdf).subarray(0, 4).toString()).toBe("%PDF");
    expect(await code(receiptPdf(kavita, invoiceId))).toBe("not_found");
    expect((await feeSummary(admin)).find((r) => r.classId === c7b)?.paidPaise).toBeGreaterThanOrEqual(650050);
  });

  it("parents see only their children's fees", async () => {
    const mine = await myInvoices(rajesh);
    const aarav = await studentByName("Aarav", "Patel");
    expect(mine.every((i) => i.studentId === aarav.id || i.firstName === "Riya")).toBe(true);
    expect(mine.length).toBeGreaterThan(0);
  });

  it("online payment: one order per tap, verified checkout, idempotent webhooks", async () => {
    const fs = await createFeeStructure(admin, { grade: "3", name: "Term 2 fees", amount: 4200, dueDate: "2027-01-15" });
    await generateInvoices(admin, fs);
    const riya = await studentByName("Riya", "Patel");
    onlineInvoiceId = (await myInvoices(rajesh)).find((i) => i.studentId === riya.id && i.status === "pending")!.id;
    expect(await code(startOnlinePayment(admin, onlineInvoiceId, api))).toBe("forbidden");
    const o1 = await startOnlinePayment(rajesh, onlineInvoiceId, api);
    const o2 = await startOnlinePayment(meena, onlineInvoiceId, api);
    expect(o2.orderId).toBe(o1.orderId);
    expect(o1.amountPaise).toBe(420000);
    // someone else's child
    const kabir = await studentByName("Kabir", "Mehta");
    const other = (await listInvoices(admin, {})).find((i) => i.studentId === kabir.id);
    if (other) expect(await code(startOnlinePayment(rajesh, other.id, api))).toBe("not_found");

    // forged checkout signature
    expect(await code(confirmCheckout(rajesh, { orderId: o1.orderId, paymentId: "pay_1", signature: "bad" }, api))).toBe("invalid");
    // amount mismatch reported by Razorpay -> not paid
    payAmount = 100;
    const sig = sign(`${o1.orderId}|pay_1`, "test_key_secret");
    expect(await code(confirmCheckout(rajesh, { orderId: o1.orderId, paymentId: "pay_1", signature: sig }, api))).toBe("invalid");
    payAmount = 420000;

    // webhook: bad signature, then valid, then the same event again
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: o1.orderId, amount: 420000, status: "captured", method: "upi" } } } });
    expect((await handleRazorpayWebhook(body, "nope", "evt_1")).status).toBe(401);
    const w1 = await handleRazorpayWebhook(body, sign(body, "test_webhook_secret"), "evt_1");
    expect(w1).toMatchObject({ status: 200, newlyPaid: onlineInvoiceId });
    const w2 = await handleRazorpayWebhook(body, sign(body, "test_webhook_secret"), "evt_1");
    expect(w2).toMatchObject({ status: 200, duplicate: true });
    // checkout callback arriving after the webhook does not pay twice
    const c = await confirmCheckout(rajesh, { orderId: o1.orderId, paymentId: "pay_1", signature: sig }, api);
    expect(c.newlyPaid).toBeNull();
    const [inv] = await systemDb.select().from(feeInvoices).where(eq(feeInvoices.id, onlineInvoiceId));
    expect(inv.status).toBe("paid");
    const ps = await systemDb.select().from(payments).where(eq(payments.invoiceId, onlineInvoiceId));
    expect(ps.filter((p) => p.status === "captured")).toHaveLength(1);
    expect(await code(startOnlinePayment(rajesh, onlineInvoiceId, api))).toBe("invalid");
  });

  it("a mismatched webhook amount never marks a fee paid", async () => {
    const kabir = await studentByName("Diya", "Shah");
    const inv = (await listInvoices(admin, {})).find((i) => i.studentId === kabir.id && i.status === "pending")!;
    await systemDb.insert(payments).values({ schoolId: admin.schoolId, invoiceId: inv.id, gateway: "razorpay", orderId: "order_mismatch", amountPaise: inv.amountPaise, status: "created", createdBy: admin.id });
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_x", order_id: "order_mismatch", amount: 1, status: "captured" } } } });
    const r = await handleRazorpayWebhook(body, sign(body, "test_webhook_secret"), "evt_x");
    expect(r).toMatchObject({ status: 200, newlyPaid: null, reason: "amount mismatch" });
    const [after] = await systemDb.select().from(feeInvoices).where(eq(feeInvoices.id, inv.id));
    expect(after.status).toBe("pending");
  });
});

describe("privacy (DPDP)", () => {
  it("records consent, exports own data and files a deletion request", async () => {
    expect(await hasConsent(meena)).toBe(false);
    await recordConsent(meena, "127.0.0.1");
    await recordConsent(meena, "127.0.0.1");
    expect(await hasConsent(meena)).toBe(true);
    const data = await exportMyData(rajesh);
    const json = JSON.stringify(data);
    expect(json).toContain("Aarav");
    expect(json).not.toContain("Kabir");
    expect(json).not.toContain("password");
    await requestDeletion(rajesh, "We are moving city");
  });
});

describe("admission enquiries", () => {
  it("drops bots, validates and rate-limits per address", async () => {
    const ip = `10.0.0.${Math.floor(Math.random() * 200)}`;
    await redis.del(`enquiry:ip:${ip}`);
    expect(await submitEnquiry({ studentName: "A", classApplying: "Std 1", parentName: "B", mobile: "9876543210", website: "spam.example" }, ip)).toBeNull();
    expect(await code(submitEnquiry({ studentName: "A", classApplying: "Std 1", parentName: "B", mobile: "123" }, ip))).toBe("invalid");
    const id = await submitEnquiry({ studentName: "Ishaan Rao", classApplying: "Jr. KG", parentName: "Pooja Rao", mobile: "+91 98765 43210", message: "Is transport available?" }, ip);
    expect(id).toBeTruthy();
    const list = await listEnquiries(admin);
    expect(list.find((e) => e.id === id)?.mobile).toBe("9876543210");
    expect(await code(listEnquiries(kavita))).toBe("forbidden");
    for (let k = 0; k < 2; k++) await submitEnquiry({ studentName: "x", classApplying: "1", parentName: "y", mobile: "9876543210" }, ip);
    await submitEnquiry({ studentName: "x", classApplying: "1", parentName: "y", mobile: "9876543210" }, ip);
    expect(await code(submitEnquiry({ studentName: "x", classApplying: "1", parentName: "y", mobile: "9876543210" }, ip))).toBe("invalid");
  });
});

describe("backups", () => {
  it("encrypts and decrypts; a wrong passphrase fails", () => {
    const data = Buffer.from("PGDMP fake dump");
    const enc = encryptBackup(data, "school-secret");
    expect(enc.subarray(0, 6).toString()).toBe("PGVBK1");
    expect(decryptBackup(enc, "school-secret").toString()).toBe("PGDMP fake dump");
    expect(() => decryptBackup(enc, "wrong")).toThrow();
  });

  it("dumps the database to storage", async () => {
    const r = await runBackup({ today: "2026-12-01" });
    if ("skipped" in r) return;
    expect(r.bytes).toBeGreaterThan(1000);
    expect((await getFile("backups/monthly/2026-12.dump"))?.body.subarray(0, 5).toString()).toBe("PGDMP");
  }, 60_000);
});

describe("reports", () => {
  it("dashboard, per-student attendance (RLS) and the monthly register", async () => {
    const d = await dashboard(admin);
    expect(d.kpis.students).toBeGreaterThanOrEqual(202);
    expect(await code(dashboard(rajesh))).toBe("forbidden");
    const aarav = await studentByName("Aarav", "Patel");
    const kabirOther = await studentByName("Dev", "Solanki");
    expect((await studentAttendance(rajesh, aarav.id)).student.firstName).toBe("Aarav");
    expect(await code(studentAttendance(rajesh, kabirOther.id))).toBe("not_found");
    const xlsx = await monthlyRegisterXlsx(admin, c7b, todayIST().slice(0, 7));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx.data as never);
    expect(wb.worksheets[0].rowCount).toBeGreaterThan(36);
    expect(c3a).toBeTruthy();
    expect(nilesh).toBeTruthy();
  });
});
