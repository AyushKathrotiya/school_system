import { describe, expect, it } from "vitest";
import { parseIdentifier } from "@/lib/auth/identifier";
import { formatSetupCode, generateSetupCode, hashPassword, isStrongEnough, verifyPassword } from "@/lib/auth/password";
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
  it("keeps the password rule easy but blocks the obvious ones", () => {
    expect(isStrongEnough("rose12")).toBe(true);
    expect(isStrongEnough("mango")).toBe(false); // under 6
    expect(isStrongEnough("onlyletters")).toBe(true); // letters only is fine
    expect(isStrongEnough("123456")).toBe(false);
    expect(isStrongEnough("password")).toBe(false);
    expect(isStrongEnough("111111")).toBe(false);
    expect(isStrongEnough("School@123")).toBe(true);
    expect(isStrongEnough("9800000011", { phone: "9800000011" })).toBe(false);
    expect(isStrongEnough("raj9800000011", { phone: "9800000011" })).toBe(false);
  });
  it("makes 6-digit setup codes", () => {
    for (let i = 0; i < 50; i++) expect(generateSetupCode()).toMatch(/^\d{6}$/);
    expect(formatSetupCode("482913")).toBe("482 913");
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
