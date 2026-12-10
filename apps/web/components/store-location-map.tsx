"use client";

import type { DragEndEvent, Map as LeafletMap } from "leaflet";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Button } from "@/components/ui/button";
import {
  type Coordinates,
  nicaraguaCenter,
  type StoreLocationPickerProps,
} from "@/lib/coordinates";
import "leaflet/dist/leaflet.css";

const defaultTileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || defaultTileUrl;
const attribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const markerIcon = L.icon({
  iconUrl: "/leaflet/marker-icon.png",
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  shadowUrl: "/leaflet/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function MapClick({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (coordinates: Coordinates) => void;
}) {
  useMapEvents({
    click(event) {
      if (disabled) {
        return;
      }
      onPick({
        latitude: event.latlng.lat,
        longitude: event.latlng.lng,
      });
    },
  });

  return null;
}

function MapHandle({ mapRef }: { mapRef: { current: LeafletMap | null } }) {
  const map = useMap();

  useEffect(() => {
    mapRef.current = map;
    const frame = requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      cancelAnimationFrame(frame);
      mapRef.current = null;
    };
  }, [map, mapRef]);

  return null;
}

function coordinatesFromMarker(event: DragEndEvent): Coordinates | null {
  const marker = event.target;
  if (!(marker instanceof L.Marker)) {
    return null;
  }

  const position = marker.getLatLng();
  return {
    latitude: position.lat,
    longitude: position.lng,
  };
}

export function StoreLocationMap({
  value = null,
  onChange,
  disabled = false,
}: StoreLocationPickerProps) {
  const mapRef = useRef<LeafletMap | null>(null);
  const onChangeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const start = value ?? nicaraguaCenter;

  onChangeRef.current = onChange;

  function pick(coordinates: Coordinates) {
    onChangeRef.current(coordinates);
  }

  function locateCurrentPosition() {
    setLocationError(null);

    if (!navigator.geolocation) {
      setLocationError("Este navegador no puede obtener tu ubicación.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        pick(next);
        mapRef.current?.flyTo([next.latitude, next.longitude], 16);
        setLocating(false);
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationError("El navegador no permitió usar tu ubicación.");
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationError("Tu ubicación no está disponible.");
        } else {
          setLocationError("No se pudo obtener tu ubicación.");
        }
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-3">
      <div
        role="application"
        aria-label="Mapa de la tienda"
        className="h-72 overflow-hidden rounded-xl border border-brand-line sm:h-80"
      >
        <MapContainer
          center={[start.latitude, start.longitude]}
          zoom={value ? 15 : 8}
          className="h-full w-full"
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom
        >
          <TileLayer attribution={attribution} url={tileUrl} />
          <MapHandle mapRef={mapRef} />
          <MapClick disabled={disabled} onPick={pick} />
          {value ? (
            <Marker
              position={[value.latitude, value.longitude]}
              icon={markerIcon}
              draggable={!disabled}
              eventHandlers={{
                dragend(event) {
                  const next = coordinatesFromMarker(event);
                  if (next) {
                    pick(next);
                  }
                },
              }}
            />
          ) : null}
        </MapContainer>
      </div>
      <p className="text-sm text-brand-ink" aria-live="polite">
        {value
          ? `Latitud ${value.latitude.toFixed(6)}, longitud ${value.longitude.toFixed(6)}`
          : "Tocá el mapa para marcar la tienda. La ubicación es opcional."}
      </p>
      {locationError ? (
        <p role="alert" className="text-sm text-destructive">
          {locationError}
        </p>
      ) : null}
      {disabled ? null : (
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={locating}
            onClick={locateCurrentPosition}
          >
            {locating ? "Buscando ubicación…" : "Usar mi ubicación"}
          </Button>
          {value ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onChangeRef.current(null)}
            >
              Quitar ubicación
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
