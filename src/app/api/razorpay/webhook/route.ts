/** Razorpay webhook: signature-checked, processed once per event (see services/fees.ts). */
import { handleRazorpayWebhook } from "@/lib/services/fees";
import { enqueue } from "@/lib/queue";
import { env } from "@/lib/env";

export async function POST(req: Request) {
  if (!env.FEES_ENABLED) return new Response("Not found", { status: 404 }); // fees on hold (D-025)
  const raw = await req.text();
  const r = await handleRazorpayWebhook(raw, req.headers.get("x-razorpay-signature") ?? "", req.headers.get("x-razorpay-event-id"));
  if (r.status === 401) return new Response("Bad signature", { status: 401 });
  if ("newlyPaid" in r && r.newlyPaid) await enqueue("alerts.fee_paid", { invoiceId: r.newlyPaid }, `feepaid-${r.newlyPaid}`);
  return Response.json({ ok: true });
}
