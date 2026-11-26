// "Today" means today in the shop's own time zone (default Asia/Kolkata), NOT the UTC date.
// Without this, a sale made at 00:30 IST would be counted on the previous UTC day.

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/** Throws a RangeError if `timeZone` is not a valid IANA zone name. */
export function assertValidTimeZone(timeZone) {
  new Intl.DateTimeFormat("en-US", { timeZone });
}

/** "YYYY-MM-DD" of `now` in the given time zone. */
export function getBusinessDate(now, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Milliseconds the zone's wall clock is ahead of UTC at a given instant.
function zoneOffsetMs(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value])
  );
  const wallAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

// The UTC instant at which "YYYY-MM-DD 00:00" happens in the zone.
function startOfLocalDay(dateStr, timeZone) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const wallMidnightAsUtc = Date.UTC(y, m - 1, d);
  let instant = wallMidnightAsUtc - zoneOffsetMs(new Date(wallMidnightAsUtc), timeZone);
  instant = wallMidnightAsUtc - zoneOffsetMs(new Date(instant), timeZone); // re-check across DST changes
  return new Date(instant);
}

/** [start, end) UTC instants covering the whole local day `dateStr`. */
export function localDayRange(dateStr, timeZone) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const nextDate = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return { start: startOfLocalDay(dateStr, timeZone), end: startOfLocalDay(nextDate, timeZone) };
}
