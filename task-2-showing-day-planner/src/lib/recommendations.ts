import type {
  DailySummary,
  HourlyPoint,
  NormalizedForecast,
  ShowingRating,
  SlotRecommendation,
  TimeSlotLabel,
} from './types';
import { describeWeatherCode } from './weatherCodes';

export interface TimeSlotDefinition {
  label: TimeSlotLabel;
  startHour: number;
  endHour: number;
}

export const DAYTIME_SLOTS: TimeSlotDefinition[] = [
  { label: '10 AM–12 PM', startHour: 10, endHour: 12 },
  { label: '12–2 PM', startHour: 12, endHour: 14 },
  { label: '2–4 PM', startHour: 14, endHour: 16 },
  { label: '4–6 PM', startHour: 16, endHour: 18 },
];

export function formatTorontoDayLabel(dateStr: string): string {
  // Parse YYYY-MM-DD safely at noon UTC to avoid off-by-one day shifts
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(utcDate);
}

export function getRatingFromScore(score: number): ShowingRating {
  if (score >= 80) return 'Great';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Fair';
  return 'Poor';
}

function parseLocalHour(isoLocal: string): number {
  const timePart = isoLocal.split('T')[1] ?? '00:00';
  return Number(timePart.split(':')[0]);
}

function parseSunsetDecimalHour(sunsetIso: string | undefined): number | null {
  if (!sunsetIso || !sunsetIso.includes('T')) return null;
  const [, timePart] = sunsetIso.split('T');
  const [h, m] = timePart.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h + m / 60;
}

