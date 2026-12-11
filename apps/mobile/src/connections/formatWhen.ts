/**
 * A `yyyy-MM-dd` as the person reads a date. Built from its parts: `new Date("2026-12-11")` is
 * midnight UTC, which is still the 10th for anyone west of Greenwich.
 */
export function formatDay(day: string, language: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return day;
  return new Date(year, month - 1, date).toLocaleDateString(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** A moment the server sent, in the phone's own time zone. A value that is no date comes back as it was. */
export function formatInstant(iso: string, language: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return iso;
  return instant.toLocaleString(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
