export type CitySlug =
  | 'brampton'
  | 'mississauga'
  | 'toronto'
  | 'vaughan'
  | 'oakville'
  | 'milton';

export interface GTACity {
  slug: CitySlug;
  name: string;
  latitude: number;
  longitude: number;
}

export type TimeSlotLabel = '10 AM–12 PM' | '12–2 PM' | '2–4 PM' | '4–6 PM';

export type ShowingRating = 'Great' | 'Good' | 'Fair' | 'Poor';

export interface HourlyPoint {
  /** ISO local time in America/Toronto, e.g. "2026-12-01T10:00" */
  time: string;
  temperatureC: number;
  apparentTempC: number;
  precipitationProb: number;
  precipitationMm: number;
  windSpeedKmh: number;
  weatherCode: number;
  cloudCover: number;
}

export interface DailySummary {
  /** YYYY-MM-DD in America/Toronto */
  date: string;
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
  precipitationProbMax: number;
  precipitationSumMm: number;
  windSpeedMaxKmh: number;
  sunrise: string;
  sunset: string;
}

export interface NormalizedForecast {
  city: GTACity;
  timezone: 'America/Toronto';
  fetchedAt: string;
  daily: DailySummary[];
  hourly: HourlyPoint[];
}

export interface SlotRecommendation {
  id: string; // `${date}_${slot}`
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Tue, Dec 1"
  timeSlot: TimeSlotLabel;
  startHour: number;
  endHour: number;
  score: number; // 0-100
  rating: ShowingRating;
  reason: string; // Plain-English summary, e.g. "Dry and 12°C, light wind"
  avgTempC: number;
  maxPrecipProb: number;
  totalPrecipMm: number;
  maxWindKmh: number;
  dominantWeatherCode: number;
  conditionLabel: string;
}

export interface WeatherApiResponse {
  forecast: NormalizedForecast;
  recommendations: SlotRecommendation[];
  source: 'live' | 'cache' | 'stale-cache';
  staleReason?: string;
  lastUpdated: string;
}

export interface SavedShowingRecord {
  id: string;
  city_slug: CitySlug;
  city_name: string;
  property_address: string;
  showing_date: string;
  time_slot: TimeSlotLabel;
  agent_name: string;
  booked_score: number;
  booked_rating: ShowingRating;
  booked_summary: string;
  created_at: string;
}

export interface SavedShowingWithForecast extends SavedShowingRecord {
  currentForecast: SlotRecommendation | null;
  weatherTurnedBad: boolean;
  statusNote: string | null;
}
