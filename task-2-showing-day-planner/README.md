# Showing Day Planner — White & Gold AI Solutions (Task 2)

A mobile-friendly web app for GTA realtors to check the 7-day weather outlook, see ranked daytime showing windows in Toronto time (`America/Toronto`), and save planned showings with automatic bad-weather alerts.

- **Developer:** Pawan Mehra
- **Live App (Vercel):** _Add your Vercel URL after deploying_
- **GitHub Repository:** https://github.com/pawanmehra890/white-gold
- **Video Walkthrough:** _Add your 5–10 minute Loom/YouTube link_

---

## Running Locally & Running Tests

### 1. Prerequisites
- Node.js 20+
- A free [Supabase](https://supabase.com) project (run `supabase/schema.sql` in the Supabase SQL Editor)

### 2. Setup
```bash
npm install
cp .env.example .env.local
```
Fill in `.env.local`:
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```
> **Security note:** `SUPABASE_SERVICE_ROLE_KEY` is only ever read inside server-side Route Handlers (`src/app/api/**`). It is never exposed to the browser, and RLS on `weather_cache` and `saved_showings` denies direct `anon` access.

### 3. Run the App & Tests
```bash
npm run dev      # Start local dev server at http://localhost:3000
npm test         # Run unit tests for the recommendation & alert logic (Vitest)
npm run build    # Verify production build
```

---

## How Good vs. Bad Showing Slots Are Scored

Each day is evaluated across four daytime windows in `America/Toronto` time: **10 AM–12 PM**, **12–2 PM**, **2–4 PM**, and **4–6 PM**. Every slot starts at **100 points** and loses points for conditions that hurt open-house turnout, muddy floors, or exterior photos:

1. **Precipitation & Sky Conditions:** Heavy rain, snow, freezing rain, or thunderstorms subtract 46–68 points; light rain/drizzle subtracts 14–26 points; high rain probability (`>= 60%`) without heavy volume still deducts 18 points.
2. **Temperature Comfort:** `10°C – 24°C` has 0 penalty. Cool (`3°C – 9°C`) or warm (`25°C – 29°C`) deducts 6 points; cold (`-5°C – 2°C`) or hot (`>= 30°C`) deducts 14–16 points; below `-5°C` deducts 26 points.
3. **Wind Speed:** Light wind (`< 20 km/h`) has 0 penalty; breezy (`20–34 km/h`) deducts 8; windy (`35–49 km/h`) deducts 18; `>= 50 km/h` deducts 28.
4. **Daylight (Winter Sunset):** If sunset falls before the end of a slot (e.g., `4–6 PM` in late fall/winter in the GTA), 12 points are deducted and `"gets dark early"` is added to the reason.

**Ratings:** `80–100 = Great`, `60–79 = Good`, `40–59 = Fair`, `0–39 = Poor`.

**Saved Showing Alerts:** When an agent saves a showing, we snapshot `booked_score`, `booked_rating`, and `booked_summary`. On every load, we compare against the current forecast for that city/date/slot and flag the showing if it drops to `Poor` or drops by `25+` points into `Fair`/`Poor`.

---

## Weather Caching & Open-Meteo Usage

- **Cache TTL:** **60 minutes** in the Supabase `weather_cache` table (keyed by `city_slug`).
- **Why 60 minutes:** 7-day forecasts don't change minute-by-minute. Caching for 1 hour keeps page loads fast and avoids hitting Open-Meteo on every visit, while still catching meaningful forecast shifts before a showing.
- **Graceful Failure:** If Open-Meteo is slow (>8s timeout) or down, the server falls back to the most recent cached forecast in `weather_cache` (`source: "stale-cache"`) and displays a plain-English banner so realtors still see their last forecast and all saved showings.

---

## Assumptions & What I'd Do Next

- **City coordinates:** Coordinates for Toronto, Brampton, Mississauga, Vaughan, Oakville, and Milton are hard-coded in `src/lib/cities.ts` for zero-latency lookups without an extra geocoding round-trip.
- **No login:** Per the brief, no authentication is used; team showings are shared across the office.
- **Next steps with more time:** Add email/SMS reminders when a saved showing's weather turns bad, support custom GTA addresses via Open-Meteo Geocoding, and add calendar `.ics` export for booked showings.

---

## How AI Tools Were Used

- Used AI coding assistance to scaffold Next.js Route Handlers, Tailwind mobile layouts, and Vitest test cases.
- **What AI got wrong / had to be fixed:** Early date-label formatting parsed `YYYY-MM-DD` strings with `new Date("2026-12-01")`, which treats the string as UTC midnight and shifts the displayed day backward by 1 day in `America/Toronto` (`UTC-5`). Fixed `formatTorontoDayLabel` in `src/lib/recommendations.ts` to construct `Date.UTC(year, month - 1, day, 12, 0, 0)` so dates never shift across timezones.
