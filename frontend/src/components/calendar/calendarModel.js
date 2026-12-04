/**
 * Academic calendar rules, as plain JavaScript (tested on their own). Dates are calendar days ("YYYY-MM-DD") with no
 * time and no timezone conversion: CampusCore publishes the academic calendar as dates. "Today" is decided in the
 * institution's timezone (GET /sis/calendar/meta), never from the browser's own zone.
 */

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** CampusCore's calendar categories (CalendarCategory), with the filter label and tone each is drawn with. */
export const CALENDAR_FILTERS = [
  { id: 'all', label: 'All categories', tone: 'primary' },
  { id: 'ACADEMIC', label: 'Academic', tone: 'primary' },
  { id: 'DEADLINE', label: 'Deadlines', tone: 'warning' },
  { id: 'EXAM', label: 'Examinations', tone: 'danger' },
  { id: 'HOLIDAY', label: 'Holidays & recess', tone: 'success' },
  { id: 'EVENT', label: 'Campus events', tone: 'purple' },
];
export const categoryOf = (key) => CALENDAR_FILTERS.find((filter) => filter.id === key && key !== 'all') ?? { id: key ?? 'OTHER', label: 'Other', tone: 'primary' };

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (year, month, day) => {
  const d = new Date(Date.UTC(year, month, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const dayOnly = (value) => (value ? String(value).slice(0, 10) : null);

/** Today's date ("YYYY-MM-DD") in `timeZone` (the browser's zone only when none is known). */
export function todayIn(timeZone, now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return isoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }
}

/** { year, month } (month 0–11) of a "YYYY-MM-DD" date. */
export const monthOf = (date) => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) - 1 });
export const shiftMonth = ({ year, month }, by) => {
  const d = new Date(Date.UTC(year, month + by, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
};
export const sameMonth = (a, b) => a.year === b.year && a.month === b.month;

/** The month grid: whole weeks (Sunday first), with the neighbouring months' days, each with its real date. */
export function monthCells({ year, month }) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const total = first + days > 35 ? 42 : 35;
  return Array.from({ length: total }, (_, index) => {
    const date = isoDate(year, month, index - first + 1);
    return { date, day: Number(date.slice(8, 10)), inMonth: index >= first && index < first + days };
  });
}

/** An event covers every day from its start to its end (inclusive). */
export const coversDate = (event, date) => {
  const start = dayOnly(event.date);
  const end = dayOnly(event.endDate) ?? start;
  return Boolean(start) && start <= date && date <= end;
};
export const eventsOnDate = (events, date) => events.filter((event) => coversDate(event, date)).sort(byStart);

/** Events that touch the month (a multi-day event that started in the previous month is included), by start date. */
export function eventsInMonth(events, view) {
  const first = isoDate(view.year, view.month, 1);
  const last = isoDate(view.year, view.month + 1, 0);
  return events.filter((event) => {
    const start = dayOnly(event.date);
    const end = dayOnly(event.endDate) ?? start;
    return start && start <= last && end >= first;
  }).sort(byStart);
}
function byStart(a, b) {
  return String(a.date).localeCompare(String(b.date)) || String(a.title).localeCompare(String(b.title));
}

/** The first event starting after `date` (to offer a jump from an empty month). */
export const nextEventAfter = (events, date) => [...events].filter((event) => dayOnly(event.date) > date).sort(byStart)[0] ?? null;

const fmt = (date, options) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
/** "Mon, Dec 7" or "Mon, Dec 7 – Fri, Dec 11" (a range in one line). */
export function formatEventDates(event, { long = false } = {}) {
  const start = dayOnly(event.date);
  const end = dayOnly(event.endDate);
  const options = long ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' };
  return end && end !== start ? `${fmt(start, options)} – ${fmt(end, options)}` : fmt(start, options);
}
export const formatDayLong = (date) => fmt(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
