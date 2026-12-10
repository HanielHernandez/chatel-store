import type { OpeningHours, ScheduleGroup, Weekday } from "@/lib/catalog";

export const weekdays: readonly Weekday[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const dayNames: Record<Weekday, string> = {
  monday: "Lunes",
  tuesday: "Martes",
  wednesday: "Miércoles",
  thursday: "Jueves",
  friday: "Viernes",
  saturday: "Sábado",
  sunday: "Domingo",
};

export const dayInitials: Record<Weekday, string> = {
  monday: "L",
  tuesday: "M",
  wednesday: "X",
  thursday: "J",
  friday: "V",
  saturday: "S",
  sunday: "D",
};

export const schedulePresets: { label: string; days: Weekday[] }[] = [
  {
    label: "Lunes a viernes",
    days: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  },
  {
    label: "Lunes a sábado",
    days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"],
  },
  { label: "Todos los días", days: [...weekdays] },
];

export const defaultOpen = "08:00";
export const defaultClose = "17:00";

function minutes(value: string): number {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

export function isOvernight(group: { open: string; close: string }): boolean {
  return minutes(group.close) < minutes(group.open);
}

export function sortDays(days: readonly Weekday[]): Weekday[] {
  return weekdays.filter((day) => days.includes(day));
}

export function formatClock(value: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const date = new Date(
    Date.UTC(2026, 0, 1, Number(match[1]), Number(match[2])),
  );
  return new Intl.DateTimeFormat("es-NI", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

export function formatTimeRange(group: { open: string; close: string }) {
  const range = `${formatClock(group.open)} – ${formatClock(group.close)}`;
  return isOvernight(group) ? `${range} (día siguiente)` : range;
}

function joinWords(words: string[]): string {
  if (words.length <= 1) {
    return words.join("");
  }
  return `${words.slice(0, -1).join(", ")} y ${words[words.length - 1]}`;
}

/**
 * Names a set of days: runs of three or more consecutive days read as a
 * range ("Lunes a viernes"); the rest are listed ("Lunes, miércoles y
 * viernes").
 */
export function formatDays(days: readonly Weekday[]): string {
  const sorted = sortDays(days);
  if (sorted.length === 7) {
    return "Todos los días";
  }

  const runs: Weekday[][] = [];
  for (const day of sorted) {
    const run = runs[runs.length - 1];
    const previous = run?.[run.length - 1];
    if (
      run &&
      previous &&
      weekdays.indexOf(day) === weekdays.indexOf(previous) + 1
    ) {
      run.push(day);
    } else {
      runs.push([day]);
    }
  }

  const parts = runs.flatMap((run) =>
    run.length >= 3
      ? [`${dayNames[run[0]]} a ${dayNames[run[run.length - 1]].toLowerCase()}`]
      : run.map((day) => dayNames[day]),
  );
  return joinWords(
    parts.map((part, index) => (index === 0 ? part : part.toLowerCase())),
  );
}

export function closedDays(hours: OpeningHours): Weekday[] {
  const open = new Set(hours.flatMap((group) => group.days));
  return weekdays.filter((day) => !open.has(day));
}

export function groupForDay(
  hours: OpeningHours,
  day: Weekday,
): ScheduleGroup | null {
  return hours.find((group) => group.days.includes(day)) ?? null;
}

/**
 * Checks a schedule the way the API does and returns a message for the
 * owner, or null when it is valid. The API checks again on save.
 */
export function scheduleError(hours: OpeningHours): string | null {
  const seen = new Set<Weekday>();

  for (const group of hours) {
    if (group.days.length === 0) {
      return "Elegí al menos un día en cada horario, o quitá el horario vacío.";
    }
    if (!group.open || !group.close) {
      return `Completá la apertura y el cierre de ${formatDays(group.days).toLowerCase()}.`;
    }
    if (group.open === group.close) {
      return `La apertura y el cierre de ${formatDays(group.days).toLowerCase()} no pueden ser iguales.`;
    }
    for (const day of group.days) {
      if (seen.has(day)) {
        return `${dayNames[day]} está en más de un horario.`;
      }
      seen.add(day);
    }
  }

  for (const [index, day] of weekdays.entries()) {
    const today = groupForDay(hours, day);
    const nextDay = weekdays[(index + 1) % weekdays.length];
    const tomorrow = groupForDay(hours, nextDay);
    if (
      today &&
      tomorrow &&
      isOvernight(today) &&
      minutes(today.close) > minutes(tomorrow.open)
    ) {
      return `${dayNames[day]} cierra después de que abre el ${dayNames[nextDay].toLowerCase()}.`;
    }
  }

  return null;
}

/** Hours as the API expects them: sorted days, and null for no hours. */
export function toApiHours(hours: OpeningHours): OpeningHours | null {
  if (hours.length === 0) {
    return null;
  }
  return hours.map((group) => ({ ...group, days: sortDays(group.days) }));
}
