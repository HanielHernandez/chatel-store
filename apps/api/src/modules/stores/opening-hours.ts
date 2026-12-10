import { z } from "zod";
import type { OpeningHours, Weekday } from "../../db/schema/catalog.js";
import { weekdays } from "../../db/schema/catalog.js";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

function minutes(value: string): number {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

/** True when the group closes after midnight, on the next day. */
export function isOvernight(group: { open: string; close: string }): boolean {
  return minutes(group.close) < minutes(group.open);
}

const scheduleGroupSchema = z
  .object({
    days: z.array(z.enum(weekdays)).min(1).max(7),
    open: time,
    close: time,
  })
  .refine((group) => new Set(group.days).size === group.days.length, {
    message: "A day is repeated in the same group.",
    path: ["days"],
  })
  .refine((group) => group.open !== group.close, {
    message: "Opening and closing times must differ.",
    path: ["close"],
  });

/**
 * Weekly hours as groups of days. Each day belongs to at most one group. An
 * overnight group must close before the next day opens.
 */
export const openingHoursSchema = z
  .array(scheduleGroupSchema)
  .min(1)
  .max(7)
  .superRefine((groups, ctx) => {
    const byDay = new Map<Weekday, { open: string; close: string }>();

    groups.forEach((group, index) => {
      for (const day of group.days) {
        if (byDay.has(day)) {
          ctx.addIssue({
            code: "custom",
            message: `${day} is in more than one group.`,
            path: [index, "days"],
          });
        }
        byDay.set(day, group);
      }
    });

    weekdays.forEach((day, index) => {
      const today = byDay.get(day);
      const tomorrow = byDay.get(weekdays[(index + 1) % weekdays.length]);
      if (
        today &&
        tomorrow &&
        isOvernight(today) &&
        minutes(today.close) > minutes(tomorrow.open)
      ) {
        ctx.addIssue({
          code: "custom",
          message: `${day} closes after the next day opens.`,
          path: [],
        });
      }
    });
  })
  .transform(
    (groups): OpeningHours =>
      groups.map((group) => ({
        days: weekdays.filter((day) => group.days.includes(day)),
        open: group.open,
        close: group.close,
      })),
  )
  .nullable();
