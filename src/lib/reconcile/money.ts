// Money rule: every amount is integer USD cents.
//
// Document amounts such as "24.00" are turned into cents by string handling:
// split on the decimal point, pad the fraction to two digits, join the digits
// and read them as an integer. Floating-point maths is never used, so there is
// nothing to round. Text that is not a plain non-negative amount with at most
// two decimal places (for example "24.005", "-5", "12abc") gives null, and the
// caller treats it as an invalid extraction instead of guessing.

const AMOUNT = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{0,2}))?$/;

/** "24.00" -> 2400, "$1,234.5" -> 123450, "24" -> 2400; null when not a valid amount. */
export function parseCents(text: string): number | null {
  const cleaned = text.trim().replace(/^\$\s*/, "");
  const match = AMOUNT.exec(cleaned);
  if (!match) return null;
  const whole = match[1].replace(/,/g, "");
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = Number.parseInt(whole + fraction, 10);
  return Number.isSafeInteger(cents) ? cents : null;
}

/** 2400 -> "24.00", -240 -> "-2.40". For display; integer maths only. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${fraction}`;
}
