'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import {
  ApiError,
  reverseGeocodeLocation,
  searchLocations,
  type LocationSearchResult,
} from '@/lib/api';
import {
  createSelectedLocation,
  geolocationErrorMessage,
  getCurrentDeviceCoordinates,
  isLowAccuracy,
  type Coordinates,
  type SelectedLocation,
} from '@/lib/location-picker';

const INITIAL_MAP_CENTER: Coordinates = {
  latitude: -6.2,
  longitude: 106.816666,
};

const LocationMap = dynamic(() => import('./location-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 items-center justify-center rounded-xl border border-gray-200 bg-gray-100 text-sm text-gray-500 sm:h-80">
      Menyiapkan peta...
    </div>
  ),
});

interface LocationPickerFieldProps {
  value: SelectedLocation | null;
  onChange: (value: SelectedLocation | null) => void;
  disabled?: boolean;
}

function providerErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 503) {
    return 'Layanan pencarian lokasi sedang sibuk. Coba beberapa saat lagi atau pilih titik secara manual.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Alamat tidak ditemukan di sekitar titik ini. Anda dapat menulis nama tempat secara manual.';
  }
  return 'Lokasi gagal dimuat. Periksa koneksi atau pilih titik secara manual.';
}

export default function LocationPickerField({
  value,
  onChange,
  disabled = false,
}: LocationPickerFieldProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [mapCenter, setMapCenter] = useState(INITIAL_MAP_CENTER);
  const [mapZoom, setMapZoom] = useState<number | undefined>(undefined);
  const [searching, setSearching] = useState(false);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [gettingDeviceLocation, setGettingDeviceLocation] = useState(false);
  const [deviceAccuracy, setDeviceAccuracy] = useState<number | null>(null);
  const [geolocationFailed, setGeolocationFailed] = useState(false);
  const [searchError, setSearchError] = useState('');

  async function handleSearch() {
    const cleanQuery = query.trim();
    if (cleanQuery.length < 2) {
      setSearchError('Masukkan minimal 2 karakter untuk mencari lokasi.');
      setResults([]);
      return;
    }

    setSearching(true);
    setSearchError('');
    setResults([]);

    try {
      const matches = await searchLocations(cleanQuery);
      setResults(matches);
      if (matches.length === 0) {
        setSearchError('Tidak ada tempat yang cocok. Coba kata kunci lain.');
      }
    } catch (error) {
      setSearchError(providerErrorMessage(error));
    } finally {
      setSearching(false);
    }
  }

  function chooseSearchResult(result: LocationSearchResult) {
    const selected = createSelectedLocation(
      result.address,
      result.latitude,
      result.longitude,
    );
    if (!selected) {
      setSearchError('Hasil lokasi memiliki koordinat yang tidak valid.');
      return;
    }

    onChange(selected);
    setMapCenter({
      latitude: selected.latitude,
      longitude: selected.longitude,
    });
    setMapZoom(16);
    setDeviceAccuracy(null);
    setGeolocationFailed(false);
    setQuery(selected.address);
    setResults([]);
    setSearchError('');
  }

  function handleMapCenterChange(center: Coordinates) {
    setMapCenter(center);
    setMapZoom(undefined);
    setDeviceAccuracy(null);
    setGeolocationFailed(false);
    if (
      value &&
      (Math.abs(value.latitude - center.latitude) > 0.00001 ||
        Math.abs(value.longitude - center.longitude) > 0.00001)
    ) {
      onChange(null);
    }
  }

  async function confirmMapPoint(point = mapCenter) {
    setReverseGeocoding(true);
    setSearchError('');

    try {
      const result = await reverseGeocodeLocation(
        point.latitude,
        point.longitude,
      );
      const selected = createSelectedLocation(
        result.address,
        point.latitude,
        point.longitude,
      );
      if (!selected) {
        throw new Error('Selected coordinates are invalid');
      }
      onChange(selected);
    } catch (error) {
      const selected = createSelectedLocation(
        '',
        point.latitude,
        point.longitude,
      );
      if (selected) onChange(selected);
      setSearchError(providerErrorMessage(error));
    } finally {
      setReverseGeocoding(false);
    }
  }

  async function handleUseDeviceLocation() {
    setGettingDeviceLocation(true);
    setSearchError('');
    setGeolocationFailed(false);
    setDeviceAccuracy(null);

    try {
      const coordinates = await getCurrentDeviceCoordinates();
      const center = {
        latitude: Number(coordinates.latitude.toFixed(6)),
        longitude: Number(coordinates.longitude.toFixed(6)),
      };
      setDeviceAccuracy(coordinates.accuracy);
      setMapCenter(center);
      setMapZoom(17);
      await confirmMapPoint(center);
    } catch (error) {
      if (
        error instanceof ApiError ||
        (error instanceof Error &&
          error.message === 'Selected coordinates are invalid')
      ) {
        setSearchError(providerErrorMessage(error));
      } else {
        setGeolocationFailed(true);
        setSearchError(geolocationErrorMessage(error));
      }
    } finally {
      setGettingDeviceLocation(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="Pilih lokasi laporan">
      <div>
        <label htmlFor="location-search" className="form-label">
          Cari tempat
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="location-search"
            type="search"
            value={query}
            maxLength={120}
            disabled={disabled || searching}
            onChange={(event) => {
              setQuery(event.target.value);
              setResults([]);
              setSearchError('');
              if (value) onChange(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="Nama jalan, gedung, kampus, atau tempat umum"
            className="form-input min-w-0 flex-1"
          />
          <button
            type="button"
            disabled={disabled || searching}
            onClick={() => void handleSearch()}
            className="secondary-button w-full shrink-0 sm:w-auto"
          >
            {searching ? 'Mencari...' : 'Cari lokasi'}
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 text-gray-500">
          Pencarian berjalan setelah Anda menekan tombol, bukan saat mengetik.
        </p>
      </div>

      {results.length > 0 && (
        <ul
          className="max-h-56 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white"
          aria-label="Hasil pencarian lokasi"
        >
          {results.map((result, index) => (
            <li key={`${result.latitude}-${result.longitude}-${index}`}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => chooseSearchResult(result)}
                className="w-full px-4 py-3 text-left text-sm text-gray-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 disabled:opacity-50"
              >
                {result.address}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || gettingDeviceLocation || reverseGeocoding}
          onClick={() => void handleUseDeviceLocation()}
          className="secondary-button w-full gap-2 sm:w-auto"
        >
          <span aria-hidden="true">◎</span>
          {gettingDeviceLocation
            ? 'Mengambil lokasi...'
            : 'Gunakan lokasi saya'}
        </button>
        {(geolocationFailed || isLowAccuracy(deviceAccuracy)) && (
          <button
            type="button"
            disabled={disabled || gettingDeviceLocation || reverseGeocoding}
            onClick={() => void handleUseDeviceLocation()}
            className="secondary-button w-full sm:w-auto"
          >
            Coba lagi
          </button>
        )}
      </div>
      <p className="text-xs leading-5 text-gray-500">
        Lokasi perangkat hanya diminta setelah Anda menekan tombol ini.
      </p>

      {deviceAccuracy !== null && (
        <p
          role="status"
          className={
            isLowAccuracy(deviceAccuracy)
              ? 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800'
              : 'text-xs text-gray-600'
          }
        >
          {isLowAccuracy(deviceAccuracy)
            ? `Akurasi lokasi rendah (sekitar ±${deviceAccuracy} meter). Geser pin peta ke titik yang tepat atau tekan Coba lagi.`
            : `Akurasi lokasi perangkat: sekitar ±${deviceAccuracy} meter.`}
        </p>
      )}

      <div>
        <p className="form-label mb-2">
          Geser peta hingga pin berada di lokasi kejadian
        </p>
        <LocationMap
          center={mapCenter}
          zoom={mapZoom}
          onCenterChange={handleMapCenterChange}
        />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-gray-500">
            Gunakan mouse, sentuh, atau tombol panah pada peta untuk mengatur
            titik.
          </p>
          <button
            type="button"
            disabled={disabled || reverseGeocoding || gettingDeviceLocation}
            onClick={() => void confirmMapPoint()}
            className="primary-button w-full shrink-0 sm:w-auto"
          >
            {reverseGeocoding ? 'Mencari alamat...' : 'Pilih titik peta'}
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="report-location" className="form-label">
          Alamat atau nama lokasi kejadian
        </label>
        <input
          id="report-location"
          type="text"
          required
          minLength={2}
          maxLength={200}
          value={value?.address ?? ''}
          disabled={disabled || !value}
          onChange={(event) => {
            if (!value) return;
            onChange({ ...value, address: event.target.value });
          }}
          placeholder={
            value
              ? 'Periksa atau lengkapi nama lokasi'
              : 'Cari lokasi atau pilih titik pada peta terlebih dahulu'
          }
          className="form-input"
        />
        {value && (
          <p className="mt-2 text-xs text-gray-500" role="status">
            Titik lokasi telah dipilih. Anda dapat memperbaiki nama alamat
            sebelum menyimpan laporan.
          </p>
        )}
      </div>

      {searchError && (
        <p className="form-error" role="alert">
          {searchError}
        </p>
      )}
    </section>
  );
}
