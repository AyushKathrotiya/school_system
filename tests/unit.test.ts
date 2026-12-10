import { describe, expect, it } from "vitest";
import { parseIdentifier } from "@/lib/auth/identifier";
import { generateTempPassword, hashPassword, isStrongEnough, verifyPassword } from "@/lib/auth/password";
import { isSunday, todayIST } from "@/lib/dates";

describe("login identifier", () => {
  it("normalises Indian mobile numbers", () => {
    expect(parseIdentifier("+91 98000 00001")).toEqual({ phone: "9800000001" });
    expect(parseIdentifier("09800000001")).toEqual({ phone: "9800000001" });
    expect(parseIdentifier("9800000001")).toEqual({ phone: "9800000001" });
  });
  it("lower-cases emails and rejects junk", () => {
    expect(parseIdentifier(" Admin@PGVora.test ")).toEqual({ email: "admin@pgvora.test" });
    expect(parseIdentifier("12345")).toBeNull();
    expect(parseIdentifier("1800000000")).toBeNull(); // Indian mobiles start with 6-9
  });
});

describe("passwords", () => {
  it("hashes and verifies", async () => {
    const h = await hashPassword("Meena2027");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("Meena2027", h)).toBe(true);
    expect(await verifyPassword("meena2027", h)).toBe(false);
  });
  it("enforces the strength rule and makes valid temp passwords", () => {
    expect(isStrongEnough("short1")).toBe(false);
    expect(isStrongEnough("onlyletters")).toBe(false);
    expect(isStrongEnough("letters123")).toBe(true);
    for (let i = 0; i < 20; i++) expect(isStrongEnough(generateTempPassword())).toBe(true);
  });
});

describe("dates (India time)", () => {
  it("uses IST for 'today'", () => {
    // 20:00 UTC on 9 Dec is 01:30 on 10 Dec in India
    expect(todayIST(new Date("2026-12-09T20:00:00Z"))).toBe("2026-12-10");
  });
  it("detects Sundays", () => {
    expect(isSunday("2026-12-13")).toBe(true);
    expect(isSunday("2026-12-14")).toBe(false);
  });
});