export function scoreSlotHours(
  date: string,
  slot: TimeSlotDefinition,
  hours: HourlyPoint[],
  daily?: DailySummary
): SlotRecommendation {
  if (hours.length === 0) {
    return {
      id: `${date}_${slot.label}`,
      date,
      dayLabel: formatTorontoDayLabel(date),
      timeSlot: slot.label,
      startHour: slot.startHour,
      endHour: slot.endHour,
      score: 50,
      rating: 'Fair',
      reason: 'Forecast details unavailable for this window',
      avgTempC: 0,
      maxPrecipProb: 0,
      totalPrecipMm: 0,
      maxWindKmh: 0,
      dominantWeatherCode: 3,
      conditionLabel: 'Unavailable',
    };
  }

  const avgTempC = Math.round(
    hours.reduce((sum, h) => sum + h.temperatureC, 0) / hours.length
  );
  const maxPrecipProb = Math.max(...hours.map((h) => h.precipitationProb));
  const totalPrecipMm = Number(
    hours.reduce((sum, h) => sum + h.precipitationMm, 0).toFixed(1)
  );
  const maxWindKmh = Math.round(Math.max(...hours.map((h) => h.windSpeedKmh)));

  // Pick the most impactful weather code within the 2-hour window
  let dominantWeatherCode = hours[0].weatherCode;
  let worstCodePenalty = describeWeatherCode(dominantWeatherCode).penalty;
  for (const h of hours) {
    const info = describeWeatherCode(h.weatherCode);
    if (info.penalty > worstCodePenalty) {
      worstCodePenalty = info.penalty;
      dominantWeatherCode = h.weatherCode;
    }
  }
  const codeInfo = describeWeatherCode(dominantWeatherCode);

  let score = 100;

  // 1. Weather condition / sky penalty
  score -= codeInfo.penalty;

  // 2. Precipitation probability & volume penalty (avoid double-penalizing light codes too harshly)
  if (totalPrecipMm >= 2.0) {
    score -= 22;
  } else if (totalPrecipMm >= 0.3) {
    score -= 10;
  } else if (maxPrecipProb >= 60 && codeInfo.penalty < 15) {
    score -= 18;
  } else if (maxPrecipProb >= 30 && codeInfo.penalty < 10) {
    score -= 8;
  }

  // 3. Temperature comfort for property showings (curb appeal + walking in/out)
  if (avgTempC < -5) {
    score -= 26;
  } else if (avgTempC <= 2) {
    score -= 14;
  } else if (avgTempC <= 9) {
    score -= 6;
  } else if (avgTempC >= 30) {
    score -= 16;
  } else if (avgTempC >= 25) {
    score -= 6;
  }

  // 4. Wind speed penalty
  if (maxWindKmh >= 50) {
    score -= 28;
  } else if (maxWindKmh >= 35) {
    score -= 18;
  } else if (maxWindKmh >= 20) {
    score -= 8;
  }

  // 5. Daylight penalty if sunset falls inside or before the slot
  const sunsetHour = parseSunsetDecimalHour(daily?.sunset);
  const darkEarly = sunsetHour !== null && sunsetHour < slot.endHour - 0.5;
  if (darkEarly) {
    score -= 12;
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const rating = getRatingFromScore(clampedScore);

  const reason = buildPlainEnglishReason({
    avgTempC,
    maxPrecipProb,
    totalPrecipMm,
    maxWindKmh,
    conditionLabel: codeInfo.label,
    severity: codeInfo.severity,
    darkEarly,
  });

  return {
    id: `${date}_${slot.label}`,
    date,
    dayLabel: formatTorontoDayLabel(date),
    timeSlot: slot.label,
    startHour: slot.startHour,
    endHour: slot.endHour,
    score: clampedScore,
    rating,
    reason,
    avgTempC,
    maxPrecipProb,
    totalPrecipMm,
    maxWindKmh,
    dominantWeatherCode,
    conditionLabel: codeInfo.label,
  };
}

function buildPlainEnglishReason(params: {
  avgTempC: number;
  maxPrecipProb: number;
  totalPrecipMm: number;
  maxWindKmh: number;
  conditionLabel: string;
  severity: string;
  darkEarly: boolean;
}): string {
  const {
    avgTempC,
    maxPrecipProb,
    totalPrecipMm,
    maxWindKmh,
    conditionLabel,
    severity,
    darkEarly,
  } = params;

  const parts: string[] = [];

  if (severity === 'storm' || severity === 'rain' || severity === 'snow' || severity === 'drizzle') {
    parts.push(`${conditionLabel} (${maxPrecipProb}% chance)`);
  } else if (totalPrecipMm < 0.2 && maxPrecipProb < 25) {
    parts.push('Dry');
  } else if (maxPrecipProb >= 30) {
    parts.push(`${conditionLabel}, ${maxPrecipProb}% precip`);
  } else {
    parts.push(conditionLabel);
  }

  parts.push(`${avgTempC}°C`);

  if (maxWindKmh >= 35) {
    parts.push(`strong wind (${maxWindKmh} km/h)`);
  } else if (maxWindKmh >= 20) {
    parts.push('breezy');
  } else {
    parts.push('light wind');
  }

  if (darkEarly) {
    parts.push('gets dark early');
  }

  // Format nicely: "Dry and 12°C, light wind"
  if (parts.length >= 3) {
    const firstTwo = `${parts[0]} and ${parts[1]}`;
    const rest = parts.slice(2).join(', ');
    return `${firstTwo}, ${rest}`;
  }
  return parts.join(', ');
}

export function buildRecommendations(
  forecast: NormalizedForecast,
  nowTorontoDate?: string
): SlotRecommendation[] {
  const dailyMap = new Map<string, DailySummary>();
  for (const d of forecast.daily) {
    dailyMap.set(d.date, d);
  }

  // Group hourly points by YYYY-MM-DD
  const hourlyByDate = new Map<string, HourlyPoint[]>();
  for (const h of forecast.hourly) {
    const dateKey = h.time.split('T')[0];
    const list = hourlyByDate.get(dateKey) ?? [];
    list.push(h);
    hourlyByDate.set(dateKey, list);
  }

  const todayStr =
    nowTorontoDate ??
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

  const currentTorontoHour = Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      hour: '2-digit',
      hour12: false,
    }).format(new Date())
  );

  const recommendations: SlotRecommendation[] = [];

  for (const d of forecast.daily) {
    if (d.date < todayStr) continue;
    const dayHours = hourlyByDate.get(d.date) ?? [];

    for (const slot of DAYTIME_SLOTS) {
      // Skip slots that have already ended today in Toronto time
      if (d.date === todayStr && !nowTorontoDate && currentTorontoHour >= slot.endHour) {
        continue;
      }

      const slotHours = dayHours.filter((h) => {
        const hr = parseLocalHour(h.time);
        return hr >= slot.startHour && hr < slot.endHour;
      });

      recommendations.push(scoreSlotHours(d.date, slot, slotHours, dailyMap.get(d.date)));
    }
  }

  // Rank from best to worst (tie-break by earlier date/time)
  return recommendations.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.startHour - b.startHour;
  });
}

export function hasWeatherTurnedBad(
  bookedRating: ShowingRating,
  bookedScore: number,
  currentSlot: SlotRecommendation | null
): { turnedBad: boolean; note: string | null } {
  if (!currentSlot) {
    return { turnedBad: false, note: null };
  }

  if (currentSlot.rating === 'Poor' && bookedRating !== 'Poor') {
    return {
      turnedBad: true,
      note: `Forecast dropped from ${bookedRating} (${bookedScore}) to Poor (${currentSlot.score}): ${currentSlot.reason}`,
    };
  }

  if (bookedScore - currentSlot.score >= 25 && (currentSlot.rating === 'Fair' || currentSlot.rating === 'Poor')) {
    return {
      turnedBad: true,
      note: `Conditions worsened since booking (${bookedScore} → ${currentSlot.score}): ${currentSlot.reason}`,
    };
  }

  return { turnedBad: false, note: null };
}
