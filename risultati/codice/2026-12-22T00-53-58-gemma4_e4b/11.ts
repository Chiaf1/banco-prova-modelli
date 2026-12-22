/**
 * Helper function to parse and validate the date string.
 * Throws RangeError if the format is incorrect, the date is invalid, or outside the allowed range.
 * @param dateStr The date string in "AAAA-MM-GG" format.
 * @returns A Date object representing the date at UTC midnight.
 */
function parseDate(dateStr: string): Date {
  const parts = dateStr.split('-');
  if (parts.length !== 3) {
    throw new RangeError("Date must be in 'AAAA-MM-GG' format.");
  }

  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1; // 0-indexed month
  const day = parseInt(parts[2], 10);

  // Check if the parsed components are valid numbers
  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    throw new RangeError("Date components must be valid numbers.");
  }

  // Check range constraints
  const MIN_YEAR = 1990;
  const MAX_YEAR = 2199;
  if (year < MIN_YEAR || year > MAX_YEAR) {
    throw new RangeError(`Year must be between ${MIN_YEAR} and ${MAX_YEAR}.`);
  }

  // Create a date object using UTC to ensure timezone independence
  const date = new Date(Date.UTC(year, month, day));

  // Validate if the date object created matches the input components (checks for invalid dates like Feb 30)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) {
    throw new RangeError("Invalid date provided.");
  }

  return date;
}

/**
 * Calculates the date of Easter Sunday for a given year using the Gaussian algorithm.
 * @param year The year.
 * @returns A Date object representing Easter Sunday at UTC midnight.
 */
function calculateEaster(year: number): Date {
  // Gaussian algorithm for Easter
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;

  const easterMonth = 3;
  const easterDay = 22 + h + l;

  return new Date(Date.UTC(year, easterMonth - 1, easterDay));
}

/**
 * Checks if a given date is a national holiday in Italy.
 * @param date The date to check (must be a Date object).
 * @returns True if it is a holiday, false otherwise.
 */
function isHoliday(date: Date): boolean {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth(); // 0 = January, 11 = December
  const day = date.getUTCDate();

  // 1. Fixed Gregorian Holidays
  const fixedHolidays: [number, number][] = [
    [0, 31], // Jan 1
    [0, 6],  // Jan 6
    [3, 25], // Apr 25
    [4, 1],  // May 1
    [7, 15], // Aug 15
    [10, 1], // Nov 1
    [11, 8], // Dec 8
    [11, 25], // Dec 25
    [11, 26], // Dec 26
  ];

  if (fixedHolidays.some(([m, d]) => m === month && d === day)) {
    return true;
  }

  // 2. Variable Holidays (Easter related)
  const easterDate = calculateEaster(year);
  const easterDayOfWeek = easterDate.getUTCDay(); // 0 = Sunday
  const easterMonth = easterDate.getUTCMonth();
  const easterDay = easterDate.getUTCDate();

  // Pasqua (Easter Sunday)
  if (easterMonth === month && easterDay === day && easterDayOfWeek === 0) {
    return true;
  }

  // Lunedì dell'Angelo (Easter Monday)
  const easterMonday = new Date(Date.UTC(year, easterMonth, easterDay + 1));
  if (easterMonday.getUTCMonth() === month && easterMonday.getUTCDate() === day) {
    return true;
  }

  // 3. Specific Rules
  // June 2 (Festa della Repubblica)
  // Excluded if year is between 1990 and 2000 inclusive
  if (month === 5 && day === 2) {
    if (year >= 1990 && year <= 2000) {
      return false; // Not a holiday in these years
    }
    return true; // Holiday otherwise
  }

  // October 4 (Only from 2026 onwards)
  if (month === 9 && day === 4) {
    return year >= 2026;
  }

  return false;
}

/**
 * Counts the number of working days between two dates (inclusive).
 * A working day is Mon-Fri and not a national holiday.
 *
 * @param da The start date string ("AAAA-MM-GG").
 * @param a The end date string ("AAAA-MM-GG").
 * @returns The count of working days, signed based on the input order.
 * @throws RangeError if dates are invalid or out of range.
 */
export function giorniLavorativi(da: string, a: string): number {
  const startDate = parseDate(da);
  const endDate = parseDate(a);

  // Determine direction and absolute range
  const isReversed = startDate.getTime() > endDate.getTime();
  
  let start = isReversed ? endDate : startDate;
  let end = isReversed ? startDate : endDate;

  let count = 0;
  let currentDate = new Date(start.getTime());

  // Iterate day by day
  while (currentDate.getTime() <= end.getTime()) {
    const dayOfWeek = currentDate.getUTCDay(); // 0 = Sunday, 6 = Saturday

    // 1. Check for Weekend (Sat=6, Sun=0)
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
      continue;
    }

    // 2. Check for Holiday
    if (isHoliday(currentDate)) {
      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
      continue;
    }

    // 3. Working Day
    count++;
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  // Apply sign based on original input order
  return isReversed ? -count : count;
}
