export interface AirportEntry {
  code: string;
  city: string;
  country: string;
  airportName: string;
  region: 'VIETNAM' | 'ASIA' | 'EUROPE' | 'AMERICAS' | 'MIDDLE_EAST_AFRICA' | 'OCEANIA';
  aliases?: string[];
}

export const AIRPORT_REGIONS = [
  { id: 'ALL', label: 'All Global' },
  { id: 'VIETNAM', label: 'Vietnam' },
  { id: 'ASIA', label: 'Asia' },
  { id: 'EUROPE', label: 'Europe' },
  { id: 'AMERICAS', label: 'Americas' },
  { id: 'MIDDLE_EAST_AFRICA', label: 'Middle East & Africa' },
  { id: 'OCEANIA', label: 'Oceania' },
] as const;

export const GLOBAL_AIRPORTS: AirportEntry[] = [
  // Vietnam
  { code: 'SGN', city: 'Ho Chi Minh City', country: 'Vietnam', airportName: 'Tan Son Nhat Intl', region: 'VIETNAM', aliases: ['saigon', 'sai gon', 'tp hcm', 'hcm'] },
  { code: 'HAN', city: 'Ha Noi', country: 'Vietnam', airportName: 'Noi Bai Intl', region: 'VIETNAM', aliases: ['hanoi', 'ha noi'] },
  { code: 'DAD', city: 'Da Nang', country: 'Vietnam', airportName: 'Da Nang Intl', region: 'VIETNAM', aliases: ['danang', 'da nang', 'hoi an'] },
  { code: 'PQC', city: 'Phu Quoc', country: 'Vietnam', airportName: 'Phu Quoc Intl', region: 'VIETNAM', aliases: ['phuquoc'] },
  { code: 'CXR', city: 'Nha Trang', country: 'Vietnam', airportName: 'Cam Ranh Intl', region: 'VIETNAM', aliases: ['cam ranh'] },
  { code: 'DLI', city: 'Da Lat', country: 'Vietnam', airportName: 'Lien Khuong', region: 'VIETNAM', aliases: ['dalat'] },
  { code: 'HUI', city: 'Hue', country: 'Vietnam', airportName: 'Phu Bai Intl', region: 'VIETNAM' },
  // Asia
  { code: 'SIN', city: 'Singapore', country: 'Singapore', airportName: 'Changi Intl', region: 'ASIA' },
  { code: 'BKK', city: 'Bangkok', country: 'Thailand', airportName: 'Suvarnabhumi Intl', region: 'ASIA' },
  { code: 'NRT', city: 'Tokyo', country: 'Japan', airportName: 'Narita Intl', region: 'ASIA' },
  { code: 'HND', city: 'Tokyo', country: 'Japan', airportName: 'Haneda Intl', region: 'ASIA' },
  { code: 'KIX', city: 'Osaka', country: 'Japan', airportName: 'Kansai Intl', region: 'ASIA', aliases: ['kyoto'] },
  { code: 'ICN', city: 'Seoul', country: 'South Korea', airportName: 'Incheon Intl', region: 'ASIA' },
  { code: 'TPE', city: 'Taipei', country: 'Taiwan', airportName: 'Taoyuan Intl', region: 'ASIA' },
  { code: 'HKG', city: 'Hong Kong', country: 'Hong Kong', airportName: 'Hong Kong Intl', region: 'ASIA' },
  { code: 'KUL', city: 'Kuala Lumpur', country: 'Malaysia', airportName: 'Kuala Lumpur Intl', region: 'ASIA' },
  { code: 'DPS', city: 'Bali', country: 'Indonesia', airportName: 'Ngurah Rai Intl', region: 'ASIA', aliases: ['denpasar'] },
  { code: 'DEL', city: 'New Delhi', country: 'India', airportName: 'Indira Gandhi Intl', region: 'ASIA' },
  // Europe
  { code: 'ZRH', city: 'Zurich', country: 'Switzerland', airportName: 'Zurich Airport', region: 'EUROPE' },
  { code: 'LHR', city: 'London', country: 'United Kingdom', airportName: 'Heathrow', region: 'EUROPE' },
  { code: 'CDG', city: 'Paris', country: 'France', airportName: 'Charles de Gaulle', region: 'EUROPE' },
  { code: 'FRA', city: 'Frankfurt', country: 'Germany', airportName: 'Frankfurt Airport', region: 'EUROPE' },
  { code: 'AMS', city: 'Amsterdam', country: 'Netherlands', airportName: 'Schiphol', region: 'EUROPE' },
  { code: 'FCO', city: 'Rome', country: 'Italy', airportName: 'Fiumicino', region: 'EUROPE' },
  { code: 'MAD', city: 'Madrid', country: 'Spain', airportName: 'Adolfo Suarez Barajas', region: 'EUROPE' },
  { code: 'BCN', city: 'Barcelona', country: 'Spain', airportName: 'El Prat', region: 'EUROPE' },
  { code: 'IST', city: 'Istanbul', country: 'Turkey', airportName: 'Istanbul Airport', region: 'EUROPE' },
  // Middle East & Africa
  { code: 'DXB', city: 'Dubai', country: 'UAE', airportName: 'Dubai Intl', region: 'MIDDLE_EAST_AFRICA' },
  { code: 'DOH', city: 'Doha', country: 'Qatar', airportName: 'Hamad Intl', region: 'MIDDLE_EAST_AFRICA' },
  { code: 'AUH', city: 'Abu Dhabi', country: 'UAE', airportName: 'Zayed Intl', region: 'MIDDLE_EAST_AFRICA' },
  { code: 'JNB', city: 'Johannesburg', country: 'South Africa', airportName: 'O.R. Tambo Intl', region: 'MIDDLE_EAST_AFRICA' },
  // Americas
  { code: 'JFK', city: 'New York', country: 'United States', airportName: 'John F. Kennedy Intl', region: 'AMERICAS' },
  { code: 'LAX', city: 'Los Angeles', country: 'United States', airportName: 'Los Angeles Intl', region: 'AMERICAS' },
  { code: 'SFO', city: 'San Francisco', country: 'United States', airportName: 'San Francisco Intl', region: 'AMERICAS' },
  { code: 'ORD', city: 'Chicago', country: 'United States', airportName: "O'Hare Intl", region: 'AMERICAS' },
  { code: 'YYZ', city: 'Toronto', country: 'Canada', airportName: 'Pearson Intl', region: 'AMERICAS' },
  { code: 'YVR', city: 'Vancouver', country: 'Canada', airportName: 'Vancouver Intl', region: 'AMERICAS' },
  // Oceania
  { code: 'SYD', city: 'Sydney', country: 'Australia', airportName: 'Kingsford Smith', region: 'OCEANIA' },
  { code: 'MEL', city: 'Melbourne', country: 'Australia', airportName: 'Melbourne Airport', region: 'OCEANIA' },
  { code: 'AKL', city: 'Auckland', country: 'New Zealand', airportName: 'Auckland Airport', region: 'OCEANIA' },
];

const dynamicMap = new Map<string, AirportEntry>();

export function registerDynamicAirports(list: AirportEntry[] = []) {
  for (const a of list || []) {
    if (a?.code) dynamicMap.set(a.code.toUpperCase(), a);
  }
}

export function getCityNameByIata(code?: string): string {
  const upper = String(code || '').trim().toUpperCase();
  const hit =
    GLOBAL_AIRPORTS.find((a) => a.code === upper) || dynamicMap.get(upper);
  return hit ? hit.city : upper || 'City';
}

export function searchLocalAirports(query = '', region = 'ALL'): AirportEntry[] {
  const q = String(query || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0110\u0111]/g, 'd')
    .toLowerCase()
    .trim();

  const pool = [...GLOBAL_AIRPORTS, ...Array.from(dynamicMap.values())];
  const deduped: AirportEntry[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    if (!seen.has(item.code)) {
      seen.add(item.code);
      deduped.push(item);
    }
  }

  return deduped
    .filter((a) => {
      if (region && region !== 'ALL' && a.region !== region) return false;
      if (!q) return true;
      const hay = `${a.code} ${a.city} ${a.country} ${a.airportName} ${(a.aliases || []).join(' ')}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 14);
}
