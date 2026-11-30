'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  Home,
  MapPin,
  RefreshCw,
  Sun,
  Trash2,
  User,
  Wind,
} from 'lucide-react';
import { DEFAULT_CITY_SLUG, GTA_CITIES } from '@/lib/cities';
import { DAYTIME_SLOTS, formatTorontoDayLabel } from '@/lib/recommendations';
import type {
  CitySlug,
  SavedShowingWithForecast,
  ShowingRating,
  SlotRecommendation,
  TimeSlotLabel,
  WeatherApiResponse,
} from '@/lib/types';
import { describeWeatherCode } from '@/lib/weatherCodes';

function WeatherIcon({ code, className = 'w-5 h-5' }: { code: number; className?: string }) {
  const { severity } = describeWeatherCode(code);
  switch (severity) {
    case 'clear':
      return <Sun className={`${className} text-amber-500`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-purple-600`} />;
    case 'rain':
    case 'drizzle':
      return <CloudRain className={`${className} text-sky-600`} />;
    case 'snow':
      return <CloudSnow className={`${className} text-cyan-600`} />;
    default:
      return <Cloud className={`${className} text-slate-500`} />;
  }
}

function ratingBadgeClasses(rating: ShowingRating): string {
  switch (rating) {
    case 'Great':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Good':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'Fair':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Poor':
      return 'bg-rose-100 text-rose-800 border-rose-200';
  }
}

function formatLastUpdated(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'recently';
  }
}

export default function ShowingPlannerClient() {
  const [selectedCity, setSelectedCity] = useState<CitySlug>(DEFAULT_CITY_SLUG);
  const [weatherData, setWeatherData] = useState<WeatherApiResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);
  const [showAllSlots, setShowAllSlots] = useState<boolean>(false);

  const [showings, setShowings] = useState<SavedShowingWithForecast[]>([]);
  const [showingsLoading, setShowingsLoading] = useState<boolean>(true);
  const [showingsError, setShowingsError] = useState<string | null>(null);

  // Booking form state
  const [propertyAddress, setPropertyAddress] = useState('');
  const [bookingCity, setBookingCity] = useState<CitySlug>(DEFAULT_CITY_SLUG);
  const [bookingDate, setBookingDate] = useState('');
  const [bookingSlot, setBookingSlot] = useState<TimeSlotLabel>('12–2 PM');
  const [agentName, setAgentName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const bookingSectionRef = useRef<HTMLElement | null>(null);

  const fetchWeather = useCallback(async (city: CitySlug, forceRefresh = false) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const qs = forceRefresh ? `city=${city}&refresh=1` : `city=${city}`;
      const res = await fetch(`/api/weather?${qs}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not load weather forecast.');
      }
      setWeatherData(json as WeatherApiResponse);
      setSelectedDateFilter(null);
      setShowAllSlots(false);
    } catch (err) {
      setWeatherError(
        err instanceof Error
          ? err.message
          : 'Weather service is temporarily unavailable. Please try again.'
      );
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const fetchShowings = useCallback(async () => {
    setShowingsLoading(true);
    setShowingsError(null);
    try {
      const res = await fetch('/api/showings');
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not load saved showings.');
      }
      setShowings((json.showings ?? []) as SavedShowingWithForecast[]);
    } catch (err) {
      setShowingsError(
        err instanceof Error ? err.message : 'Unable to load saved showings.'
      );
    } finally {
      setShowingsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWeather(selectedCity);
    setBookingCity(selectedCity);
  }, [selectedCity, fetchWeather]);

  useEffect(() => {
    fetchShowings();
  }, [fetchShowings]);

  // Default booking date to the first available forecast day
  useEffect(() => {
    if (!bookingDate && weatherData?.forecast.daily.length) {
      setBookingDate(weatherData.forecast.daily[0].date);
    }
  }, [bookingDate, weatherData]);

  const filteredRecommendations = useMemo(() => {
    const all = weatherData?.recommendations ?? [];
    if (selectedDateFilter) {
      return all.filter((r) => r.date === selectedDateFilter);
    }
    return showAllSlots ? all : all.slice(0, 6);
  }, [weatherData, selectedDateFilter, showAllSlots]);

  const flaggedShowingsCount = useMemo(
    () => showings.filter((s) => s.weatherTurnedBad).length,
    [showings]
  );

  function handleBookFromSlot(slot: SlotRecommendation) {
    setBookingCity(selectedCity);
    setBookingDate(slot.date);
    setBookingSlot(slot.timeSlot);
    setFormFeedback(null);
    bookingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSaveShowing(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormFeedback(null);

    try {
      const res = await fetch('/api/showings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citySlug: bookingCity,
          propertyAddress,
          showingDate: bookingDate,
          timeSlot: bookingSlot,
          agentName,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Could not save showing.');
      }

      setPropertyAddress('');
      setFormFeedback({
        type: 'success',
        message: 'Showing saved! Everyone on the team can now see it below.',
      });
      await fetchShowings();
    } catch (err) {
      setFormFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not save showing.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteShowing(id: string) {
    try {
      const res = await fetch(`/api/showings?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setShowings((prev) => prev.filter((s) => s.id !== id));
      }
    } catch {
      // Non-blocking
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3.5 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-white font-bold text-sm">
                WG
              </span>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Showing Day Planner
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              GTA open-house &amp; showing weather guide (Toronto time)
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {weatherData && (
              <span className="text-xs text-slate-500 bg-slate-100 px-2.5 py-1.5 rounded-full">
                Updated {formatLastUpdated(weatherData.lastUpdated)} ET
                {weatherData.source === 'cache' ? ' • Cached' : ''}
              </span>
            )}
            <button
              type="button"
              onClick={() => fetchWeather(selectedCity, true)}
              disabled={weatherLoading}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* City Picker */}
        <div className="max-w-5xl mx-auto px-4 pb-3 sm:px-6">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <MapPin className="w-4 h-4 text-amber-600 shrink-0 mr-1" />
            {GTA_CITIES.map((city) => {
              const active = city.slug === selectedCity;
              return (
                <button
                  key={city.slug}
                  type="button"
                  onClick={() => setSelectedCity(city.slug)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {city.name}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 sm:px-6 space-y-8">
        {/* Stale-cache warning */}
        {weatherData?.source === 'stale-cache' && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-900">
              <p className="font-semibold">Showing saved forecast</p>
              <p className="text-amber-800 mt-0.5">{weatherData.staleReason}</p>
            </div>
          </div>
        )}

        {/* Weather Error State (no cache available) */}
        {weatherError && !weatherLoading && (
          <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xs">
            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
            <h2 className="text-base font-semibold text-slate-900">
              Weather forecast temporarily unavailable
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              {weatherError} Your saved showings below are still available.
            </p>
            <button
              type="button"
              onClick={() => fetchWeather(selectedCity, true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Try Again
            </button>
          </div>
        )}

        {/* Weather Loading Skeleton */}
        {weatherLoading && (
          <div className="space-y-6 animate-pulse">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="h-28 rounded-xl bg-slate-200" />
              ))}
            </div>
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl bg-slate-200" />
              ))}
            </div>
          </div>
        )}

        {/* 7-Day Week Ahead */}
        {!weatherLoading && !weatherError && weatherData && (
          <>
            <section aria-labelledby="week-ahead-heading">
              <div className="flex items-center justify-between mb-3">
                <h2
                  id="week-ahead-heading"
                  className="text-base sm:text-lg font-semibold text-slate-900"
                >
                  Week Ahead in {weatherData.forecast.city.name}
                </h2>
                {selectedDateFilter && (
                  <button
                    type="button"
                    onClick={() => setSelectedDateFilter(null)}
                    className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
                  >
                    Clear day filter
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {weatherData.forecast.daily.map((day) => {
                  const isSelected = selectedDateFilter === day.date;
                  const info = describeWeatherCode(day.weatherCode);
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() =>
                        setSelectedDateFilter(isSelected ? null : day.date)
                      }
                      className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-200'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">
                          {formatTorontoDayLabel(day.date)}
                        </span>
                        <WeatherIcon code={day.weatherCode} className="w-4 h-4" />
                      </div>
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-lg font-bold text-slate-900">
                          {day.tempMaxC}°
                        </span>
                        <span className="text-xs text-slate-500">
                          / {day.tempMinC}°C
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {info.label}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-0.5">
                          <Droplets className="w-3 h-3 text-sky-500" />
                          {day.precipitationProbMax}%
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Wind className="w-3 h-3 text-slate-400" />
                          {day.windSpeedMaxKmh} km/h
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Showing Recommendations (Ranked Best to Worst) */}
            <section aria-labelledby="recommendations-heading">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div>
                  <h2
                    id="recommendations-heading"
                    className="text-base sm:text-lg font-semibold text-slate-900"
                  >
                    {selectedDateFilter
                      ? `Daytime Slots for ${formatTorontoDayLabel(selectedDateFilter)}`
                      : 'Best Times for a Showing'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Ranked best to worst based on rain, temperature, wind, and daylight.
                  </p>
                </div>

                {!selectedDateFilter && weatherData.recommendations.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSlots((v) => !v)}
                    className="self-start sm:self-auto text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    {showAllSlots
                      ? 'Show Top 6 Only'
                      : `Show All ${weatherData.recommendations.length} Slots`}
                  </button>
                )}
              </div>

              {filteredRecommendations.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
                  No upcoming daytime slots left for this day.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredRecommendations.map((slot, index) => (
                    <div
                      key={slot.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 shrink-0">
                          <WeatherIcon code={slot.dominantWeatherCode} className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            {!selectedDateFilter && index === 0 && (
                              <span className="text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                Top Pick
                              </span>
                            )}
                            <span className="font-semibold text-slate-900 text-sm sm:text-base">
                              {slot.dayLabel} · {slot.timeSlot}
                            </span>
                            <span
                              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${ratingBadgeClasses(
                                slot.rating
                              )}`}
                            >
                              {slot.rating} ({slot.score}/100)
                            </span>
                          </div>
                          <p className="text-sm text-slate-600 mt-1">{slot.reason}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBookFromSlot(slot)}
                        className="self-start sm:self-center shrink-0 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Plan Showing
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Saved Showings + Booking Form */}
        <section
          ref={bookingSectionRef}
          aria-labelledby="saved-showings-heading"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2"
        >
          {/* Save a Planned Showing Form */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs h-fit">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900">
              Save a Planned Showing
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Save it here so the team can see it and get alerted if the forecast turns bad.
            </p>

            <form onSubmit={handleSaveShowing} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Property Address
                </label>
                <div className="relative">
                  <Home className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    maxLength={200}
                    placeholder="e.g. 42 Queen St W, Brampton"
                    value={propertyAddress}
                    onChange={(e) => setPropertyAddress(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    City
                  </label>
                  <select
                    value={bookingCity}
                    onChange={(e) => setBookingCity(e.target.value as CitySlug)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    {GTA_CITIES.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Time Slot (ET)
                  </label>
                  <select
                    value={bookingSlot}
                    onChange={(e) => setBookingSlot(e.target.value as TimeSlotLabel)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    {DAYTIME_SLOTS.map((s) => (
                      <option key={s.label} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Agent Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      maxLength={100}
                      placeholder="e.g. Pawan"
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
              </div>

              {formFeedback && (
                <div
                  className={`text-xs rounded-lg p-2.5 flex items-center gap-2 ${
                    formFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {formFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{formFeedback.message}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving Showing...' : 'Save Planned Showing'}
              </button>
            </form>
          </div>

          {/* Upcoming Saved Showings List */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2
                  id="saved-showings-heading"
                  className="text-base sm:text-lg font-semibold text-slate-900"
                >
                  Upcoming Saved Showings
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Live forecast check for every scheduled team showing.
                </p>
              </div>
              {flaggedShowingsCount > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {flaggedShowingsCount} Weather Alert{flaggedShowingsCount > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {showingsLoading ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-24 rounded-xl bg-slate-200" />
                <div className="h-24 rounded-xl bg-slate-200" />
              </div>
            ) : showingsError ? (
              <div className="rounded-xl border border-rose-200 bg-white p-5 text-sm text-rose-700">
                {showingsError}
              </div>
            ) : showings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-800">
                  No upcoming showings saved yet
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Pick a recommended slot above or fill out the form to save your first showing.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {showings.map((showing) => (
                  <div
                    key={showing.id}
                    className={`rounded-xl border p-4 bg-white shadow-2xs ${
                      showing.weatherTurnedBad
                        ? 'border-rose-300 ring-1 ring-rose-200'
                        : 'border-slate-200'
                    }`}
                  >
                    {showing.weatherTurnedBad && (
                      <div className="mb-3 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 flex items-start gap-2 text-xs text-rose-800">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">Weather turned bad since booking: </span>
                          <span>{showing.statusNote}</span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-900 text-sm sm:text-base">
                          {showing.property_address}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {showing.city_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatTorontoDayLabel(showing.showing_date)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {showing.time_slot}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            {showing.agent_name}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteShowing(showing.id)}
                        title="Remove showing"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                      {showing.currentForecast ? (
                        <>
                          <div className="flex items-center gap-2">
                            <WeatherIcon
                              code={showing.currentForecast.dominantWeatherCode}
                              className="w-4 h-4"
                            />
                            <span className="text-slate-700 font-medium">
                              Current forecast: {showing.currentForecast.reason}
                            </span>
                          </div>
                          <span
                            className={`font-semibold px-2 py-0.5 rounded-full border ${ratingBadgeClasses(
                              showing.currentForecast.rating
                            )}`}
                          >
                            {showing.currentForecast.rating} ({showing.currentForecast.score}/100)
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-500">
                          Booked at {showing.booked_rating} ({showing.booked_score}/100) ·{' '}
                          {showing.booked_summary}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
