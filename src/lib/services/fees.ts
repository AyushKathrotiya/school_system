/**
 * Fees (R5, D-022). The office defines fee items per standard and creates invoices for every
 * student; parents pay online (Razorpay) or at the office (cash / cheque / bank transfer recorded
 * by staff). An invoice becomes "paid" only once: by a verified gateway payment or an office entry,
 * and gets a running receipt number. Overdue = pending and past the due date.
 */
import { and, asc, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import {
  academicYears,
  classes,
  feeInvoices,
  feeStructures,
  payments,
  schools,
  students,
  webhookEvents,
  type InvoiceStatus,
} from "@/db/schema";
import { systemDb, withUser, type DB, type Tx, type UserContext } from "@/lib/db";
import { env } from "@/lib/env";
import { todayIST } from "@/lib/dates";
import { razorpayApi, razorpayEnabled, verifyCheckoutSignature, verifyWebhookSignature, type RazorpayApi } from "@/lib/payments/razorpay";
import { renderReceipt } from "@/lib/pdf/receipt";
import { feeReminderAlerts } from "@/lib/notifications/alerts";
import { audit, clean, ServiceError, staffTx } from "./common";
import { className } from "./classes";
import { currentYear } from "./school";

export const toPaise = (rupees: string | number) => {
  const n = typeof rupees === "number" ? rupees : Number(String(rupees).replace(/[,₹\s]/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) throw new ServiceError("invalid", "Enter an amount in rupees, e.g. 12000.");
  return Math.round(n * 100);
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function createFeeStructure(user: UserContext, i: { grade: string; name: string; amount: string | number; dueDate: string }) {
  const grade = clean(i.grade);
  const name = clean(i.name);
  if (!grade || !name) throw new ServiceError("invalid", "Standard and fee name are required.");
  if (!DATE.test(i.dueDate)) throw new ServiceError("invalid", "Due date is required.");
  const amountPaise = toPaise(i.amount);
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const [f] = await tx.insert(feeStructures).values({ schoolId: user.schoolId, academicYearId: year.id, grade, name, amountPaise, dueDate: i.dueDate }).returning({ id: feeStructures.id });
    await audit(tx, user, "fee.structure_create", "fee_structure", f.id, { grade, name, amountPaise });
    return f.id;
  });
}

export async function listFeeStructures(user: UserContext) {
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    return tx
      .select({
        id: feeStructures.id,
        grade: feeStructures.grade,
        name: feeStructures.name,
        amountPaise: feeStructures.amountPaise,
        dueDate: feeStructures.dueDate,
        invoices: sql<number>`(select count(*) from fee_invoices i where i.structure_id = "fee_structures"."id" and i.status <> 'cancelled')`.mapWith(Number),
        paid: sql<number>`(select count(*) from fee_invoices i where i.structure_id = "fee_structures"."id" and i.status = 'paid')`.mapWith(Number),
      })
      .from(feeStructures)
      .where(eq(feeStructures.academicYearId, year.id))
      .orderBy(asc(feeStructures.dueDate), asc(feeStructures.grade));
  });
}

/** Create the invoice for every active student of that standard (skips those who already have it). */
export async function generateInvoices(user: UserContext, structureId: string) {
  return staffTx(user, async (tx) => {
    const [f] = await tx.select().from(feeStructures).where(eq(feeStructures.id, structureId));
    if (!f) throw new ServiceError("not_found", "Fee item not found.");
    const list = await tx
      .select({ id: students.id })
      .from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(classes.academicYearId, f.academicYearId), eq(classes.grade, f.grade), eq(students.status, "active")));
    if (!list.length) return 0;
    const r = await tx
      .insert(feeInvoices)
      .values(list.map((s) => ({ schoolId: user.schoolId, studentId: s.id, structureId: f.id, title: f.name, amountPaise: f.amountPaise, dueDate: f.dueDate })))
      .onConflictDoNothing()
      .returning({ id: feeInvoices.id });
    await audit(tx, user, "fee.invoices_generate", "fee_structure", f.id, { created: r.length });
    return r.length;
  });
}

