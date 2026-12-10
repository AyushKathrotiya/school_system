/** Shared PDF helpers (pdf-lib, standard fonts: English text only; see D-021). */
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

export const NAVY = rgb(0x23 / 255, 0x4e / 255, 0x9a / 255);
export const INK = rgb(0x1e / 255, 0x24 / 255, 0x33 / 255);
export const MUTED = rgb(0x6b / 255, 0x73 / 255, 0x85 / 255);
export const LINE = rgb(0.82, 0.85, 0.9);
export const RED = rgb(0xe5 / 255, 0x48 / 255, 0x4d / 255);
export const GREEN = rgb(0x1f / 255, 0x9d / 255, 0x5c / 255);

let logo: Promise<Buffer> | null = null;
/** The school emblem, shrunk once so each PDF stays small. */
export function logoPng() {
  logo ??= readFile(path.join(process.cwd(), "public/logo-emblem.png")).then((b) => sharp(b).resize({ width: 220 }).png().toBuffer());
  return logo;
}

export type School = { name: string; trustName: string | null; address: string | null; phone: string | null; email: string | null; motto: string | null };

/** Standard letterhead: emblem, school name, trust, address. Returns the y below it. */
export async function letterhead(doc: PDFDocument, page: PDFPage, school: School, fonts: { bold: PDFFont; reg: PDFFont }): Promise<number> {
  const { width, height } = page.getSize();
  const img = await doc.embedPng(await logoPng());
  const h = 62;
  const w = (img.width / img.height) * h;
  page.drawImage(img, { x: 40, y: height - 40 - h, width: w, height: h });
  const x = 40 + w + 14;
  page.drawText(school.name, { x, y: height - 58, size: 17, font: fonts.bold, color: NAVY });
  if (school.trustName) page.drawText(`Run by ${school.trustName}`, { x, y: height - 74, size: 9, font: fonts.reg, color: MUTED });
  const contact = [school.address, school.phone, school.email].filter(Boolean).join("  ·  ");
  if (contact) page.drawText(fit(contact, fonts.reg, 8.5, width - x - 40), { x, y: height - 88, size: 8.5, font: fonts.reg, color: MUTED });
  const y = height - 40 - h - 10;
  page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 1.2, color: NAVY });
  return y - 8;
}

export async function newDoc(title: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(latin(title));
  doc.setProducer("PGV School System");
  const bold = latinOnly(await doc.embedFont(StandardFonts.HelveticaBold));
  const reg = latinOnly(await doc.embedFont(StandardFonts.Helvetica));
  return { doc, fonts: { bold, reg } };
}

/** Every string drawn or measured with these fonts goes through latin(), so drawing never throws. */
function latinOnly(font: PDFFont) {
  const encode = font.encodeText.bind(font);
  const width = font.widthOfTextAtSize.bind(font);
  font.encodeText = (t: string) => encode(latin(t));
  font.widthOfTextAtSize = (t: string, size: number) => width(latin(t), size);
  return font;
}

/** Standard fonts only cover Latin text: map common punctuation, drop accents, replace the rest. */
export function latin(s: string) {
  return s
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u20B9/g, "Rs.")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

export function fit(text: string, font: PDFFont, size: number, max: number) {
  let t = latin(text);
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  while (t.length > 1 && font.widthOfTextAtSize(t + "…", size) > max) t = t.slice(0, -1);
  return t + "...";
}

export const inr = (paise: number) => "Rs. " + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
