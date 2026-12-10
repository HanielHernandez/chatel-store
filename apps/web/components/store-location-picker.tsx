"use client";

import dynamic from "next/dynamic";
import type { StoreLocationPickerProps } from "@/lib/coordinates";

export type { Coordinates, StoreLocationPickerProps } from "@/lib/coordinates";

const StoreLocationMap = dynamic(
  () =>
    import("@/components/store-location-map").then(
      (mod) => mod.StoreLocationMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 animate-pulse rounded-xl bg-brand-cream sm:h-80" />
    ),
  },
);

export function StoreLocationPicker(props: StoreLocationPickerProps) {
  return <StoreLocationMap {...props} />;
}
