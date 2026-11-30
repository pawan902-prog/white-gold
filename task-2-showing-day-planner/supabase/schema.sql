-- White & Gold AI Solutions — Task 2: Showing Day Planner
-- Supabase PostgreSQL Schema, Constraints, Indexes, and RLS Policies

-- 1. Weather Cache Table
-- Caches Open-Meteo 7-day hourly + daily forecasts per GTA city (60-minute TTL)
CREATE TABLE IF NOT EXISTS public.weather_cache (
  city_slug TEXT PRIMARY KEY,
  city_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  forecast_json JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_weather_cache_expires_at
  ON public.weather_cache (expires_at);

-- 2. Saved Showings Table
-- Stores planned property showings and a snapshot of the forecast at booking time
CREATE TABLE IF NOT EXISTS public.saved_showings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city_slug TEXT NOT NULL,
  city_name TEXT NOT NULL,
  property_address TEXT NOT NULL CHECK (char_length(trim(property_address)) > 0 AND char_length(property_address) <= 200),
  showing_date DATE NOT NULL,
  time_slot TEXT NOT NULL CHECK (time_slot IN ('10 AM–12 PM', '12–2 PM', '2–4 PM', '4–6 PM')),
  agent_name TEXT NOT NULL CHECK (char_length(trim(agent_name)) > 0 AND char_length(agent_name) <= 100),
  booked_score INTEGER NOT NULL CHECK (booked_score BETWEEN 0 AND 100),
  booked_rating TEXT NOT NULL CHECK (booked_rating IN ('Great', 'Good', 'Fair', 'Poor')),
  booked_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_showings_upcoming
  ON public.saved_showings (showing_date ASC, created_at DESC);

-- 3. Row Level Security (RLS)
-- Enable RLS on both tables. All reads/writes are performed by Next.js server-side
-- Route Handlers using SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS safely on the server
-- and is never exposed to the browser). No anonymous direct client access is permitted.
ALTER TABLE public.weather_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_showings ENABLE ROW LEVEL SECURITY;

-- Explicit deny-all for anon/authenticated roles (service_role bypasses RLS)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'weather_cache' AND policyname = 'deny_anon_weather_cache'
  ) THEN
    CREATE POLICY deny_anon_weather_cache ON public.weather_cache
      FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'saved_showings' AND policyname = 'deny_anon_saved_showings'
  ) THEN
    CREATE POLICY deny_anon_saved_showings ON public.saved_showings
      FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  END IF;
END $$;
