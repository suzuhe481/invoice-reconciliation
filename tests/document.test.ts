import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectMediaType, sha256 } from "@/lib/extract/document";

describe("detectMediaType", () => {
  it("reads the type from the file's bytes", () => {
    expect(detectMediaType(readFileSync("task/invoices/images/clean.png"))).toBe("image/png");
    expect(detectMediaType(readFileSync("fixtures/invoices/clean-pdf.pdf"))).toBe("application/pdf");
    expect(detectMediaType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });

  it("returns null for anything else (unreadable)", () => {
    expect(detectMediaType(Buffer.from("not an invoice"))).toBeNull();
    expect(detectMediaType(new Uint8Array())).toBeNull();
  });
});

describe("sha256", () => {
  it("is the hex digest of the bytes", () => {
    expect(sha256(Buffer.from("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
