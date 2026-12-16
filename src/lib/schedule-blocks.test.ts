import { describe, expect, it } from "vitest";

import {
  dateBlockedRanges,
  generateSlotMinutes,
  isOverlappingBlocked,
  recurringBlockedRanges,
  timeToMinutes,
  type RecurringBlockRow,
} from "./schedule-blocks";

const workBlock = (day: number, start: string, end: string, active = true): RecurringBlockRow => ({
  day_of_week: day,
  start_time: start,
  end_time: end,
  label: "Work",
  active,
});

describe("timeToMinutes", () => {
  it("reads HH:MM and HH:MM:SS", () => {
    expect(timeToMinutes("11:00")).toBe(660);
    expect(timeToMinutes("20:00:00")).toBe(1200);
  });
});

describe("recurringBlockedRanges", () => {
  it("keeps only active blocks for the requested weekday", () => {
    const rows = [workBlock(1, "11:00", "20:00"), workBlock(2, "11:00", "20:00"), workBlock(1, "09:00", "10:00", false)];
    expect(recurringBlockedRanges(rows, 1)).toEqual([{ start: 660, end: 1200 }]);
  });

  it("returns nothing for a weekday with no blocks", () => {
    expect(recurringBlockedRanges([workBlock(1, "11:00", "20:00")], 6)).toEqual([]);
  });
});

describe("dateBlockedRanges", () => {
  it("treats a null bound as the whole day", () => {
    expect(dateBlockedRanges([{ start_time: null, end_time: null }])).toEqual([{ start: 0, end: 1440 }]);
  });

  it("keeps an explicit time range", () => {
    expect(dateBlockedRanges([{ start_time: "15:00:00", end_time: "23:00:00" }])).toEqual([
      { start: 900, end: 1380 },
    ]);
  });
});

describe("isOverlappingBlocked", () => {
  const work = [{ start: 660, end: 1200 }];

  it("rejects a slot fully inside the block", () => {
    expect(isOverlappingBlocked(720, 800, work)).toBe(true);
  });

  it("rejects a slot that starts before the block and runs into it", () => {
    expect(isOverlappingBlocked(600, 700, work)).toBe(true);
  });

  it("allows a slot ending exactly when the block starts", () => {
    expect(isOverlappingBlocked(600, 660, work)).toBe(false);
  });

  it("allows a slot starting exactly when the block ends", () => {
    expect(isOverlappingBlocked(1200, 1280, work)).toBe(false);
  });

  it("allows every slot when there are no blocks", () => {
    expect(isOverlappingBlocked(720, 800, [])).toBe(false);
  });

  it("rejects a slot inside a whole-day block", () => {
    expect(isOverlappingBlocked(540, 600, dateBlockedRanges([{ start_time: null, end_time: null }]))).toBe(true);
  });

  it("combines a weekly block with a one-date block", () => {
    const ranges = [...work, ...dateBlockedRanges([{ start_time: "09:00:00", end_time: "10:00:00" }])];
    expect(isOverlappingBlocked(540, 600, ranges)).toBe(true);
    expect(isOverlappingBlocked(600, 660, ranges)).toBe(false);
    expect(isOverlappingBlocked(1260, 1320, ranges)).toBe(false);
  });
});

describe("generateSlotMinutes", () => {
  const work = [{ start: 660, end: 1200 }];

  it("offers a slot before the block and resumes at the block's end", () => {
    // 09:00-22:00 with an 80 minute service and an 11:00-20:00 work block.
    expect(generateSlotMinutes(540, 1320, 80, work)).toEqual([540, 1200]);
  });

  it("offers every step when nothing is closed", () => {
    expect(generateSlotMinutes(540, 660, 30, [])).toEqual([540, 570, 600, 630]);
  });

  it("offers nothing when a whole-day block covers the day", () => {
    expect(generateSlotMinutes(0, 1440, 80, dateBlockedRanges([{ start_time: null, end_time: null }]))).toEqual([]);
  });

  it("resumes after a one-date block inside the day", () => {
    const ranges = dateBlockedRanges([{ start_time: "10:00:00", end_time: "12:00:00" }]);
    expect(generateSlotMinutes(540, 780, 60, ranges)).toEqual([540, 720]);
  });

  it("never offers a slot that would run past the day's end", () => {
    expect(generateSlotMinutes(540, 600, 80, work)).toEqual([]);
  });
});
