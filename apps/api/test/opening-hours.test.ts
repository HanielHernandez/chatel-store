import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isOvernight,
  openingHoursSchema,
} from "../src/modules/stores/opening-hours.ts";

const weekdaysOnly = ["monday", "tuesday", "wednesday", "thursday", "friday"];

describe("opening hours", () => {
  it("accepts groups of days and leaves the rest closed", () => {
    const parsed = openingHoursSchema.safeParse([
      { days: weekdaysOnly, open: "08:00", close: "17:00" },
      { days: ["saturday"], open: "09:00", close: "13:00" },
    ]);
    assert.equal(parsed.success, true);
  });

  it("accepts null when the hours were never given", () => {
    assert.equal(openingHoursSchema.safeParse(null).success, true);
  });

  it("sorts days from Monday to Sunday", () => {
    const parsed = openingHoursSchema.parse([
      {
        days: ["sunday", "wednesday", "monday"],
        open: "08:00",
        close: "17:00",
      },
    ]);
    assert.deepEqual(parsed?.[0]?.days, ["monday", "wednesday", "sunday"]);
  });

  it("rejects an empty list, an empty group, and an unknown day", () => {
    assert.equal(openingHoursSchema.safeParse([]).success, false);
    assert.equal(
      openingHoursSchema.safeParse([
        { days: [], open: "08:00", close: "17:00" },
      ]).success,
      false,
    );
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["lunes"], open: "08:00", close: "17:00" },
      ]).success,
      false,
    );
  });

  it("rejects a day repeated in one group or across groups", () => {
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["monday", "monday"], open: "08:00", close: "17:00" },
      ]).success,
      false,
    );
    assert.equal(
      openingHoursSchema.safeParse([
        { days: weekdaysOnly, open: "08:00", close: "17:00" },
        { days: ["friday", "saturday"], open: "09:00", close: "13:00" },
      ]).success,
      false,
    );
  });

  it("rejects invalid times and equal opening and closing times", () => {
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["monday"], open: "24:00", close: "17:00" },
      ]).success,
      false,
    );
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["monday"], open: "08:00", close: "08:00" },
      ]).success,
      false,
    );
  });

  it("allows closing after midnight", () => {
    const group = { days: ["friday"], open: "18:00", close: "02:00" };
    assert.equal(openingHoursSchema.safeParse([group]).success, true);
    assert.equal(isOvernight(group), true);
    assert.equal(isOvernight({ open: "08:00", close: "17:00" }), false);
  });

  it("rejects an overnight close after the next day opens", () => {
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["friday"], open: "18:00", close: "10:00" },
        { days: ["saturday"], open: "09:00", close: "13:00" },
      ]).success,
      false,
    );
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["sunday"], open: "20:00", close: "03:00" },
        { days: ["monday"], open: "02:00", close: "12:00" },
      ]).success,
      false,
    );
    assert.equal(
      openingHoursSchema.safeParse([
        { days: ["friday"], open: "18:00", close: "02:00" },
        { days: ["saturday"], open: "09:00", close: "13:00" },
      ]).success,
      true,
    );
  });
});
