import type { CitySlug, GTACity } from './types';

export const GTA_CITIES: GTACity[] = [
  { slug: 'toronto', name: 'Toronto', latitude: 43.6532, longitude: -79.3832 },
  { slug: 'brampton', name: 'Brampton', latitude: 43.7315, longitude: -79.7624 },
  { slug: 'mississauga', name: 'Mississauga', latitude: 43.589, longitude: -79.6441 },
  { slug: 'vaughan', name: 'Vaughan', latitude: 43.8361, longitude: -79.4983 },
  { slug: 'oakville', name: 'Oakville', latitude: 43.4675, longitude: -79.6877 },
  { slug: 'milton', name: 'Milton', latitude: 43.5183, longitude: -79.8774 },
];

export const DEFAULT_CITY_SLUG: CitySlug = 'brampton';

export function getCityBySlug(slug: string | null | undefined): GTACity {
  if (!slug) {
    return GTA_CITIES.find((c) => c.slug === DEFAULT_CITY_SLUG)!;
  }
  const normalized = slug.toLowerCase().trim() as CitySlug;
  return GTA_CITIES.find((c) => c.slug === normalized) ?? GTA_CITIES[1];
}
