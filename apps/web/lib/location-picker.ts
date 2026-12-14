export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface DeviceCoordinates extends Coordinates {
  accuracy: number | null;
}

export const LOW_ACCURACY_THRESHOLD_METERS = 100;

export function isLowAccuracy(
  accuracy: number | null | undefined,
  thresholdMeters = LOW_ACCURACY_THRESHOLD_METERS,
): boolean {
  return (
    typeof accuracy === 'number' &&
    Number.isFinite(accuracy) &&
    accuracy > thresholdMeters
  );
}

export interface SelectedLocation extends Coordinates {
  address: string;
}

export function isValidCoordinates(
  latitude: number,
  longitude: number,
): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function createSelectedLocation(
  address: string,
  latitude: number,
  longitude: number,
): SelectedLocation | null {
  const cleanAddress = address.trim();
  if (
    cleanAddress.length > 200 ||
    !isValidCoordinates(latitude, longitude)
  ) {
    return null;
  }

  return {
    address: cleanAddress,
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  };
}

export function geolocationErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'number'
  ) {
    if (error.code === 1) {
      return 'Izin lokasi ditolak. Anda tetap bisa mencari atau memilih titik di peta.';
    }
    if (error.code === 2) {
      return 'Lokasi perangkat tidak tersedia. Coba lagi atau pilih titik di peta.';
    }
    if (error.code === 3) {
      return 'Permintaan lokasi perangkat melewati batas waktu. Coba lagi.';
    }
  }

  return 'Browser tidak dapat mengakses lokasi. Pilih titik secara manual.';
}

export function getCurrentDeviceCoordinates(
  geolocation?: Pick<Geolocation, 'getCurrentPosition'>,
): Promise<DeviceCoordinates> {
  const deviceGeolocation =
    geolocation ??
    (typeof navigator !== 'undefined' ? navigator.geolocation : undefined);

  if (!deviceGeolocation) {
    return Promise.reject(new Error('Geolocation is not supported'));
  }

  return new Promise((resolve, reject) => {
    deviceGeolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (!isValidCoordinates(latitude, longitude)) {
          reject(new Error('Device returned invalid coordinates'));
          return;
        }
        const validAccuracy =
          typeof accuracy === 'number' &&
          Number.isFinite(accuracy) &&
          accuracy >= 0
            ? Math.round(accuracy)
            : null;
        resolve({ latitude, longitude, accuracy: validAccuracy });
      },
      reject,
      {
        enableHighAccuracy: true,
        timeout: 20_000,
        maximumAge: 0,
      },
    );
  });
}
