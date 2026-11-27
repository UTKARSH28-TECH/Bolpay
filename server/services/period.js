// Calendar periods as "YYYY-MM-DD" strings in the shop's own calendar.
export const MAX_PERIOD_DAYS = 366;

export const isDate = (t) => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export function daysIn(from, to) {
  return Array.from({ length: daysBetween(from, to) }, (_, i) => addDays(from, i));
}

/** { from, to, label } for a named range or custom dates, or { error }. */
export function resolvePeriod({ range = "7d", from, to }, today) {
  const named = {
    today: [today, today, "today"],
    yesterday: [addDays(today, -1), addDays(today, -1), "yesterday"],
    "7d": [addDays(today, -6), today, "the last 7 days"],
    "30d": [addDays(today, -29), today, "the last 30 days"],
    // Weeks start on Monday.
    week: [addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)), today, "this week"],
    month: [`${today.slice(0, 8)}01`, today, "this month"],
    lastmonth: [`${addDays(`${today.slice(0, 8)}01`, -1).slice(0, 8)}01`, addDays(`${today.slice(0, 8)}01`, -1), "last month"]
  };
  if (range !== "custom") {
    if (!Object.hasOwn(named, range)) return { error: "Unknown period." };
    const [start, end, label] = named[range];
    return { from: start, to: end, label };
  }
  if (!isDate(from) || !isDate(to)) return { error: "Choose both dates." };
  if (from > to) return { error: "The end date is before the start date." };
  if (daysBetween(from, to) > MAX_PERIOD_DAYS) return { error: `Choose at most ${MAX_PERIOD_DAYS} days.` };
  return { from, to, label: from === to ? from : `${from} to ${to}` };
}
