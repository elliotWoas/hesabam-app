const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function formatNumberFa(value: number): string {
  if (!Number.isFinite(value)) return "۰";
  return new Intl.NumberFormat("fa-IR").format(Math.trunc(value));
}

export function formatToman(amount: number): string {
  return `${formatNumberFa(amount)} تومان`;
}

export function formatSignedToman(amount: number, sign: "+" | "-" | ""): string {
  const abs = formatNumberFa(Math.abs(amount));
  if (sign === "-") return `−${abs} تومان`;
  if (sign === "+") return `+${abs} تومان`;
  return `${abs} تومان`;
}

export function formatDateFa(
  dateInput: Date | string,
  timeZone = "Asia/Tehran"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "تاریخ نامشخص";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function formatDateShortFa(
  dateInput: Date | string,
  timeZone = "Asia/Tehran"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns YYYY-MM-DD in the specified timezone (default Asia/Tehran).
 */
export function getZonedDateString(
  date = new Date(),
  timeZone = "Asia/Tehran"
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Converts a date-only string (YYYY-MM-DD) or ISO datetime into a canonical UTC Date.
 * Date-only strings are anchored at 12:00:00Z so timezone conversions around Tehran (+03:30)
 * never drift across calendar days.
 */
export function parseCanonicalDate(input: string): Date | null {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T12:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}
