'use client';

import { useEffect, useRef } from 'react';
import {
  MapContainer,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import type { Coordinates } from '@/lib/location-picker';

interface LocationMapProps {
  center: Coordinates;
  zoom?: number;
  onCenterChange: (center: Coordinates) => void;
}

function MapController({ center, zoom, onCenterChange }: LocationMapProps) {
  const map = useMap();
  const userInitiatedMove = useRef(false);

  useEffect(() => {
    const targetZoom =
      typeof zoom === 'number' ? Math.max(map.getZoom(), zoom) : map.getZoom();
    map.setView([center.latitude, center.longitude], targetZoom, {
      animate: false,
    });
  }, [center.latitude, center.longitude, zoom, map]);

  useEffect(() => {
    const container = map.getContainer();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'].includes(event.key)
      ) {
        userInitiatedMove.current = true;
      }
    };

    container.addEventListener('keydown', handleKeyDown);
    return () => container.removeEventListener('keydown', handleKeyDown);
  }, [map]);

  useMapEvents({
    dragstart() {
      userInitiatedMove.current = true;
    },
    moveend() {
      if (!userInitiatedMove.current) return;
      userInitiatedMove.current = false;

      const current = map.getCenter();
      if (
        Math.abs(current.lat - center.latitude) < 0.000001 &&
        Math.abs(current.lng - center.longitude) < 0.000001
      ) {
        return;
      }
      onCenterChange({
        latitude: Number(current.lat.toFixed(6)),
        longitude: Number(current.lng.toFixed(6)),
      });
    },
  });

  return null;
}

export default function LocationMap({
  center,
  zoom,
  onCenterChange,
}: LocationMapProps) {
  const tileUrl =
    process.env.NEXT_PUBLIC_MAP_TILE_URL ??
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  return (
    <div className="relative h-72 overflow-hidden rounded-xl border border-gray-200 sm:h-80">
      <MapContainer
        center={[center.latitude, center.longitude]}
        zoom={15}
        scrollWheelZoom
        keyboard
        className="h-full w-full"
        aria-label="Peta untuk memilih titik lokasi kejadian"
      >
        <TileLayer
          url={tileUrl}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        />
        <MapController
          center={center}
          zoom={zoom}
          onCenterChange={onCenterChange}
        />
      </MapContainer>
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full"
        aria-hidden="true"
      >
        <svg
          width="36"
          height="44"
          viewBox="0 0 36 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-md"
        >
          <path
            d="M18 1C8.6 1 1 8.5 1 17.7C1 29.5 18 43 18 43C18 43 35 29.5 35 17.7C35 8.5 27.4 1 18 1Z"
            fill="#2563EB"
            stroke="white"
            strokeWidth="2"
          />
          <circle cx="18" cy="17" r="5" fill="white" />
        </svg>
      </div>
    </div>
  );
}
