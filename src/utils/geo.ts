import { OFFLINE_CITIES, type CityEntry } from '../data/cities';
import type { GeoCoords } from '../types/idea';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const EARTH_RADIUS_KM = 6371;
const DEFAULT_SUBURB_RADIUS_KM = 15;
const FALLBACK_CITY_MAX_DISTANCE_KM = 60;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two lat/lng points.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Formats a timestamp into local calendar YYYY-MM-DD.
 */
export function formatDateGroup(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a YYYY-MM-DD local date group into a human-friendly bucket label:
 * 'Today', 'Yesterday', 'Nov 24', or 'Nov 24, 2025' when in another year.
 */
export function formatDateBucketLabel(
  dateGroup: string,
  now = Date.now()
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateGroup.trim());
  if (!match) {
    return dateGroup;
  }

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  if (
    monthIndex < 0 ||
    monthIndex > 11 ||
    day < 1 ||
    day > 31
  ) {
    return dateGroup;
  }

  const nowDate = new Date(now);
  const todayGroup = formatDateGroup(nowDate.getTime());
  if (dateGroup === todayGroup) {
    return 'Today';
  }

  const yesterdayDate = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate() - 1
  );
  const yesterdayGroup = formatDateGroup(yesterdayDate.getTime());
  if (dateGroup === yesterdayGroup) {
    return 'Yesterday';
  }

  const monthLabel = MONTH_NAMES[monthIndex];
  if (year !== nowDate.getFullYear()) {
    return `${monthLabel} ${day}, ${year}`;
  }

  return `${monthLabel} ${day}`;
}

/**
 * Formats a timestamp into a compact relative label:
 * 'Just now', '5m ago', '3h ago', 'Yesterday', or 'Nov 24' / 'Nov 24, 2025'.
 */
export function formatRelativeTime(
  timestamp: number,
  now = Date.now()
): string {
  const diffMs = now - timestamp;

  if (diffMs < 60_000) {
    return 'Just now';
  }

  if (diffMs < 3_600_000) {
    const minutes = Math.floor(diffMs / 60_000);
    return `${minutes}m ago`;
  }

  const todayGroup = formatDateGroup(now);
  const targetGroup = formatDateGroup(timestamp);

  if (targetGroup === todayGroup) {
    const hours = Math.floor(diffMs / 3_600_000);
    return `${hours}h ago`;
  }

  return formatDateBucketLabel(targetGroup, now);
}

/**
 * Formats coordinates as coarse human-readable fallback, e.g. "37.81°S, 144.96°E".
 */
export function formatCoarseCoords(lat: number, lng: number): string {
  const latHem = lat >= 0 ? 'N' : 'S';
  const lngHem = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latHem}, ${Math.abs(lng).toFixed(2)}°${lngHem}`;
}

/**
 * Offline reverse-geocoding against the embedded cities/suburbs gazetteer.
 * Prefers nearby suburb/neighborhood within its radiusKm (default 15km),
 * then nearest major city within 60km, otherwise coarse coordinates.
 */
export function reverseGeocodeOffline(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return 'Unknown Location';
  }

  let bestWithinRadius: { entry: CityEntry; distanceKm: number; radiusKm: number } | null = null;
  let bestMajorCity: { entry: CityEntry; distanceKm: number } | null = null;
  let bestAnyWithinRange: { entry: CityEntry; distanceKm: number } | null = null;

  for (const entry of OFFLINE_CITIES) {
    const distanceKm = haversineDistanceKm(lat, lng, entry.lat, entry.lng);
    const radiusKm = entry.radiusKm ?? DEFAULT_SUBURB_RADIUS_KM;

    if (distanceKm <= radiusKm) {
      if (
        !bestWithinRadius ||
        distanceKm < bestWithinRadius.distanceKm - 1e-6 ||
        (Math.abs(distanceKm - bestWithinRadius.distanceKm) <= 1e-6 &&
          radiusKm < bestWithinRadius.radiusKm)
      ) {
        bestWithinRadius = { entry, distanceKm, radiusKm };
      }
    }

    if (distanceKm <= FALLBACK_CITY_MAX_DISTANCE_KM) {
      if (radiusKm >= DEFAULT_SUBURB_RADIUS_KM) {
        if (!bestMajorCity || distanceKm < bestMajorCity.distanceKm) {
          bestMajorCity = { entry, distanceKm };
        }
      }
      if (!bestAnyWithinRange || distanceKm < bestAnyWithinRange.distanceKm) {
        bestAnyWithinRange = { entry, distanceKm };
      }
    }
  }

  if (bestWithinRadius) {
    return bestWithinRadius.entry.name;
  }

  if (bestMajorCity) {
    return bestMajorCity.entry.name;
  }

  if (bestAnyWithinRange) {
    return bestAnyWithinRange.entry.name;
  }

  return formatCoarseCoords(lat, lng);
}

/**
 * Non-blocking wrapper around navigator.geolocation.getCurrentPosition.
 * Resolves null on denial, timeout, or missing geolocation API.
 */
export async function requestOfflineLocation(
  timeoutMs = 4500
): Promise<{ coords: GeoCoords; locationLabel: string } | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.geolocation ||
    typeof navigator.geolocation.getCurrentPosition !== 'function'
  ) {
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (
      result: { coords: GeoCoords; locationLabel: string } | null
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(safetyTimer);
      resolve(result);
    };

    const safetyTimer = setTimeout(() => {
      finish(null);
    }, timeoutMs + 250);

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coords: GeoCoords = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
          const locationLabel = reverseGeocodeOffline(coords.lat, coords.lng);
          finish({ coords, locationLabel });
        },
        () => {
          finish(null);
        },
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: 5 * 60 * 1000,
        }
      );
    } catch {
      finish(null);
    }
  });
}
