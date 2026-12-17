// Shared overlap math for closed booking windows.
//
// Two kinds of block exist:
//  - one-date blocks (schedule_exceptions): a specific calendar day, optionally
//    limited to a time range; a null start/end covers the whole day.
//  - weekly repeating blocks (workspace_recurring_blocks): the same hours every
//    week on the selected weekdays, e.g. a 11:00-20:00 work schedule.
//
// Both are reduced to minute-of-day ranges so slot generation and the booking
// validation check use exactly the same rule.

export type RecurringBlockRow = {
  id?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  label: string;
  active: boolean;
};

export type DateBlockRow = {
  start_time: string | null;
  end_time: string | null;
};

/**
 * Open hours the owner set for one specific date, e.g. holiday hours.
 *
 * When a date has any of these, they replace that day's weekly booking hours
 * and the weekly repeating blocks no longer apply to it, so a work schedule
 * cannot silently close a window the owner just opened.
 */
export type SpecialHoursRow = {
  id?: string;
  date: string;
  start_time: string;
  end_time: string;
  label: string;
  active: boolean;
};

/** A special-hours row as stored, so it always carries its own id. */
export type StoredSpecialHours = SpecialHoursRow & { id: string };

export type BlockedRange = { start: number; end: number };

/** Identical hours stored once per weekday, collapsed back into one visible block. */
export type RecurringBlockGroup = {
  key: string;
  start: string;
  end: string;
  label: string;
  days: number[];
  ids: string[];
};

/** A block as stored: one row per weekday, so it always carries its own id. */
export type StoredRecurringBlock = RecurringBlockRow & { id: string };

export function groupRecurringBlocks(rows: StoredRecurringBlock[]): RecurringBlockGroup[] {
  const map = new Map<string, RecurringBlockGroup>();
  for (const row of rows) {
    const start = row.start_time.slice(0, 5);
    const end = row.end_time.slice(0, 5);
    const key = `${start}-${end}-${row.label}`;
    const existing = map.get(key);
    if (existing) {
      existing.days.push(row.day_of_week);
      existing.ids.push(row.id);
    } else {
      map.set(key, { key, start, end, label: row.label, days: [row.day_of_week], ids: [row.id] });
    }
  }
  return [...map.values()]
    .map((group) => ({ ...group, days: [...new Set(group.days)].sort((a, b) => a - b) }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export const MINUTES_IN_DAY = 24 * 60;

/** "HH:MM" or "HH:MM:SS" -> minutes after midnight. */
export function timeToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** Ranges closed every week on the given weekday (0 = Sunday). */
export function recurringBlockedRanges(
  rows: RecurringBlockRow[],
  dayOfWeek: number,
): BlockedRange[] {
  return rows
    .filter((row) => row.active && row.day_of_week === dayOfWeek)
    .map((row) => ({
      start: timeToMinutes(row.start_time),
      end: timeToMinutes(row.end_time),
    }));
}

/** Ranges closed on one specific date. A null bound covers the whole day. */
export function dateBlockedRanges(rows: DateBlockRow[]): BlockedRange[] {
  return rows.map((row) => ({
    start: row.start_time ? timeToMinutes(row.start_time) : 0,
    end: row.end_time ? timeToMinutes(row.end_time) : MINUTES_IN_DAY,
  }));
}

/** Open windows for one date, ignoring inactive rows. */
export function specialHoursWindows(rows: SpecialHoursRow[]): BlockedRange[] {
  return rows
    .filter((row) => row.active)
    .map((row) => ({
      start: timeToMinutes(row.start_time),
      end: timeToMinutes(row.end_time),
    }));
}

/** True when the whole slot sits inside one open window. */
export function isInsideOpenWindow(
  slotStartMin: number,
  slotEndMin: number,
  windows: BlockedRange[],
): boolean {
  return windows.some((window) => window.start <= slotStartMin && slotEndMin <= window.end);
}

/**
 * True when a slot overlapping the range at any point is closed. A slot that
 * ends exactly when the block starts is allowed.
 */
export function isOverlappingBlocked(
  slotStartMin: number,
  slotEndMin: number,
  ranges: BlockedRange[],
): boolean {
  return ranges.some((range) => range.start < slotEndMin && range.end > slotStartMin);
}

/**
 * Minute-of-day start times for one provider's day.
 *
 * Slots step by the service duration, but when a step lands inside a closed
 * window the grid resumes at the moment that window ends. Without the resume,
 * a fixed stride from the day's start can walk straight past every hour after
 * a work schedule and offer nothing in the evening.
 */
export function generateSlotMinutes(
  dayStartMin: number,
  dayEndMin: number,
  durationMin: number,
  ranges: BlockedRange[],
): number[] {
  const out: number[] = [];
  let cursor = dayStartMin;
  while (cursor + durationMin <= dayEndMin) {
    const overlapping = ranges.filter((r) => r.start < cursor + durationMin && r.end > cursor);
    if (overlapping.length) {
      cursor = Math.max(cursor + durationMin, ...overlapping.map((r) => r.end));
      continue;
    }
    out.push(cursor);
    cursor += durationMin;
  }
  return out;
}