/** A one-off charge for one student (e.g. bus fee, late fee). */
export async function addInvoice(user: UserContext, i: { studentId: string; title: string; amount: string | number; dueDate: string }) {
  if (!clean(i.title)) throw new ServiceError("invalid", "Describe the fee.");
  if (!DATE.test(i.dueDate)) throw new ServiceError("invalid", "Due date is required.");
  const amountPaise = toPaise(i.amount);
  return staffTx(user, async (tx) => {
    const [r] = await tx.insert(feeInvoices).values({ schoolId: user.schoolId, studentId: i.studentId, title: clean(i.title)!, amountPaise, dueDate: i.dueDate }).returning({ id: feeInvoices.id });
    await audit(tx, user, "fee.invoice_add", "fee_invoice", r.id, { studentId: i.studentId, amountPaise });
    return r.id;
  });
}

export async function cancelInvoice(user: UserContext, invoiceId: string, reason: string) {
  if (!clean(reason)) throw new ServiceError("invalid", "Give a reason for cancelling.");
  return staffTx(user, async (tx) => {
    const r = await tx.update(feeInvoices).set({ status: "cancelled" }).where(and(eq(feeInvoices.id, invoiceId), eq(feeInvoices.status, "pending"))).returning({ id: feeInvoices.id });
    if (!r.length) throw new ServiceError("invalid", "Only unpaid invoices can be cancelled.");
    await audit(tx, user, "fee.invoice_cancel", "fee_invoice", invoiceId, { reason });
  });
}

/** Next receipt number, e.g. "PGV/2026-27/000042". */
async function nextReceiptNo(tx: Tx | DB, schoolId: string) {
  const [s] = await tx.select({ short: schools.shortName }).from(schools).where(eq(schools.id, schoolId));
  const [y] = await tx.select({ name: academicYears.name }).from(academicYears).where(and(eq(academicYears.schoolId, schoolId), eq(academicYears.isCurrent, true)));
  const r = await tx.execute(sql`select nextval('receipt_seq') as n`);
  const n = Number((r.rows[0] as { n: string }).n);
  const prefix = (s?.short ?? "SCH").split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, "") || "SCH";
  const year = (y?.name ?? String(new Date().getFullYear())).replace(/[^0-9]+/g, "-");
  return `${prefix}/${year}/${String(n).padStart(6, "0")}`;
}

/** Mark an invoice paid once. Returns false if it was already paid (idempotent). */
async function markPaid(tx: Tx | DB, invoiceId: string, schoolId: string, paidAt: Date) {
  const receiptNo = await nextReceiptNo(tx, schoolId);
  const r = await tx
    .update(feeInvoices)
    .set({ status: "paid", paidAt, receiptNo })
    .where(and(eq(feeInvoices.id, invoiceId), eq(feeInvoices.status, "pending")))
    .returning({ id: feeInvoices.id });
  return r.length > 0;
}

export const OFFLINE_METHODS = ["cash", "cheque", "bank transfer", "UPI at office"] as const;

/** Office records a payment made at the school. */
export async function recordOfflinePayment(user: UserContext, invoiceId: string, i: { method: string; reference?: string | null }) {
  if (!OFFLINE_METHODS.includes(i.method as (typeof OFFLINE_METHODS)[number])) throw new ServiceError("invalid", "Choose how it was paid.");
  return staffTx(user, async (tx) => {
    const [inv] = await tx.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId));
    if (!inv) throw new ServiceError("not_found", "Invoice not found.");
    if (inv.status !== "pending") throw new ServiceError("invalid", inv.status === "paid" ? "This fee is already paid." : "This invoice was cancelled.");
    const now = new Date();
    await tx.insert(payments).values({ schoolId: user.schoolId, invoiceId, gateway: "offline", amountPaise: inv.amountPaise, status: "captured", method: i.method, note: clean(i.reference), paidAt: now, createdBy: user.id });
    await markPaid(tx, invoiceId, user.schoolId, now);
    await audit(tx, user, "fee.paid_offline", "fee_invoice", invoiceId, { method: i.method, amountPaise: inv.amountPaise });
    return true;
  });
}

const overdueSql = () => sql<boolean>`${feeInvoices.status} = 'pending' and ${feeInvoices.dueDate} < ${todayIST()}`;

export type InvoiceFilter = { classId?: string; status?: InvoiceStatus | "overdue"; q?: string };

