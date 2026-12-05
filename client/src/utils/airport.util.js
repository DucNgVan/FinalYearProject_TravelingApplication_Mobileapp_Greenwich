export const POPULAR_AIRPORTS = [
  { code: 'SGN', city: 'Ho Chi Minh City', country: 'Vietnam', name: 'Tan Son Nhat International Airport', aliases: ['sài gòn', 'saigon', 'hồ chí minh', 'ho chi minh', 'tp hcm', 'tphcm', 'tân sơn nhất', 'tan son nhat', 'sgn'] },
  { code: 'HAN', city: 'Hanoi', country: 'Vietnam', name: 'Noi Bai International Airport', aliases: ['hà nội', 'ha noi', 'hanoi', 'nội bài', 'noi bai', 'han'] },
  { code: 'DAD', city: 'Da Nang', country: 'Vietnam', name: 'Da Nang International Airport', aliases: ['đà nẵng', 'da nang', 'danang', 'dad'] },
  { code: 'PQC', city: 'Phu Quoc', country: 'Vietnam', name: 'Phu Quoc International Airport', aliases: ['phú quốc', 'phu quoc', 'pqc'] },
  { code: 'CXR', city: 'Nha Trang', country: 'Vietnam', name: 'Cam Ranh International Airport', aliases: ['nha trang', 'cam ranh', 'cxr'] },
  { code: 'DLI', city: 'Da Lat', country: 'Vietnam', name: 'Lien Khuong Airport', aliases: ['đà lạt', 'da lat', 'liên khương', 'lien khuong', 'dli'] },
  { code: 'HUI', city: 'Hue', country: 'Vietnam', name: 'Phu Bai International Airport', aliases: ['huế', 'hue', 'phú bài', 'phu bai', 'hui'] },
  { code: 'HPH', city: 'Hai Phong', country: 'Vietnam', name: 'Cat Bi International Airport', aliases: ['hải phòng', 'hai phong', 'cát bi', 'cat bi', 'hph'] },
  { code: 'UIH', city: 'Quy Nhon', country: 'Vietnam', name: 'Phu Cat Airport', aliases: ['quy nhơn', 'quy nhon', 'phù cát', 'phu cat', 'uih'] },
  { code: 'VII', city: 'Vinh', country: 'Vietnam', name: 'Vinh International Airport', aliases: ['vinh', 'nghệ an', 'nghe an', 'vii'] },
  { code: 'VCA', city: 'Can Tho', country: 'Vietnam', name: 'Can Tho International Airport', aliases: ['cần thơ', 'can tho', 'vca'] },
  { code: 'VCL', city: 'Quang Nam', country: 'Vietnam', name: 'Chu Lai Airport', aliases: ['chu lai', 'quảng nam', 'quang nam', 'hội an', 'hoi an', 'vcl'] },
  { code: 'SIN', city: 'Singapore', country: 'Singapore', name: 'Changi International Airport', aliases: ['singapore', 'changi', 'sin'] },
  { code: 'BKK', city: 'Bangkok', country: 'Thailand', name: 'Suvarnabhumi Airport', aliases: ['bangkok', 'suvarnabhumi', 'thailand', 'bkk'] },
  { code: 'KUL', city: 'Kuala Lumpur', country: 'Malaysia', name: 'Kuala Lumpur International Airport', aliases: ['kuala lumpur', 'malaysia', 'klia', 'kul'] },
  { code: 'NRT', city: 'Tokyo', country: 'Japan', name: 'Narita International Airport', aliases: ['tokyo', 'narita', 'japan', 'nhật bản', 'nhat ban', 'nrt'] },
  { code: 'HND', city: 'Tokyo', country: 'Japan', name: 'Haneda Airport', aliases: ['tokyo', 'haneda', 'japan', 'hnd'] },
  { code: 'KIX', city: 'Osaka', country: 'Japan', name: 'Kansai International Airport', aliases: ['osaka', 'kansai', 'kyoto', 'kix'] },
  { code: 'ICN', city: 'Seoul', country: 'South Korea', name: 'Incheon International Airport', aliases: ['seoul', 'incheon', 'korea', 'hàn quốc', 'han quoc', 'icn'] },
  { code: 'TPE', city: 'Taipei', country: 'Taiwan', name: 'Taoyuan International Airport', aliases: ['taipei', 'đài bắc', 'dai bac', 'taiwan', 'taoyuan', 'tpe'] },
  { code: 'HKG', city: 'Hong Kong', country: 'Hong Kong', name: 'Hong Kong International Airport', aliases: ['hong kong', 'hồng kông', 'hkg'] },
  { code: 'DPS', city: 'Denpasar (Bali)', country: 'Indonesia', name: 'Ngurah Rai International Airport', aliases: ['bali', 'denpasar', 'indonesia', 'dps'] },
  { code: 'CGK', city: 'Jakarta', country: 'Indonesia', name: 'Soekarno-Hatta International Airport', aliases: ['jakarta', 'soekarno', 'indonesia', 'cgk'] },
  { code: 'CDG', city: 'Paris', country: 'France', name: 'Charles de Gaulle Airport', aliases: ['paris', 'charles de gaulle', 'france', 'pháp', 'cdg'] },
  { code: 'LHR', city: 'London', country: 'United Kingdom', name: 'Heathrow Airport', aliases: ['london', 'heathrow', 'uk', 'anh', 'lhr'] },
  { code: 'JFK', city: 'New York', country: 'United States', name: 'John F. Kennedy International Airport', aliases: ['new york', 'nyc', 'jfk', 'kennedy', 'usa'] },
  { code: 'SYD', city: 'Sydney', country: 'Australia', name: 'Sydney Kingsford Smith Airport', aliases: ['sydney', 'australia', 'úc', 'syd'] },
  { code: 'MEL', city: 'Melbourne', country: 'Australia', name: 'Melbourne Airport', aliases: ['melbourne', 'australia', 'mel'] },
];

