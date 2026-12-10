/**
 * Normalise what the user typed in the login box.
 * "+91 98000 00001", "098000 00001", "9800000001" -> { phone: "9800000001" }
 * "Admin@PGVora.test" -> { email: "admin@pgvora.test" }
 */
export function parseIdentifier(raw: string): { phone: string } | { email: string } | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { email: v.toLowerCase() } : null;
  let digits = v.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? { phone: digits } : null;
}
