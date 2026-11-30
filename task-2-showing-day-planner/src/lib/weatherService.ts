import { getCityBySlug } from './cities';
import { buildRecommendations } from './recommendations';
import { getSupabaseServer } from './supabaseServer';
import type {
  CitySlug,
  DailySummary,
  GTACity,
  HourlyPoint,
  NormalizedForecast,
  WeatherApiResponse,
} from './types';

const CACHE_TTL_MINUTES = 60;
const OPEN_METEO_TIMEOUT_MS = 8000;

interface OpenMeteoResponse {
  hourly?: {
    time: string[];
    temperature_2m: number[];
    apparent_temperature: number[];
    precipitation_probability: number[];
    precipitation: number[];
    weather_code: number[];
    wind_speed_10m: number[];
    cloud_cover: number[];
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    precipitation_sum: number[];
    wind_speed_10m_max: number[];
    sunrise: string[];
    sunset: string[];
  };
}

interface CacheRow {
  city_slug: string;
  forecast_json: NormalizedForecast;
  fetched_at: string;
  expires_at: string;
}

// Lightweight in-memory fallback when Supabase env vars are not configured locally
const memoryCache = new Map<string, CacheRow>();

function normalizeOpenMeteo(city: GTACity, raw: OpenMeteoResponse): NormalizedForecast {
  const daily: DailySummary[] = (raw.daily?.time ?? []).map((date, idx) => ({
    date,
    weatherCode: raw.daily?.weather_code?.[idx] ?? 3,
    tempMaxC: Math.round(raw.daily?.temperature_2m_max?.[idx] ?? 0),
    tempMinC: Math.round(raw.daily?.temperature_2m_min?.[idx] ?? 0),
    precipitationProbMax: raw.daily?.precipitation_probability_max?.[idx] ?? 0,
    precipitationSumMm: Number((raw.daily?.precipitation_sum?.[idx] ?? 0).toFixed(1)),
    windSpeedMaxKmh: Math.round(raw.daily?.wind_speed_10m_max?.[idx] ?? 0),
    sunrise: raw.daily?.sunrise?.[idx] ?? '',
    sunset: raw.daily?.sunset?.[idx] ?? '',
  }));

  const hourly: HourlyPoint[] = (raw.hourly?.time ?? []).map((time, idx) => ({
    time,
    temperatureC: raw.hourly?.temperature_2m?.[idx] ?? 0,
    apparentTempC: raw.hourly?.apparent_temperature?.[idx] ?? 0,
    precipitationProb: raw.hourly?.precipitation_probability?.[idx] ?? 0,
    precipitationMm: raw.hourly?.precipitation?.[idx] ?? 0,
    windSpeedKmh: raw.hourly?.wind_speed_10m?.[idx] ?? 0,
    weatherCode: raw.hourly?.weather_code?.[idx] ?? 3,
    cloudCover: raw.hourly?.cloud_cover?.[idx] ?? 0,
  }));

  return {
    city,
    timezone: 'America/Toronto',
    fetchedAt: new Date().toISOString(),
    daily,
    hourly,
  };
}

async function fetchFromOpenMeteo(city: GTACity): Promise<NormalizedForecast> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(city.latitude));
  url.searchParams.set('longitude', String(city.longitude));
  url.searchParams.set(
    'hourly',
    'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,cloud_cover'
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunrise,sunset'
  );
  url.searchParams.set('timezone', 'America/Toronto');
  url.searchParams.set('forecast_days', '7');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPEN_METEO_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      throw new Error(`Open-Meteo returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as OpenMeteoResponse;
    if (!data.daily?.time?.length || !data.hourly?.time?.length) {
      throw new Error('Open-Meteo returned incomplete forecast data');
    }

    return normalizeOpenMeteo(city, data);
  } finally {
    clearTimeout(timer);
  }
}

async function readCache(citySlug: CitySlug): Promise<CacheRow | null> {
  const supabase = getSupabaseServer();
  if (supabase) {
    const { data, error } = await supabase
      .from('weather_cache')
      .select('city_slug, forecast_json, fetched_at, expires_at')
      .eq('city_slug', citySlug)
      .maybeSingle();

    if (!error && data) {
      return data as CacheRow;
    }
  }

  return memoryCache.get(citySlug) ?? null;
}

async function writeCache(city: GTACity, forecast: NormalizedForecast): Promise<void> {
  const fetchedAt = new Date();
  const expiresAt = new Date(fetchedAt.getTime() + CACHE_TTL_MINUTES * 60 * 1000);

  const row: CacheRow = {
    city_slug: city.slug,
    forecast_json: forecast,
    fetched_at: fetchedAt.toISOString(),
    expires_at: expiresAt.toISOString(),
  };

  memoryCache.set(city.slug, row);

  const supabase = getSupabaseServer();
  if (supabase) {
    await supabase.from('weather_cache').upsert(
      {
        city_slug: city.slug,
        city_name: city.name,
        latitude: city.latitude,
        longitude: city.longitude,
        forecast_json: forecast,
        fetched_at: row.fetched_at,
        expires_at: row.expires_at,
      },
      { onConflict: 'city_slug' }
    );
  }
}

export async function getForecastForCity(
  citySlugParam: string | null | undefined,
  options?: { forceRefresh?: boolean }
): Promise<WeatherApiResponse> {
  const city = getCityBySlug(citySlugParam);
  const cached = await readCache(city.slug);
  const nowMs = Date.now();

  if (cached && !options?.forceRefresh) {
    const expiresMs = new Date(cached.expires_at).getTime();
    if (expiresMs > nowMs) {
      return {
        forecast: cached.forecast_json,
        recommendations: buildRecommendations(cached.forecast_json),
        source: 'cache',
        lastUpdated: cached.fetched_at,
      };
    }
  }

  try {
    const liveForecast = await fetchFromOpenMeteo(city);
    await writeCache(city, liveForecast);

    return {
      forecast: liveForecast,
      recommendations: buildRecommendations(liveForecast),
      source: 'live',
      lastUpdated: liveForecast.fetchedAt,
    };
  } catch {
    // Graceful degradation: serve stale cached data if Open-Meteo is down or timed out
    if (cached) {
      return {
        forecast: cached.forecast_json,
        recommendations: buildRecommendations(cached.forecast_json),
        source: 'stale-cache',
        staleReason:
          'Live weather updates are temporarily unavailable. Showing the most recent saved forecast.',
        lastUpdated: cached.fetched_at,
      };
    }

    throw new Error(
      `Unable to load weather for ${city.name} right now. Please try again in a moment.`
    );
  }
}