/**
 * Normalizes text to lowercase without diacritics for flexible fuzzy searching
 */
export function removeVietnameseTones(str = '') {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Returns the clean display city name for a 3-letter IATA airport code
 */
export function getCityNameByIata(code = '', fallback = '') {
  if (!code) return fallback;
  const clean = String(code).trim().toUpperCase().slice(0, 3);
  const found = POPULAR_AIRPORTS.find((a) => a.code === clean);
  if (found) return found.city;
  return fallback || clean;
}

/**
 * Resolves a given city name, airport name, alias, formatted label ("HAN - Hanoi"), or code to a standard 3-letter IATA code
 * E.g. "Hà Nội" -> "HAN", "Noi Bai" -> "HAN", "Tokyo" -> "NRT", "dad" -> "DAD"
 */
export function resolveAirportCode(input = '') {
  if (!input) return '';
  const trimmed = input.trim();

  // Handle formatted dropdown labels like "HAN - Hanoi" or "SGN (Ho Chi Minh City)"
  const prefixMatch = trimmed.match(/^([A-Za-z]{3})\s*[-–(]/);
  if (prefixMatch) {
    return prefixMatch[1].toUpperCase();
  }

  const normalized = removeVietnameseTones(trimmed);

  // Check direct 3-letter match
  if (trimmed.length === 3) {
    const directCode = trimmed.toUpperCase();
    const foundByCode = POPULAR_AIRPORTS.find((a) => a.code === directCode);
    if (foundByCode) return foundByCode.code;
  }

  // Check exact code / city / airport name / aliases
  for (const airport of POPULAR_AIRPORTS) {
    if (airport.code.toLowerCase() === normalized) {
      return airport.code;
    }
    const cityNorm = removeVietnameseTones(airport.city);
    const nameNorm = removeVietnameseTones(airport.name);
    if (
      cityNorm === normalized ||
      normalized.includes(cityNorm) ||
      cityNorm.includes(normalized) ||
      nameNorm.includes(normalized)
    ) {
      return airport.code;
    }
    for (const alias of airport.aliases) {
      const aliasNorm = removeVietnameseTones(alias);
      if (aliasNorm === normalized || normalized.includes(aliasNorm) || aliasNorm.includes(normalized)) {
        return airport.code;
      }
    }
  }

  // Fallback to uppercase input if 3 characters
  if (trimmed.length === 3) {
    return trimmed.toUpperCase();
  }

  return trimmed.toUpperCase();
}

/**
 * Searches airports matching query (IATA code, city name, airport name, country, or Vietnamese/English alias)
 */
export function searchAirports(query = '') {
  if (!query || !query.trim()) return POPULAR_AIRPORTS.slice(0, 8);
  const qNorm = removeVietnameseTones(query);

  return POPULAR_AIRPORTS.filter((airport) => {
    const codeMatch = airport.code.toLowerCase().includes(qNorm);
    const cityMatch = removeVietnameseTones(airport.city).includes(qNorm);
    const nameMatch = removeVietnameseTones(airport.name).includes(qNorm);
    const countryMatch = airport.country && removeVietnameseTones(airport.country).includes(qNorm);
    const aliasMatch = airport.aliases.some((al) => removeVietnameseTones(al).includes(qNorm));
    return codeMatch || cityMatch || nameMatch || countryMatch || aliasMatch;
  }).slice(0, 8);
}
