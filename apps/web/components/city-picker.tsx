"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { isListedCity, nicaraguaCities } from "@/lib/cities";
import { cn } from "@/lib/utils";

const otherValue = "__other__";

/**
 * The store's city: a native select (easy on any phone) grouped by
 * department, with "Otra ciudad" to type a town that is not listed.
 * With `name`, it also submits the value in a plain form.
 */
export function CityPicker({
  id,
  name,
  value,
  onChange,
  disabled,
  className,
}: {
  id: string;
  name?: string;
  value: string;
  onChange: (city: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [typing, setTyping] = useState(
    () => value !== "" && !isListedCity(value),
  );
  const selected = typing ? otherValue : value;

  return (
    <div className="flex flex-col gap-2">
      <select
        id={id}
        value={selected}
        disabled={disabled}
        className={cn(
          "h-11 w-full rounded-xl border border-input bg-brand-cream px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
          className,
        )}
        onChange={(event) => {
          const next = event.target.value;
          if (next === otherValue) {
            setTyping(true);
            onChange("");
            return;
          }
          setTyping(false);
          onChange(next);
        }}
      >
        <option value="">Elegí la ciudad</option>
        {nicaraguaCities.map((group) => (
          <optgroup key={group.department} label={group.department}>
            {group.cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={otherValue}>Otra ciudad…</option>
      </select>
      {typing ? (
        <Input
          aria-label="Nombre de la ciudad"
          placeholder="Escribí el nombre de la ciudad"
          value={value}
          maxLength={80}
          disabled={disabled}
          className="h-11 rounded-xl bg-brand-cream"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : null}
      {name ? <input type="hidden" name={name} value={value.trim()} /> : null}
    </div>
  );
}
