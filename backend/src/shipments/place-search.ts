import { HttpException, ServiceUnavailableException } from '@nestjs/common';

interface Place {
  readonly address: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly city?: string;
}

interface ProviderPlace {
  display_name: string;
  lat: string;
  lon: string;
  address?: { city?: string; town?: string; village?: string; municipality?: string };
}

const cache = new Map<string, { expires: number; results: Place[] }>();
let nextRequest = 0;
let searching = false;

function readPlace(row: ProviderPlace): Place {
  return {
    address: row.display_name,
    latitude: Number(row.lat),
    longitude: Number(row.lon),
    city: row.address?.city ?? row.address?.town ?? row.address?.village ?? row.address?.municipality,
  };
}

async function requestPlaces(url: URL, reverse = false): Promise<Place[]> {
  const key = url.href.toLowerCase();
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.results;
  if (searching || Date.now() < nextRequest) {
    throw new HttpException('Wait a moment before searching again.', 429);
  }
  searching = true;
  nextRequest = Date.now() + 1100;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'AngularNGXS-ShipmentDemo/1.0 (https://github.com/alperen317/angular-ngxs)' },
      signal: AbortSignal.timeout(7000),
    });
    if (reverse && response.status === 404) return [];
    if (!response.ok) throw new Error('Geocoder unavailable');
    const data = await response.json();
    const rows: ProviderPlace[] = reverse ? [data] : data;
    const results = rows.map(readPlace).filter((row) => typeof row.address === 'string' &&
      Math.abs(row.latitude) <= 90 && Math.abs(row.longitude) <= 180);
    if (cache.size >= 200) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
    cache.set(key, { expires: Date.now() + 86_400_000, results });
    return results;
  } catch {
    throw new ServiceUnavailableException('Place lookup is unavailable.');
  } finally {
    searching = false;
  }
}

export function searchPublicPlaces(query: string): Promise<Place[]> {
  const url = new URL(process.env.SHIPMENT_GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5', addressdetails: '1' }).toString();
  return requestPlaces(url);
}

export async function resolvePublicPlace(latitude: number, longitude: number): Promise<Place | null> {
  const url = new URL(process.env.SHIPMENT_REVERSE_GEOCODER_URL ??
    new URL('./reverse', process.env.SHIPMENT_GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search'));
  url.search = new URLSearchParams({
    lat: String(latitude), lon: String(longitude), format: 'jsonv2', addressdetails: '1',
  }).toString();
  const [match] = await requestPlaces(url, true);
  // Use the pin position, even if the provider returns a nearby object's center.
  return match ? { ...match, latitude, longitude } : null;
}
