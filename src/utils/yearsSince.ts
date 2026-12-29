const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Full years from the first day of a `YYYY-MM` month to `now`, in local time. */
export function yearsSince(since: string, now: Date = new Date()): number {
  const match = MONTH.exec(since);
  if (!match) {
    throw new Error(`Expected YYYY-MM, got "${since}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const beforeAnniversary = now.getMonth() + 1 < month;
  return now.getFullYear() - year - (beforeAnniversary ? 1 : 0);
}
