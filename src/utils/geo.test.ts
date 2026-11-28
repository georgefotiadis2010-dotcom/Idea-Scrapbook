import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFLINE_CITIES } from '../data/cities';
import {
  formatDateBucketLabel,
  formatDateGroup,
  formatRelativeTime,
  requestOfflineLocation,
  reverseGeocodeOffline,
} from './geo';

describe('cities dataset & offline reverse geocoding', () => {
  it('contains 150-250 cities including Melbourne suburbs and global hubs', () => {
    expect(OFFLINE_CITIES.length).toBeGreaterThanOrEqual(150);
    expect(OFFLINE_CITIES.length).toBeLessThanOrEqual(250);

    const names = new Set(OFFLINE_CITIES.map((c) => c.name));
    for (const required of [
      'Essendon',
      'Brunswick',
      'Fitzroy',
      'St Kilda',
      'Melbourne CBD',
      'Sydney',
      'London',
      'Soho',
      'Tokyo',
      'Shibuya',
      'New York',
      'Brooklyn',
      'Nashville',
    ]) {
      expect(names.has(required)).toBe(true);
    }
  });

  it('resolves Essendon and nearby inner-Melbourne suburbs accurately', () => {
    expect(reverseGeocodeOffline(-37.7556, 144.9167)).toBe('Essendon');
    expect(reverseGeocodeOffline(-37.758, 144.92)).toBe('Essendon');
    expect(reverseGeocodeOffline(-37.7985, 144.9787)).toBe('Fitzroy');
    expect(reverseGeocodeOffline(-37.8676, 144.981)).toBe('St Kilda');
    expect(reverseGeocodeOffline(-37.8136, 144.9631)).toBe('Melbourne CBD');
  });

  it('falls back to Melbourne metro for uncovered outer suburbs within 60km', () => {
    // ~13km east of Melbourne CBD, outside inner suburb radii
    expect(reverseGeocodeOffline(-37.85, 145.12)).toBe('Melbourne');
    // ~38km north-east of Melbourne CBD
    expect(reverseGeocodeOffline(-37.52, 145.15)).toBe('Melbourne');
  });

  it('resolves London and Soho accurately without cross-contamination', () => {
    expect(reverseGeocodeOffline(51.5074, -0.1278)).toBe('London');
    expect(reverseGeocodeOffline(51.5136, -0.1365)).toBe('Soho');
    expect(reverseGeocodeOffline(51.539, -0.1426)).toBe('Camden');
  });

  it('formats coarse coordinate fallbacks when >60km from any known city', () => {
    expect(reverseGeocodeOffline(-45.123, 110.456)).toBe('45.12°S, 110.46°E');
    expect(reverseGeocodeOffline(25.5, -40.25)).toBe('25.50°N, 40.25°W');
  });
});

describe('date grouping and relative time formatting', () => {
  it('formats local YYYY-MM-DD date group', () => {
    const d = new Date(2026, 10, 28, 14, 30, 0); // Nov 28, 2026 local
    expect(formatDateGroup(d.getTime())).toBe('2026-11-28');
  });

  it('formats date bucket labels for Today, Yesterday, same year, and prior year', () => {
    const now = new Date(2026, 10, 28, 15, 0, 0).getTime(); // Nov 28, 2026
    expect(formatDateBucketLabel('2026-11-28', now)).toBe('Today');
    expect(formatDateBucketLabel('2026-11-27', now)).toBe('Yesterday');
    expect(formatDateBucketLabel('2026-11-24', now)).toBe('Nov 24');
    expect(formatDateBucketLabel('2025-11-24', now)).toBe('Nov 24, 2025');
  });

  it('handles Jan 1 -> Dec 31 Yesterday boundary cleanly', () => {
    const jan1 = new Date(2026, 0, 1, 9, 0, 0).getTime();
    expect(formatDateBucketLabel('2025-12-31', jan1)).toBe('Yesterday');
    expect(formatDateBucketLabel('2025-12-30', jan1)).toBe('Dec 30, 2025');
  });

  it('formats relative time accurately', () => {
    const now = new Date(2026, 10, 28, 15, 0, 0).getTime();
    expect(formatRelativeTime(now - 20_000, now)).toBe('Just now');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3h ago');

    const yesterday = new Date(2026, 10, 27, 18, 0, 0).getTime();
    expect(formatRelativeTime(yesterday, now)).toBe('Yesterday');

    const nov24 = new Date(2026, 10, 24, 12, 0, 0).getTime();
    expect(formatRelativeTime(nov24, now)).toBe('Nov 24');

    const lastYear = new Date(2025, 10, 24, 12, 0, 0).getTime();
    expect(formatRelativeTime(lastYear, now)).toBe('Nov 24, 2025');
  });
});

describe('requestOfflineLocation', () => {
  const originalGeolocation = navigator.geolocation;

  afterEach(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
    vi.restoreAllMocks();
  });

  it('returns null when geolocation API is unavailable', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });
    await expect(requestOfflineLocation(100)).resolves.toBeNull();
  });

  it('returns null when permission is denied or errors', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (
          _success: PositionCallback,
          error?: PositionErrorCallback | null
        ) => {
          error?.({
            code: 1,
            message: 'User denied Geolocation',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        },
      },
    });

    await expect(requestOfflineLocation(500)).resolves.toBeNull();
  });

  it('resolves coords and offline locationLabel on success', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: {
              latitude: -37.7556,
              longitude: 144.9167,
              accuracy: 25,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
        },
      },
    });

    const result = await requestOfflineLocation(500);
    expect(result).toEqual({
      coords: { lat: -37.7556, lng: 144.9167 },
      locationLabel: 'Essendon',
    });
  });
});
