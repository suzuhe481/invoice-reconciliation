import { describe, expect, it } from "vitest";
import { formatCents, parseCents } from "@/lib/reconcile/money";

describe("parseCents", () => {
  it.each([
    ["24.00", 2400],
    ["20.00", 2000],
    ["100.00", 10000],
    ["24", 2400],
    ["24.5", 2450],
    ["24.", 2400],
    ["0.07", 7],
    ["$1,234.56", 123456],
    [" 75.00 ", 7500],
    ["0.29", 29], // 0.29 * 100 is 28.999... in floating point
    ["1.15", 115], // 1.15 * 100 is 114.999... in floating point
  ])("%j -> %i", (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it.each(["", "abc", "24.005", "-5.00", "12abc", "1,23.00", ".50", "1e3", "24,00"])(
    "%j is not a valid amount",
    (text) => {
      expect(parseCents(text)).toBeNull();
    },
  );
});

describe("formatCents", () => {
  it.each([
    [2400, "24.00"],
    [7, "0.07"],
    [-240, "-2.40"],
    [0, "0.00"],
  ])("%i -> %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });
});
