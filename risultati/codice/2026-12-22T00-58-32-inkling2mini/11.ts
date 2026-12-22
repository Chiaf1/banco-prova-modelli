function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  const days = [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[m - 1];
}

interface DateParts {
  y: number;
  m: number;
  d: number;
}

function parseDate(s: string): DateParts {
  if (typeof s !== "string") throw new RangeError("data non valida");
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) throw new RangeError("data non valida");
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1990 || y > 2199) throw new RangeError("data fuori intervallo");
  if (m < 1 || m > 12) throw new RangeError("data non valida");
  if (d < 1 || d > daysInMonth(y, m)) throw new RangeError("data non valida");
  return { y, m, d };
}

function easterSunday(y: number): { m: number; d: number } {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const dd = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - dd - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { m: month, d: day };
}

function isHoliday(y: number, m: number, d: number): boolean {
  if (
    (m === 1 && d === 1) ||
    (m === 1 && d === 6) ||
    (m === 4 && d === 25) ||
    (m === 5 && d === 1) ||
    (m === 8 && d === 15) ||
    (m === 11 && d === 1) ||
    (m === 12 && d === 8) ||
    (m === 12 && d === 25) ||
    (m === 12 && d === 26)
  ) {
    return true;
  }
  const easter = easterSunday(y);
  if (m === easter.m && d === easter.d + 1) return true;
  if (m === 6 && d === 2 && y > 2000) return true;
  if (m === 10 && d === 4 && y >= 2026) return true;
  return false;
}

function weekday(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function cmp(a: DateParts, b: DateParts): number {
  return a.y - b.y || a.m - b.m || a.d - b.d;
}

export function giorniLavorativi(da: string, a: string): number {
  const start = parseDate(da);
  const end = parseDate(a);
  if (cmp(start, end) > 0) return -giorniLavorativi(a, da);
  let count = 0;
  let y = start.y;
  let m = start.m;
  let d = start.d;
  while (cmp({ y, m, d }, end) <= 0) {
    const wd = weekday(y, m, d);
    if (wd >= 1 && wd <= 5 && !isHoliday(y, m, d)) count++;
    d++;
    if (d > daysInMonth(y, m)) {
      d = 1;
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return count;
}
