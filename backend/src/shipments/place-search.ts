import { HttpException, ServiceUnavailableException } from '@nestjs/common';

interface Place {
  readonly address: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly city?: string;
}

const cache = new Map<string, { expires: number; results: Place[] }>();
let nextRequest = 0;
let searching = false;

export async function searchPublicPlaces(query: string): Promise<Place[]> {
  const key = query.toLowerCase();
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.results;
  if (searching || Date.now() < nextRequest) {
    throw new HttpException('Wait a moment before searching again.', 429);
  }

  const url = new URL(process.env.SHIPMENT_GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5', addressdetails: '1' }).toString();
  searching = true;
  nextRequest = Date.now() + 1100;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'AngularNGXS-ShipmentDemo/1.0 (https://github.com/alperen317/angular-ngxs)' },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error('Geocoder unavailable');
    const data = await response.json() as {
      display_name: string; lat: string; lon: string;
      address?: { city?: string; town?: string; village?: string; municipality?: string };
    }[];
    const results = data.map((row) => ({
      address: row.display_name, latitude: Number(row.lat), longitude: Number(row.lon),
      city: row.address?.city ?? row.address?.town ?? row.address?.village ?? row.address?.municipality,
    })).filter((row) => typeof row.address === 'string' && Math.abs(row.latitude) <= 90 &&
      Math.abs(row.longitude) <= 180);
    if (cache.size >= 200) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 86_400_000, results });
    return results;
  } catch {
    throw new ServiceUnavailableException('Place search is unavailable. Select a point on the map.');
  } finally {
    searching = false;
  }
}
