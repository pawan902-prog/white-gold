import { NextResponse } from 'next/server';
import { getCityBySlug } from '@/lib/cities';
import { DAYTIME_SLOTS, hasWeatherTurnedBad } from '@/lib/recommendations';
import { getSupabaseServer } from '@/lib/supabaseServer';
import type {
  SavedShowingRecord,
  SavedShowingWithForecast,
  ShowingRating,
  TimeSlotLabel,
} from '@/lib/types';
import { getForecastForCity } from '@/lib/weatherService';

const VALID_SLOTS = new Set<TimeSlotLabel>(DAYTIME_SLOTS.map((s) => s.label));

// Fallback in-memory store when Supabase env vars are not yet configured locally
const memoryShowings: SavedShowingRecord[] = [];

function getTorontoTodayString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function GET() {
  const today = getTorontoTodayString();
  const supabase = getSupabaseServer();

  let rows: SavedShowingRecord[] = [];
  let storage: 'supabase' | 'memory' = 'memory';

  if (supabase) {
    storage = 'supabase';
    const { data, error } = await supabase
      .from('saved_showings')
      .select('*')
      .gte('showing_date', today)
      .order('showing_date', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: 'Unable to load saved showings right now.' },
        { status: 500 }
      );
    }
    rows = (data ?? []) as SavedShowingRecord[];
  } else {
    rows = memoryShowings
      .filter((s) => s.showing_date >= today)
      .sort((a, b) => a.showing_date.localeCompare(b.showing_date));
  }

  // Group forecast lookups by city so we only check each city once per request
  const uniqueCities = Array.from(new Set(rows.map((r) => r.city_slug)));
  const forecastMap = new Map<string, Awaited<ReturnType<typeof getForecastForCity>> | null>();

  await Promise.all(
    uniqueCities.map(async (slug) => {
      try {
        const res = await getForecastForCity(slug);
        forecastMap.set(slug, res);
      } catch {
        forecastMap.set(slug, null);
      }
    })
  );

  const enriched: SavedShowingWithForecast[] = rows.map((row) => {
    const cityWeather = forecastMap.get(row.city_slug);
    const currentSlot =
      cityWeather?.recommendations.find(
        (rec) => rec.date === row.showing_date && rec.timeSlot === row.time_slot
      ) ?? null;

    const { turnedBad, note } = hasWeatherTurnedBad(
      row.booked_rating,
      row.booked_score,
      currentSlot
    );

    return {
      ...row,
      currentForecast: currentSlot,
      weatherTurnedBad: turnedBad,
      statusNote: note,
    };
  });

  return NextResponse.json({ showings: enriched, storage }, { status: 200 });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const city = getCityBySlug(String(body.citySlug ?? ''));
  const propertyAddress = String(body.propertyAddress ?? '').trim();
  const showingDate = String(body.showingDate ?? '').trim();
  const timeSlot = String(body.timeSlot ?? '').trim() as TimeSlotLabel;
  const agentName = String(body.agentName ?? '').trim();

  if (!propertyAddress || propertyAddress.length > 200) {
    return NextResponse.json(
      { error: 'Please enter a valid property address (up to 200 characters).' },
      { status: 400 }
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(showingDate)) {
    return NextResponse.json(
      { error: 'Please choose a valid showing date.' },
      { status: 400 }
    );
  }
  if (!VALID_SLOTS.has(timeSlot)) {
    return NextResponse.json(
      { error: 'Please choose a valid daytime time slot.' },
      { status: 400 }
    );
  }
  if (!agentName || agentName.length > 100) {
    return NextResponse.json(
      { error: 'Please enter the agent name (up to 100 characters).' },
      { status: 400 }
    );
  }

  // Snapshot the forecast at booking time so we can detect if weather turns bad later
  let bookedScore = 70;
  let bookedRating: ShowingRating = 'Good';
  let bookedSummary = 'Forecast unavailable when booked';

  try {
    const cityWeather = await getForecastForCity(city.slug);
    const matched = cityWeather.recommendations.find(
      (r) => r.date === showingDate && r.timeSlot === timeSlot
    );
    if (matched) {
      bookedScore = matched.score;
      bookedRating = matched.rating;
      bookedSummary = matched.reason;
    }
  } catch {
    // Allow saving the showing even if Open-Meteo is temporarily down
  }

  const supabase = getSupabaseServer();
  if (supabase) {
    const { data, error } = await supabase
      .from('saved_showings')
      .insert({
        city_slug: city.slug,
        city_name: city.name,
        property_address: propertyAddress,
        showing_date: showingDate,
        time_slot: timeSlot,
        agent_name: agentName,
        booked_score: bookedScore,
        booked_rating: bookedRating,
        booked_summary: bookedSummary,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Could not save showing. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ showing: data }, { status: 201 });
  }

  const created: SavedShowingRecord = {
    id: crypto.randomUUID(),
    city_slug: city.slug,
    city_name: city.name,
    property_address: propertyAddress,
    showing_date: showingDate,
    time_slot: timeSlot,
    agent_name: agentName,
    booked_score: bookedScore,
    booked_rating: bookedRating,
    booked_summary: bookedSummary,
    created_at: new Date().toISOString(),
  };
  memoryShowings.push(created);

  return NextResponse.json({ showing: created }, { status: 201 });
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Showing ID is required.' }, { status: 400 });
  }

  const supabase = getSupabaseServer();
  if (supabase) {
    const { error } = await supabase.from('saved_showings').delete().eq('id', id);
    if (error) {
      return NextResponse.json(
        { error: 'Could not delete showing.' },
        { status: 500 }
      );
    }
    return NextResponse.json({ deleted: true }, { status: 200 });
  }

  const idx = memoryShowings.findIndex((s) => s.id === id);
  if (idx !== -1) {
    memoryShowings.splice(idx, 1);
  }
  return NextResponse.json({ deleted: true }, { status: 200 });
}