export async function listInvoices(user: UserContext, f: InvoiceFilter = {}) {
  return staffTx(user, async (tx) => {
    const year = await currentYear(tx, user.schoolId);
    const rows = await tx
      .select({
        id: feeInvoices.id,
        title: feeInvoices.title,
        amountPaise: feeInvoices.amountPaise,
        dueDate: feeInvoices.dueDate,
        status: feeInvoices.status,
        paidAt: feeInvoices.paidAt,
        receiptNo: feeInvoices.receiptNo,
        lastReminderAt: feeInvoices.lastReminderAt,
        overdue: overdueSql(),
        studentId: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        rollNo: students.rollNo,
        classId: classes.id,
        grade: classes.grade,
        section: classes.section,
      })
      .from(feeInvoices)
      .innerJoin(students, eq(students.id, feeInvoices.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(
        and(
          eq(classes.academicYearId, year.id),
          f.classId ? eq(classes.id, f.classId) : undefined,
          f.status === "overdue" ? overdueSql() : f.status ? eq(feeInvoices.status, f.status) : undefined,
          f.q ? sql`(${students.firstName} || ' ' || ${students.lastName}) ilike ${"%" + f.q + "%"}` : undefined,
        ),
      )
      .orderBy(asc(classes.grade), asc(classes.section), asc(students.rollNo), asc(feeInvoices.dueDate));
    return rows.map((r) => ({ ...r, className: className(r) }));
  });
}

/** Per-class collection summary (paid / pending / overdue amounts). */
export async function feeSummary(user: UserContext) {
  const rows = await listInvoices(user);
  const by = new Map<string, { classId: string; className: string; paid: number; pending: number; overdue: number; students: Set<string>; overdueStudents: Set<string> }>();
  for (const r of rows) {
    if (r.status === "cancelled") continue;
    const c = by.get(r.classId) ?? { classId: r.classId, className: r.className, paid: 0, pending: 0, overdue: 0, students: new Set(), overdueStudents: new Set() };
    if (r.status === "paid") c.paid += r.amountPaise;
    else {
      c.pending += r.amountPaise;
      if (r.overdue) {
        c.overdue += r.amountPaise;
        c.overdueStudents.add(r.studentId);
      }
    }
    c.students.add(r.studentId);
    by.set(r.classId, c);
  }
  return [...by.values()].map((c) => ({ classId: c.classId, className: c.className, paidPaise: c.paid, pendingPaise: c.pending, overduePaise: c.overdue, students: c.students.size, overdueStudents: c.overdueStudents.size }));
}

/** Parent: their children's invoices (RLS). */
export async function myInvoices(user: UserContext) {
  return withUser(user, async (tx) =>
    tx
      .select({
        id: feeInvoices.id,
        title: feeInvoices.title,
        amountPaise: feeInvoices.amountPaise,
        dueDate: feeInvoices.dueDate,
        status: feeInvoices.status,
        paidAt: feeInvoices.paidAt,
        receiptNo: feeInvoices.receiptNo,
        overdue: overdueSql(),
        studentId: students.id,
        firstName: students.firstName,
      })
      .from(feeInvoices)
      .innerJoin(students, eq(students.id, feeInvoices.studentId))
      .where(sql`${feeInvoices.status} <> 'cancelled'`)
      .orderBy(sql`${feeInvoices.status} = 'paid'`, asc(feeInvoices.dueDate)),
  );
}

// ---------- Online payment (Razorpay) ----------

/** Parent taps "Pay": create a Razorpay order for one pending invoice of their child. */
export async function startOnlinePayment(user: UserContext, invoiceId: string, api: RazorpayApi = razorpayApi) {
  if (user.role !== "parent") throw new ServiceError("forbidden", "Only parents pay fees online.");
  if (!razorpayEnabled() && api === razorpayApi) throw new ServiceError("invalid", "Online payment is not switched on yet. Please pay at the school office.");
  const [inv] = await withUser(user, (tx) => tx.select().from(feeInvoices).where(eq(feeInvoices.id, invoiceId))); // RLS: own children only
  if (!inv) throw new ServiceError("not_found", "Fee not found.");
  if (inv.status !== "pending") throw new ServiceError("invalid", "This fee is already paid.");
  // Re-use an order created in the last 30 minutes (parent tapped Pay twice).
  const [recent] = await systemDb
    .select()
    .from(payments)
    .where(and(eq(payments.invoiceId, invoiceId), eq(payments.gateway, "razorpay"), eq(payments.status, "created"), sql`${payments.createdAt} > now() - interval '30 minutes'`))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  let orderId = recent?.orderId;
  if (!orderId) {
    const order = await api.createOrder({ amount: inv.amountPaise, receipt: inv.id.slice(0, 40), notes: { invoiceId: inv.id, studentId: inv.studentId } });
    if (order.amount !== inv.amountPaise) throw new Error("Razorpay order amount mismatch");
    orderId = order.id;
    await systemDb.insert(payments).values({ schoolId: inv.schoolId, invoiceId, gateway: "razorpay", orderId, amountPaise: inv.amountPaise, status: "created", createdBy: user.id });
  }
  return { keyId: env.RAZORPAY_KEY_ID, orderId, amountPaise: inv.amountPaise, title: inv.title };
}

/**
 * Settle a gateway payment (shared by Checkout callback and webhook). Checks the order exists, the
 * amount matches and the payment is captured; marks the invoice paid once.
 * Returns the invoice id when this call newly marked it paid.
 */
async function settle(orderId: string, payment: { id: string; amount: number; status: string; method?: string }, raw: Record<string, unknown>) {
  return systemDb.transaction(async (tx) => {
    const [p] = await tx.select().from(payments).where(eq(payments.orderId, orderId)).for("update");
    if (!p) return { ok: false as const, reason: "unknown order" };
    if (payment.amount !== p.amountPaise) return { ok: false as const, reason: "amount mismatch" };
    if (payment.status === "failed") {
      if (p.status === "created") await tx.update(payments).set({ status: "failed", paymentId: payment.id, raw }).where(eq(payments.id, p.id));
      return { ok: false as const, reason: "failed" };
    }
    if (payment.status !== "captured") return { ok: false as const, reason: `status ${payment.status}` };
    if (p.status === "captured") return { ok: true as const, newlyPaid: null };
    const now = new Date();
    await tx.update(payments).set({ status: "captured", paymentId: payment.id, method: payment.method ?? null, paidAt: now, raw }).where(eq(payments.id, p.id));
    const newly = await markPaid(tx, p.invoiceId, p.schoolId, now);
    // A second successful payment for an already-paid invoice is recorded for a refund by the office.
    return { ok: true as const, newlyPaid: newly ? p.invoiceId : null, duplicate: !newly };
  });
}

/** Checkout success callback from the parent's browser: verify signature, then confirm with Razorpay. */
export async function confirmCheckout(user: UserContext, i: { orderId: string; paymentId: string; signature: string }, api: RazorpayApi = razorpayApi) {
  if (!verifyCheckoutSignature(i.orderId, i.paymentId, i.signature)) throw new ServiceError("invalid", "Payment could not be verified.");
  const [p] = await systemDb.select().from(payments).where(eq(payments.orderId, i.orderId));
  if (!p) throw new ServiceError("not_found", "Payment not found.");
  const [inv] = await withUser(user, (tx) => tx.select({ id: feeInvoices.id }).from(feeInvoices).where(eq(feeInvoices.id, p.invoiceId)));
  if (!inv) throw new ServiceError("forbidden", "This payment is not for your child.");
  const pay = await api.fetchPayment(i.paymentId);
  if (pay.order_id !== i.orderId) throw new ServiceError("invalid", "Payment does not match the order.");
  const r = await settle(i.orderId, pay, { source: "checkout", payment: pay });
  if (!r.ok) throw new ServiceError("invalid", r.reason === "failed" ? "The payment failed. No money was taken; please try again." : "Payment is not complete yet. If money was taken, it will show here within a few minutes.");
  return { invoiceId: p.invoiceId, newlyPaid: r.newlyPaid };
}

/**
 * Razorpay webhook (payment.captured / payment.failed / order.paid). Verified by signature and
 * processed once per event id. Returns the invoice newly marked paid, if any.
 */
export async function handleRazorpayWebhook(rawBody: string, signature: string, eventId: string | null) {
  if (!verifyWebhookSignature(rawBody, signature)) return { status: 401 as const };
  const body = JSON.parse(rawBody) as { event: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; status: string; method?: string } } } };
  const id = eventId || `${body.event}:${body.payload?.payment?.entity?.id ?? ""}`;
  const fresh = await systemDb.insert(webhookEvents).values({ id, gateway: "razorpay" }).onConflictDoNothing().returning({ id: webhookEvents.id });
  if (!fresh.length) return { status: 200 as const, duplicate: true };
  const pay = body.payload?.payment?.entity;
  if (!pay?.order_id || !["payment.captured", "payment.failed", "order.paid"].includes(body.event)) return { status: 200 as const, ignored: true };
  try {
    const r = await settle(pay.order_id, pay, { source: "webhook", event: body.event, payment: pay });
    return { status: 200 as const, newlyPaid: r.ok ? r.newlyPaid : null, reason: r.ok ? undefined : r.reason };
  } catch (e) {
    await systemDb.delete(webhookEvents).where(eq(webhookEvents.id, id)); // let Razorpay retry
    throw e;
  }
}

