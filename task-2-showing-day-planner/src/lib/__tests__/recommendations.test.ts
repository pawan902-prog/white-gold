import { describe, expect, it } from 'vitest';
import {
  buildRecommendations,
  DAYTIME_SLOTS,
  hasWeatherTurnedBad,
  scoreSlotHours,
} from '../recommendations';
import type { DailySummary, HourlyPoint, NormalizedForecast } from '../types';

function makeHour(
  time: string,
  overrides: Partial<HourlyPoint> = {}
): HourlyPoint {
  return {
    time,
    temperatureC: 15,
    apparentTempC: 15,
    precipitationProb: 10,
    precipitationMm: 0,
    windSpeedKmh: 10,
    weatherCode: 0,
    cloudCover: 10,
    ...overrides,
  };
}

describe('scoreSlotHours', () => {
  const date = '2026-12-01';
  const daily: DailySummary = {
    date,
    weatherCode: 0,
    tempMaxC: 16,
    tempMinC: 8,
    precipitationProbMax: 10,
    precipitationSumMm: 0,
    windSpeedMaxKmh: 12,
    sunrise: `${date}T07:30`,
    sunset: `${date}T16:45`,
  };

  it('gives a Great score and plain-English reason for dry, mild, calm conditions', () => {
    const hours = [
      makeHour(`${date}T12:00`, { temperatureC: 12, windSpeedKmh: 10, weatherCode: 1 }),
      makeHour(`${date}T13:00`, { temperatureC: 12, windSpeedKmh: 12, weatherCode: 1 }),
    ];

    const result = scoreSlotHours(date, DAYTIME_SLOTS[1], hours, daily);
    expect(result.rating).toBe('Great');
    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(result.reason).toBe('Dry and 12°C, light wind');
  });

  it('penalizes heavy rain and strong wind into Poor rating', () => {
    const hours = [
      makeHour(`${date}T10:00`, {
        temperatureC: 4,
        precipitationProb: 90,
        precipitationMm: 3.5,
        windSpeedKmh: 42,
        weatherCode: 65,
      }),
      makeHour(`${date}T11:00`, {
        temperatureC: 4,
        precipitationProb: 85,
        precipitationMm: 2.0,
        windSpeedKmh: 38,
        weatherCode: 63,
      }),
    ];

    const result = scoreSlotHours(date, DAYTIME_SLOTS[0], hours, daily);
    expect(result.rating).toBe('Poor');
    expect(result.score).toBeLessThan(40);
    expect(result.reason).toContain('Heavy rain');
    expect(result.reason).toContain('strong wind');
  });

  it('applies a daylight penalty for 4–6 PM when sunset is early in Toronto winter', () => {
    const hours = [
      makeHour(`${date}T16:00`, { temperatureC: 12, windSpeedKmh: 8, weatherCode: 0 }),
      makeHour(`${date}T17:00`, { temperatureC: 11, windSpeedKmh: 8, weatherCode: 0 }),
    ];

    const result = scoreSlotHours(date, DAYTIME_SLOTS[3], hours, daily);
    expect(result.score).toBeLessThan(100);
    expect(result.reason).toContain('gets dark early');
  });
});

describe('buildRecommendations', () => {
  it('ranks clearer/warmer slots above rainy/windy slots', () => {
    const forecast: NormalizedForecast = {
      city: { slug: 'brampton', name: 'Brampton', latitude: 43.7315, longitude: -79.7624 },
      timezone: 'America/Toronto',
      fetchedAt: '2026-12-01T12:00:00Z',
      daily: [
        {
          date: '2026-12-02',
          weatherCode: 63,
          tempMaxC: 6,
          tempMinC: 2,
          precipitationProbMax: 85,
          precipitationSumMm: 6,
          windSpeedMaxKmh: 35,
          sunrise: '2026-12-02T07:32',
          sunset: '2026-12-02T16:44',
        },
        {
          date: '2026-12-03',
          weatherCode: 0,
          tempMaxC: 14,
          tempMinC: 6,
          precipitationProbMax: 5,
          precipitationSumMm: 0,
          windSpeedMaxKmh: 10,
          sunrise: '2026-12-03T07:33',
          sunset: '2026-12-03T16:44',
        },
      ],
      hourly: [
        makeHour('2026-12-02T10:00', { weatherCode: 63, precipitationProb: 85, precipitationMm: 2.5, windSpeedKmh: 35, temperatureC: 5 }),
        makeHour('2026-12-02T11:00', { weatherCode: 63, precipitationProb: 85, precipitationMm: 2.0, windSpeedKmh: 32, temperatureC: 5 }),
        makeHour('2026-12-03T12:00', { weatherCode: 0, precipitationProb: 5, precipitationMm: 0, windSpeedKmh: 10, temperatureC: 14 }),
        makeHour('2026-12-03T13:00', { weatherCode: 0, precipitationProb: 5, precipitationMm: 0, windSpeedKmh: 10, temperatureC: 14 }),
      ],
    };

    const ranked = buildRecommendations(forecast, '2026-12-02');
    expect(ranked[0].date).toBe('2026-12-03');
    expect(ranked[0].timeSlot).toBe('12–2 PM');
    expect(ranked[0].score).toBeGreaterThan(ranked[ranked.length - 1].score);
  });
});

describe('hasWeatherTurnedBad', () => {
  it('flags when a Great/Good slot drops to Poor', () => {
    const currentPoor = scoreSlotHours(
      '2026-12-02',
      DAYTIME_SLOTS[1],
      [
        makeHour('2026-12-02T12:00', {
          weatherCode: 95,
          precipitationProb: 90,
          precipitationMm: 4,
          windSpeedKmh: 45,
          temperatureC: 2,
        }),
      ]
    );

    const check = hasWeatherTurnedBad('Great', 92, currentPoor);
    expect(check.turnedBad).toBe(true);
    expect(check.note).toContain('Poor');
  });

  it('does not flag when conditions remain Good', () => {
    const currentGood = scoreSlotHours(
      '2026-12-02',
      DAYTIME_SLOTS[1],
      [makeHour('2026-12-02T12:00', { weatherCode: 2, temperatureC: 11, windSpeedKmh: 12 })]
    );

    const check = hasWeatherTurnedBad('Great', 90, currentGood);
    expect(check.turnedBad).toBe(false);
    expect(check.note).toBeNull();
  });
});
