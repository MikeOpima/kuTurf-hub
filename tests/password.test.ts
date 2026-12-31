import { scryptSync } from "node:crypto";
import { expect, test } from "vitest";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";

test("accepts the right password and refuses anything else", async () => {
  const stored = await hashPassword("correct horse");
  expect(await verifyPassword("correct horse", stored)).toBe(true);
  expect(await verifyPassword("wrong horse", stored)).toBe(false);
  expect(await verifyPassword("correct horse", null)).toBe(false);
  expect(await verifyPassword("correct horse", "x")).toBe(false);
});

test("still accepts a password saved with a different cost", async () => {
  const salt = Buffer.alloc(16, 7);
  const key = scryptSync("correct horse", salt, 32, { N: 2 ** 14, r: 8, p: 5 });
  const stored = ["scrypt", 2 ** 14, 8, 5, salt.toString("base64"), key.toString("base64")].join("$");
  expect(await verifyPassword("correct horse", stored)).toBe(true);
  expect(await verifyPassword("wrong horse", stored)).toBe(false);
});