/** Receipt PDF for a paid invoice (RLS: office, or the child's parent). */
export async function receiptPdf(user: UserContext, invoiceId: string) {
  return withUser(user, async (tx) => {
    const [r] = await tx
      .select({ inv: feeInvoices, firstName: students.firstName, lastName: students.lastName, admissionNo: students.admissionNo, grade: classes.grade, section: classes.section })
      .from(feeInvoices)
      .innerJoin(students, eq(students.id, feeInvoices.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .where(eq(feeInvoices.id, invoiceId));
    if (!r || r.inv.status !== "paid" || !r.inv.receiptNo) throw new ServiceError("not_found", "No receipt for this fee.");
    const [p] = await tx.select().from(payments).where(and(eq(payments.invoiceId, invoiceId), eq(payments.status, "captured"))).orderBy(asc(payments.paidAt)).limit(1);
    const [school] = await tx.select().from(schools).where(eq(schools.id, user.schoolId));
    const pdf = await renderReceipt({
      school: { name: school.name, trustName: school.trustName, address: school.address, phone: school.phone, email: school.email, motto: school.motto },
      receiptNo: r.inv.receiptNo,
      paidAt: r.inv.paidAt ?? new Date(),
      student: { name: `${r.firstName} ${r.lastName}`, className: className(r), admissionNo: r.admissionNo },
      fee: r.inv.title,
      amountPaise: r.inv.amountPaise,
      method: p?.gateway === "razorpay" ? `Online (${p.method ?? "Razorpay"})` : (p?.method ?? "office"),
      reference: p?.gateway === "razorpay" ? p.paymentId : (p?.note ?? null),
    });
    return { pdf, fileName: `receipt-${r.inv.receiptNo.replace(/\//g, "-")}.pdf` };
  });
}

/** One-tap reminders from the office for pending invoices (caller queues the alerts). */
export async function pendingInvoiceIds(user: UserContext, f: { classId?: string; overdueOnly?: boolean }) {
  const rows = await listInvoices(user, { classId: f.classId, status: f.overdueOnly ? "overdue" : "pending" });
  return rows.map((r) => r.id);
}

/** Daily job: remind parents 3 days before the due date, then weekly while overdue. */
export async function dueFeeReminders(db: DB) {
  const today = todayIST();
  const in3 = new Date(Date.parse(today) + 3 * 86400_000).toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 6.5 * 86400_000);
  const due = await db
    .select({ id: feeInvoices.id })
    .from(feeInvoices)
    .where(
      and(
        eq(feeInvoices.status, "pending"),
        or(
          and(eq(feeInvoices.dueDate, in3), isNull(feeInvoices.lastReminderAt)),
          and(lt(feeInvoices.dueDate, today), or(isNull(feeInvoices.lastReminderAt), lt(feeInvoices.lastReminderAt, weekAgo))),
        ),
      ),
    );
  if (!due.length) return { invoices: 0, created: 0 };
  const r = await feeReminderAlerts(db, due.map((d) => d.id), today);
  return { invoices: due.length, created: r.created };
}

