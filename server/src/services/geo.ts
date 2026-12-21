export const CITY_CENTERS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: '100 Feet Road, Indiranagar, Bengaluru 560038',
  },
  Mumbai: {
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: 'Pali Hill, Bandra West, Mumbai 400050',
  },
  Delhi: {
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: 'Middle Circle, Connaught Place, New Delhi 110001',
  },
  Hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: 'Road No. 36, Jubilee Hills, Hyderabad 500033',
  },
  Chennai: {
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: 'Khader Nawaz Khan Road, Nungambakkam, Chennai 600006',
  },
  Pune: {
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: 'North Main Road, Koregaon Park, Pune 411001',
  },
};

export const SUPPORTED_CITIES = Object.keys(CITY_CENTERS);

export function normalizeCity(city?: string): string {
  if (!city) return 'Bengaluru';
  const low = city.trim().toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    bom: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
  };
  if (aliases[low]) return aliases[low];
  const exact = SUPPORTED_CITIES.find((c) => c.toLowerCase() === low);
  return exact ?? 'Bengaluru';
}

export function getCityCenter(city: string): { lat: number; lng: number; defaultAddress: string } {
  const normalized = normalizeCity(city);
  return CITY_CENTERS[normalized] ?? CITY_CENTERS.Bengaluru;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Travel time model for urban Indian delivery:
 * ~3 min/km (20 km/h average scooter speed) + 4 min pickup buffer, capped at realistic range.
 */
export function calculateTravelMinutes(distanceKm: number): number {
  return Math.max(5, Math.min(45, Math.round(4 + distanceKm * 2.5)));
}

export function calculateEtaMinutes(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = haversineKm(restLat, restLng, userLat, userLng);
  const travelMinutes = calculateTravelMinutes(distanceKm);
  return {
    distanceKm,
    travelMinutes,
    etaMinutes: Math.round(prepMinutes + travelMinutes),
  };
}

export function calculateDeliveryFee(distanceKm: number, subtotal: number): number {
  if (subtotal === 0) return 0;
  if (subtotal >= 599) return 0; // Free delivery above ₹599
  return Math.round(Math.min(59, 19 + distanceKm * 4));
}

export function calculateTaxes(subtotal: number): number {
  if (subtotal === 0) return 0;
  return Math.round(subtotal * 0.05); // 5% GST on restaurant food in India
}
