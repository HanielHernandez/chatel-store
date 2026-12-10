"use client";

import { Moon, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { OpeningHours, ScheduleGroup, Weekday } from "@/lib/catalog";
import {
  closedDays,
  dayInitials,
  dayNames,
  defaultClose,
  defaultOpen,
  formatDays,
  isOvernight,
  schedulePresets,
  sortDays,
  weekdays,
} from "@/lib/opening-hours";

const timeClass = "h-11 rounded-xl bg-brand-cream";

/**
 * Edits weekly hours as groups of days that share the same times. A day can
 * belong to one group only; days in no group are closed.
 */
export function OpeningHoursEditor({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: OpeningHours;
  disabled?: boolean;
  onChange: (value: OpeningHours) => void;
}) {
  const usedDays = new Set(value.flatMap((group) => group.days));
  const closed = closedDays(value);

  function updateGroup(index: number, patch: Partial<ScheduleGroup>) {
    onChange(
      value.map((group, current) =>
        current === index ? { ...group, ...patch } : group,
      ),
    );
  }

  function applyPreset(days: Weekday[]) {
    const first = value[0];
    onChange([
      {
        days: [...days],
        open: first?.open || defaultOpen,
        close: first?.close || defaultClose,
      },
    ]);
  }

  function addGroup() {
    const nextDay = weekdays.find((day) => !usedDays.has(day));
    if (!nextDay) {
      return;
    }
    onChange([
      ...value,
      { days: [nextDay], open: defaultOpen, close: defaultClose },
    ]);
  }

  return (
    <fieldset className="space-y-4" disabled={disabled}>
      <legend className="text-sm font-medium text-brand-ink">Horario</legend>

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Atajos</p>
        <div className="flex flex-wrap gap-2">
          {schedulePresets.map((preset) => (
            <Button
              key={preset.label}
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-4"
              onClick={() => applyPreset(preset.days)}
            >
              {preset.label}
            </Button>
          ))}
          {value.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 rounded-full px-4 text-muted-foreground"
              onClick={() => onChange([])}
            >
              Sin horario
            </Button>
          ) : null}
        </div>
      </div>

      {value.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-brand-line px-4 py-5 text-center text-sm text-muted-foreground">
          Todavía no indicaste tu horario. Elegí un atajo o agregá un horario.
        </p>
      ) : (
        <ul className="space-y-3">
          {value.map((group, index) => {
            const groupId = `${id}-group-${index}`;
            const takenElsewhere = new Set(
              value.flatMap((other, otherIndex) =>
                otherIndex === index ? [] : other.days,
              ),
            );
            return (
              <li
                // Groups have no id of their own; position is stable while
                // the owner edits this list.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                key={index}
                className="space-y-3 rounded-2xl border border-brand-line bg-brand-cream/40 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2">
                    <p
                      id={`${groupId}-days`}
                      className="text-sm font-medium text-brand-ink"
                    >
                      {group.days.length > 0
                        ? formatDays(group.days)
                        : "Elegí los días"}
                    </p>
                    <ToggleGroup
                      multiple
                      spacing={1}
                      aria-labelledby={`${groupId}-days`}
                      value={group.days}
                      onValueChange={(days) =>
                        updateGroup(index, {
                          days: sortDays(
                            weekdays.filter((day) => days.includes(day)),
                          ),
                        })
                      }
                      className="flex-wrap"
                    >
                      {weekdays.map((day) => {
                        const taken = takenElsewhere.has(day);
                        return (
                          <ToggleGroupItem
                            key={day}
                            value={day}
                            disabled={taken}
                            aria-label={
                              taken
                                ? `${dayNames[day]} (ya está en otro horario)`
                                : dayNames[day]
                            }
                            title={
                              taken ? "Ya está en otro horario" : dayNames[day]
                            }
                            className="size-9 rounded-full border border-brand-line bg-white p-0 text-brand-ink aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white hover:aria-pressed:bg-brand hover:aria-pressed:text-white"
                          >
                            {dayInitials[day]}
                          </ToggleGroupItem>
                        );
                      })}
                    </ToggleGroup>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar horario de ${
                      group.days.length > 0
                        ? formatDays(group.days).toLowerCase()
                        : "días sin elegir"
                    }`}
                    className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      onChange(value.filter((_, current) => current !== index))
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${groupId}-open`}>Abre</Label>
                    <Input
                      id={`${groupId}-open`}
                      type="time"
                      required
                      value={group.open}
                      className={timeClass}
                      onChange={(event) =>
                        updateGroup(index, { open: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${groupId}-close`}>Cierra</Label>
                    <Input
                      id={`${groupId}-close`}
                      type="time"
                      required
                      value={group.close}
                      className={timeClass}
                      onChange={(event) =>
                        updateGroup(index, { close: event.target.value })
                      }
                    />
                  </div>
                </div>
                {group.open && group.close && isOvernight(group) ? (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Moon aria-hidden="true" className="size-3.5" />
                    Cierra al día siguiente.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-full px-4"
          disabled={usedDays.size === weekdays.length}
          onClick={addGroup}
        >
          <Plus aria-hidden="true" />
          {value.length === 0 ? "Agregar horario" : "Agregar otro horario"}
        </Button>
        {value.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            {closed.length === 0
              ? "Abierto todos los días."
              : `Cerrado: ${formatDays(closed).toLowerCase()}.`}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
