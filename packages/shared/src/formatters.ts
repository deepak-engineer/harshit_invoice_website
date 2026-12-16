/**
 * Money & Asia/Kolkata date formatters (integer paise only — zero float math).
 */

function groupIndianDigits(intStr: string): string {
  if (intStr.length <= 3) {
    return intStr;
  }
  const lastThree = intStr.slice(-3);
  const leading = intStr.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedLeading},${lastThree}`;
}

/**
 * Format integer paise into Indian Rupee display string without float arithmetic.
 * Example: 12345678 => "₹1,23,456.78", -505 => "-₹5.05"
 */
export function formatINR(paise: number | bigint, showPaise = true): string {
  const big = typeof paise === 'bigint' ? paise : BigInt(Math.trunc(paise));
  const negative = big < 0n;
  const abs = negative ? -big : big;
  const rupees = abs / 100n;
  const remPaise = abs % 100n;

  const formattedRupees = groupIndianDigits(rupees.toString());
  const prefix = negative ? '-₹' : '₹';

  if (!showPaise && remPaise === 0n) {
    return `${prefix}${formattedRupees}`;
  }

  return `${prefix}${formattedRupees}.${remPaise.toString().padStart(2, '0')}`;
}

/**
 * Exact decimal string to integer paise converter (max 2 decimal digits, no floating-point inaccuracy).
 */
export function paiseFromRupeesString(value: string): number {
  const trimmed = value.trim();
  const match = trimmed.match(/^(-)?(\d+)(?:\.(\d{1,2}))?$/);
  if (!match || match[2] === undefined) {
    throw new Error(`Invalid rupee amount format: "${value}"`);
  }
  const sign = match[1] ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const frac = (match[3] ?? '').padEnd(2, '0');
  const paise = whole * 100 + Number.parseInt(frac, 10);
  return sign * paise;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

/**
 * Convert an instant (Date or ISO-8601 UTC string) into business date YYYY-MM-DD in Asia/Kolkata.
 */
export function toIstDate(instant: Date | string = new Date()): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date instant: ${String(instant)}`);
  }
  return IST_DATE_FORMATTER.format(date);
}

/**
 * Current YYYY-MM business month in Asia/Kolkata.
 */
export function getCurrentIstMonth(instant: Date | string = new Date()): string {
  return toIstDate(instant).slice(0, 7);
}

/**
 * Format an instant into human-readable Asia/Kolkata date+time string.
 */
export function formatIstDateTime(instant: Date | string): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date instant: ${String(instant)}`);
  }
  return IST_DATETIME_FORMATTER.format(date);
}
