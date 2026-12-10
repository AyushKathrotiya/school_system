/** Fee receipt PDF (made on demand from the paid invoice; nothing to store). */
import { fit, GREEN, INK, inr, letterhead, LINE, MUTED, newDoc, type School } from "./common";

export type ReceiptInput = {
  school: School;
  receiptNo: string;
  paidAt: Date;
  student: { name: string; className: string; admissionNo: string };
  fee: string;
  amountPaise: number;
  method: string;
  reference: string | null;
};

export async function renderReceipt(i: ReceiptInput): Promise<Uint8Array> {
  const { doc, fonts } = await newDoc(`Receipt ${i.receiptNo}`);
  const page = doc.addPage([595.28, 420.94]); // A5 landscape
  const { width } = page.getSize();
  let y = await letterhead(doc, page, i.school, fonts);
  y -= 22;
  page.drawText("FEE RECEIPT", { x: 40, y, size: 14, font: fonts.bold, color: INK });
  page.drawText(`No. ${i.receiptNo}`, { x: width - 40 - fonts.bold.widthOfTextAtSize(`No. ${i.receiptNo}`, 11), y, size: 11, font: fonts.bold, color: INK });
  y -= 28;
  const date = i.paidAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const rows: [string, string][] = [
    ["Date", date],
    ["Student", i.student.name],
    ["Class", i.student.className],
    ["Admission No.", i.student.admissionNo],
    ["Towards", i.fee],
    ["Paid by", i.method + (i.reference ? ` (ref. ${i.reference})` : "")],
  ];
  for (const [k, v] of rows) {
    page.drawText(`${k}:`, { x: 40, y, size: 10, font: fonts.reg, color: MUTED });
    page.drawText(fit(v, fonts.bold, 10, width - 180), { x: 140, y, size: 10, font: fonts.bold, color: INK });
    y -= 17;
  }
  y -= 8;
  page.drawLine({ start: { x: 40, y: y + 10 }, end: { x: width - 40, y: y + 10 }, thickness: 0.6, color: LINE });
  page.drawText("Amount received", { x: 40, y: y - 8, size: 11, font: fonts.reg, color: MUTED });
  page.drawText(inr(i.amountPaise), { x: 160, y: y - 10, size: 16, font: fonts.bold, color: GREEN });
  page.drawText("Computer-generated receipt; no signature needed.", { x: 40, y: 30, size: 7.5, font: fonts.reg, color: MUTED });
  return doc.save();
}
