/**
 * Comprehensive Global International Airports Directory (185+ major IATA hubs across all 6 continents).
 * Used for offline-first worldwide flight search, regional browsing, and merging with live Duffel Places API.
 */

const AIRPORT_REGIONS = [
  { id: 'ALL', label: 'All Global' },
  { id: 'VIETNAM', label: 'Vietnam' },
  { id: 'ASIA', label: 'Asia' },
  { id: 'EUROPE', label: 'Europe' },
  { id: 'AMERICAS', label: 'Americas' },
  { id: 'MIDDLE_EAST_AFRICA', label: 'Middle East & Africa' },
  { id: 'OCEANIA', label: 'Oceania' },
];

// Compact tuple format: [code, city, country, airportName, region, aliases[]]
const RAW_AIRPORTS = [
  // ── VIETNAM (15) ────────────────────────────────────────────────────────────
  ['SGN', 'Ho Chi Minh City', 'Vietnam', 'Tan Son Nhat International Airport', 'VIETNAM', ['sai gon', 'saigon', 'ho chi minh', 'tp hcm', 'tphcm', 'tan son nhat']],
  ['HAN', 'Hanoi', 'Vietnam', 'Noi Bai International Airport', 'VIETNAM', ['ha noi', 'noi bai']],
  ['DAD', 'Da Nang', 'Vietnam', 'Da Nang International Airport', 'VIETNAM', ['da nang', 'danang']],
  ['PQC', 'Phu Quoc', 'Vietnam', 'Phu Quoc International Airport', 'VIETNAM', ['phu quoc']],
  ['CXR', 'Nha Trang', 'Vietnam', 'Cam Ranh International Airport', 'VIETNAM', ['nha trang', 'cam ranh', 'khanh hoa']],
  ['DLI', 'Da Lat', 'Vietnam', 'Lien Khuong International Airport', 'VIETNAM', ['da lat', 'lien khuong', 'lam dong']],
  ['HUI', 'Hue', 'Vietnam', 'Phu Bai International Airport', 'VIETNAM', ['hue', 'phu bai']],
  ['HPH', 'Hai Phong', 'Vietnam', 'Cat Bi International Airport', 'VIETNAM', ['hai phong', 'cat bi']],
  ['UIH', 'Quy Nhon', 'Vietnam', 'Phu Cat Airport', 'VIETNAM', ['quy nhon', 'phu cat', 'binh dinh']],
  ['VII', 'Vinh', 'Vietnam', 'Vinh International Airport', 'VIETNAM', ['vinh', 'nghe an']],
  ['VCA', 'Can Tho', 'Vietnam', 'Can Tho International Airport', 'VIETNAM', ['can tho']],
  ['VCL', 'Quang Nam', 'Vietnam', 'Chu Lai Airport', 'VIETNAM', ['chu lai', 'hoi an', 'tam ky']],
  ['VDO', 'Ha Long', 'Vietnam', 'Van Don International Airport', 'VIETNAM', ['van don', 'quang ninh', 'ha long']],
  ['VCS', 'Con Dao', 'Vietnam', 'Con Dao Airport', 'VIETNAM', ['con dao', 'ba ria']],
  ['BMV', 'Buon Ma Thuot', 'Vietnam', 'Buon Ma Thuot Airport', 'VIETNAM', ['buon ma thuot', 'dak lak']],

  // ── ASIA (52) ───────────────────────────────────────────────────────────────
  ['SIN', 'Singapore', 'Singapore', 'Changi International Airport', 'ASIA', ['singapore', 'changi']],
  ['BKK', 'Bangkok', 'Thailand', 'Suvarnabhumi Airport', 'ASIA', ['bangkok', 'thai lan', 'thailand', 'suvarnabhumi']],
  ['DMK', 'Bangkok', 'Thailand', 'Don Mueang International Airport', 'ASIA', ['don mueang', 'bangkok']],
  ['HKT', 'Phuket', 'Thailand', 'Phuket International Airport', 'ASIA', ['phuket', 'thailand']],
  ['CNX', 'Chiang Mai', 'Thailand', 'Chiang Mai International Airport', 'ASIA', ['chiang mai', 'thailand']],
  ['KUL', 'Kuala Lumpur', 'Malaysia', 'Kuala Lumpur International Airport', 'ASIA', ['kuala lumpur', 'klia', 'malaysia']],
  ['PEN', 'Penang', 'Malaysia', 'Penang International Airport', 'ASIA', ['penang', 'malaysia']],
  ['BKI', 'Kota Kinabalu', 'Malaysia', 'Kota Kinabalu International Airport', 'ASIA', ['kota kinabalu', 'sabah']],
  ['DPS', 'Denpasar (Bali)', 'Indonesia', 'Ngurah Rai International Airport', 'ASIA', ['bali', 'denpasar', 'indonesia']],
  ['CGK', 'Jakarta', 'Indonesia', 'Soekarno-Hatta International Airport', 'ASIA', ['jakarta', 'soekarno', 'indonesia']],
  ['SUB', 'Surabaya', 'Indonesia', 'Juanda International Airport', 'ASIA', ['surabaya', 'indonesia']],
  ['MNL', 'Manila', 'Philippines', 'Ninoy Aquino International Airport', 'ASIA', ['manila', 'philippines']],
  ['CEB', 'Cebu', 'Philippines', 'Mactan-Cebu International Airport', 'ASIA', ['cebu', 'philippines']],
  ['PNH', 'Phnom Penh', 'Cambodia', 'Phnom Penh International Airport', 'ASIA', ['phnom penh', 'campuchia', 'cambodia']],
  ['SAI', 'Siem Reap', 'Cambodia', 'Siem Reap-Angkor International Airport', 'ASIA', ['siem reap', 'angkor', 'cambodia']],
  ['VTE', 'Vientiane', 'Laos', 'Wattay International Airport', 'ASIA', ['vientiane', 'vieng chan', 'lao', 'laos']],
  ['LPQ', 'Luang Prabang', 'Laos', 'Luang Prabang International Airport', 'ASIA', ['luang prabang', 'laos']],
  ['RGN', 'Yangon', 'Myanmar', 'Yangon International Airport', 'ASIA', ['yangon', 'myanmar']],
  ['BWN', 'Bandar Seri Begawan', 'Brunei', 'Brunei International Airport', 'ASIA', ['brunei']],
  ['NRT', 'Tokyo', 'Japan', 'Narita International Airport', 'ASIA', ['tokyo', 'narita', 'nhat ban', 'japan']],
  ['HND', 'Tokyo', 'Japan', 'Tokyo Haneda Airport', 'ASIA', ['tokyo', 'haneda', 'japan']],
  ['KIX', 'Osaka', 'Japan', 'Kansai International Airport', 'ASIA', ['osaka', 'kansai', 'kyoto', 'japan']],
  ['NGO', 'Nagoya', 'Japan', 'Chubu Centrair International Airport', 'ASIA', ['nagoya', 'japan']],
  ['FUK', 'Fukuoka', 'Japan', 'Fukuoka Airport', 'ASIA', ['fukuoka', 'japan']],
  ['CTS', 'Sapporo', 'Japan', 'New Chitose Airport', 'ASIA', ['sapporo', 'hokkaido', 'japan']],
  ['OKA', 'Okinawa', 'Japan', 'Naha Airport', 'ASIA', ['okinawa', 'naha', 'japan']],
  ['ICN', 'Seoul', 'South Korea', 'Incheon International Airport', 'ASIA', ['seoul', 'incheon', 'han quoc', 'korea']],
  ['GMP', 'Seoul', 'South Korea', 'Gimpo International Airport', 'ASIA', ['gimpo', 'seoul', 'korea']],
  ['PUS', 'Busan', 'South Korea', 'Gimhae International Airport', 'ASIA', ['busan', 'gimhae', 'korea']],
  ['CJU', 'Jeju', 'South Korea', 'Jeju International Airport', 'ASIA', ['jeju', 'korea']],
  ['TPE', 'Taipei', 'Taiwan', 'Taiwan Taoyuan International Airport', 'ASIA', ['taipei', 'dai bac', 'dai loan', 'taiwan']],
  ['KHH', 'Kaohsiung', 'Taiwan', 'Kaohsiung International Airport', 'ASIA', ['kaohsiung', 'cao hung', 'taiwan']],
  ['RMQ', 'Taichung', 'Taiwan', 'Taichung International Airport', 'ASIA', ['taichung', 'dai trung', 'taiwan']],
  ['HKG', 'Hong Kong', 'Hong Kong', 'Hong Kong International Airport', 'ASIA', ['hong kong', 'hong kong']],
  ['MFM', 'Macau', 'Macau', 'Macau International Airport', 'ASIA', ['macau', 'ma cao']],
  ['PEK', 'Beijing', 'China', 'Beijing Capital International Airport', 'ASIA', ['beijing', 'bac kinh', 'trung quoc', 'china']],
  ['PKX', 'Beijing', 'China', 'Beijing Daxing International Airport', 'ASIA', ['daxing', 'beijing', 'china']],
  ['PVG', 'Shanghai', 'China', 'Shanghai Pudong International Airport', 'ASIA', ['shanghai', 'thuong hai', 'pudong', 'china']],
  ['SHA', 'Shanghai', 'China', 'Shanghai Hongqiao International Airport', 'ASIA', ['hongqiao', 'shanghai', 'china']],
  ['CAN', 'Guangzhou', 'China', 'Guangzhou Baiyun International Airport', 'ASIA', ['guangzhou', 'quang chau', 'china']],
  ['SZX', 'Shenzhen', 'China', 'Shenzhen Baoan International Airport', 'ASIA', ['shenzhen', 'tham quyen', 'china']],
  ['TFU', 'Chengdu', 'China', 'Chengdu Tianfu International Airport', 'ASIA', ['chengdu', 'thanh do', 'china']],
  ['HGH', 'Hangzhou', 'China', 'Hangzhou Xiaoshan International Airport', 'ASIA', ['hangzhou', 'hang chau', 'china']],
  ['DEL', 'New Delhi', 'India', 'Indira Gandhi International Airport', 'ASIA', ['delhi', 'new delhi', 'an do', 'india']],
  ['BOM', 'Mumbai', 'India', 'Chhatrapati Shivaji Maharaj International Airport', 'ASIA', ['mumbai', 'bombay', 'india']],
  ['BLR', 'Bengaluru', 'India', 'Kempegowda International Airport', 'ASIA', ['bengaluru', 'bangalore', 'india']],
  ['MAA', 'Chennai', 'India', 'Chennai International Airport', 'ASIA', ['chennai', 'india']],
  ['CCU', 'Kolkata', 'India', 'Netaji Subhas Chandra Bose International Airport', 'ASIA', ['kolkata', 'india']],
  ['CMB', 'Colombo', 'Sri Lanka', 'Bandaranaike International Airport', 'ASIA', ['colombo', 'sri lanka']],
  ['MLE', 'Male', 'Maldives', 'Velana International Airport', 'ASIA', ['male', 'maldives']],
  ['KTM', 'Kathmandu', 'Nepal', 'Tribhuvan International Airport', 'ASIA', ['kathmandu', 'nepal']],
  ['ALA', 'Almaty', 'Kazakhstan', 'Almaty International Airport', 'ASIA', ['almaty', 'kazakhstan']],

  // ── EUROPE (46) ─────────────────────────────────────────────────────────────
  ['LHR', 'London', 'United Kingdom', 'London Heathrow Airport', 'EUROPE', ['london', 'luan don', 'heathrow', 'uk', 'anh']],
  ['LGW', 'London', 'United Kingdom', 'London Gatwick Airport', 'EUROPE', ['gatwick', 'london', 'uk']],
  ['MAN', 'Manchester', 'United Kingdom', 'Manchester Airport', 'EUROPE', ['manchester', 'uk']],
  ['EDI', 'Edinburgh', 'United Kingdom', 'Edinburgh Airport', 'EUROPE', ['edinburgh', 'scotland', 'uk']],
  ['CDG', 'Paris', 'France', 'Charles de Gaulle Airport', 'EUROPE', ['paris', 'phap', 'france', 'charles de gaulle']],
  ['ORY', 'Paris', 'France', 'Paris Orly Airport', 'EUROPE', ['orly', 'paris', 'france']],
  ['NCE', 'Nice', 'France', 'Nice Cote d Azur Airport', 'EUROPE', ['nice', 'france']],
  ['LYS', 'Lyon', 'France', 'Lyon-Saint Exupery Airport', 'EUROPE', ['lyon', 'france']],
  ['FRA', 'Frankfurt', 'Germany', 'Frankfurt Airport', 'EUROPE', ['frankfurt', 'duc', 'germany']],
  ['MUC', 'Munich', 'Germany', 'Munich Airport', 'EUROPE', ['munich', 'munchen', 'germany']],
  ['BER', 'Berlin', 'Germany', 'Berlin Brandenburg Airport', 'EUROPE', ['berlin', 'germany']],
  ['HAM', 'Hamburg', 'Germany', 'Hamburg Airport', 'EUROPE', ['hamburg', 'germany']],
  ['DUS', 'Dusseldorf', 'Germany', 'Dusseldorf Airport', 'EUROPE', ['dusseldorf', 'germany']],
  ['AMS', 'Amsterdam', 'Netherlands', 'Amsterdam Airport Schiphol', 'EUROPE', ['amsterdam', 'schiphol', 'ha lan', 'netherlands']],
  ['BRU', 'Brussels', 'Belgium', 'Brussels Airport', 'EUROPE', ['brussels', 'bi', 'belgium']],
  ['ZRH', 'Zurich', 'Switzerland', 'Zurich Airport', 'EUROPE', ['zurich', 'thuy si', 'switzerland']],
  ['GVA', 'Geneva', 'Switzerland', 'Geneva Airport', 'EUROPE', ['geneva', 'thuy si', 'switzerland']],
  ['VIE', 'Vienna', 'Austria', 'Vienna International Airport', 'EUROPE', ['vienna', 'ao', 'austria']],
  ['FCO', 'Rome', 'Italy', 'Leonardo da Vinci-Fiumicino Airport', 'EUROPE', ['rome', 'roma', 'y', 'italy', 'fiumicino']],
  ['MXP', 'Milan', 'Italy', 'Milan Malpensa Airport', 'EUROPE', ['milan', 'malpensa', 'italy']],
  ['VCE', 'Venice', 'Italy', 'Venice Marco Polo Airport', 'EUROPE', ['venice', 'italy']],
  ['NAP', 'Naples', 'Italy', 'Naples International Airport', 'EUROPE', ['naples', 'italy']],
  ['MAD', 'Madrid', 'Spain', 'Adolfo Suarez Madrid-Barajas Airport', 'EUROPE', ['madrid', 'tay ban nha', 'spain']],
  ['BCN', 'Barcelona', 'Spain', 'Josep Tarradellas Barcelona-El Prat Airport', 'EUROPE', ['barcelona', 'spain']],
  ['PMI', 'Palma de Mallorca', 'Spain', 'Palma de Mallorca Airport', 'EUROPE', ['mallorca', 'spain']],
  ['LIS', 'Lisbon', 'Portugal', 'Humberto Delgado Airport', 'EUROPE', ['lisbon', 'bo dao nha', 'portugal']],
  ['OPO', 'Porto', 'Portugal', 'Francisco Sa Carneiro Airport', 'EUROPE', ['porto', 'portugal']],
  ['DUB', 'Dublin', 'Ireland', 'Dublin Airport', 'EUROPE', ['dublin', 'ireland']],
  ['CPH', 'Copenhagen', 'Denmark', 'Copenhagen Airport', 'EUROPE', ['copenhagen', 'dan mach', 'denmark']],
  ['ARN', 'Stockholm', 'Sweden', 'Stockholm Arlanda Airport', 'EUROPE', ['stockholm', 'thuy dien', 'sweden']],
  ['OSL', 'Oslo', 'Norway', 'Oslo Gardermoen Airport', 'EUROPE', ['oslo', 'na uy', 'norway']],
  ['HEL', 'Helsinki', 'Finland', 'Helsinki-Vantaa Airport', 'EUROPE', ['helsinki', 'phan lan', 'finland']],
  ['KEF', 'Reykjavik', 'Iceland', 'Keflavik International Airport', 'EUROPE', ['reykjavik', 'iceland', 'keflavik']],
  ['PRG', 'Prague', 'Czech Republic', 'Vaclav Havel Airport Prague', 'EUROPE', ['prague', 'praha', 'sec', 'czech']],
  ['WAW', 'Warsaw', 'Poland', 'Warsaw Chopin Airport', 'EUROPE', ['warsaw', 'ba lan', 'poland']],
  ['BUD', 'Budapest', 'Hungary', 'Budapest Ferenc Liszt International Airport', 'EUROPE', ['budapest', 'hungary']],
  ['ATH', 'Athens', 'Greece', 'Athens International Airport', 'EUROPE', ['athens', 'hy lap', 'greece']],
  ['JTR', 'Santorini', 'Greece', 'Santorini National Airport', 'EUROPE', ['santorini', 'greece']],
  ['IST', 'Istanbul', 'Turkey', 'Istanbul Airport', 'EUROPE', ['istanbul', 'tho nhi ky', 'turkey']],
  ['SAW', 'Istanbul', 'Turkey', 'Sabiha Gokcen International Airport', 'EUROPE', ['sabiha', 'istanbul', 'turkey']],
  ['AYT', 'Antalya', 'Turkey', 'Antalya Airport', 'EUROPE', ['antalya', 'turkey']],
  ['OTP', 'Bucharest', 'Romania', 'Henri Coanda International Airport', 'EUROPE', ['bucharest', 'romania']],
  ['SOF', 'Sofia', 'Bulgaria', 'Sofia Airport', 'EUROPE', ['sofia', 'bulgaria']],
  ['ZAG', 'Zagreb', 'Croatia', 'Zagreb Airport', 'EUROPE', ['zagreb', 'croatia']],
  ['DBV', 'Dubrovnik', 'Croatia', 'Dubrovnik Airport', 'EUROPE', ['dubrovnik', 'croatia']],
  ['SVO', 'Moscow', 'Russia', 'Sheremetyevo International Airport', 'EUROPE', ['moscow', 'nga', 'russia']],

  // ── AMERICAS (42) ───────────────────────────────────────────────────────────
  ['JFK', 'New York', 'United States', 'John F. Kennedy International Airport', 'AMERICAS', ['new york', 'nyc', 'my', 'hoa ky', 'usa']],
  ['EWR', 'New York / Newark', 'United States', 'Newark Liberty International Airport', 'AMERICAS', ['newark', 'new york', 'usa']],
  ['LGA', 'New York', 'United States', 'LaGuardia Airport', 'AMERICAS', ['laguardia', 'new york', 'usa']],
  ['LAX', 'Los Angeles', 'United States', 'Los Angeles International Airport', 'AMERICAS', ['los angeles', 'california', 'usa', 'my']],
  ['SFO', 'San Francisco', 'United States', 'San Francisco International Airport', 'AMERICAS', ['san francisco', 'silicon valley', 'usa']],
  ['SJC', 'San Jose', 'United States', 'San Jose Mineta International Airport', 'AMERICAS', ['san jose', 'california', 'usa']],
  ['ORD', 'Chicago', 'United States', 'O Hare International Airport', 'AMERICAS', ['chicago', 'ohare', 'usa']],
  ['ATL', 'Atlanta', 'United States', 'Hartsfield-Jackson Atlanta International Airport', 'AMERICAS', ['atlanta', 'usa']],
  ['DFW', 'Dallas', 'United States', 'Dallas Fort Worth International Airport', 'AMERICAS', ['dallas', 'texas', 'usa']],
  ['IAH', 'Houston', 'United States', 'George Bush Intercontinental Airport', 'AMERICAS', ['houston', 'texas', 'usa']],
  ['MIA', 'Miami', 'United States', 'Miami International Airport', 'AMERICAS', ['miami', 'florida', 'usa']],
  ['MCO', 'Orlando', 'United States', 'Orlando International Airport', 'AMERICAS', ['orlando', 'florida', 'usa']],
  ['SEA', 'Seattle', 'United States', 'Seattle-Tacoma International Airport', 'AMERICAS', ['seattle', 'washington', 'usa']],
  ['BOS', 'Boston', 'United States', 'Boston Logan International Airport', 'AMERICAS', ['boston', 'usa']],
  ['IAD', 'Washington D.C.', 'United States', 'Washington Dulles International Airport', 'AMERICAS', ['washington', 'dulles', 'dc', 'usa']],
  ['DEN', 'Denver', 'United States', 'Denver International Airport', 'AMERICAS', ['denver', 'colorado', 'usa']],
  ['LAS', 'Las Vegas', 'United States', 'Harry Reid International Airport', 'AMERICAS', ['las vegas', 'nevada', 'usa']],
  ['PHX', 'Phoenix', 'United States', 'Phoenix Sky Harbor International Airport', 'AMERICAS', ['phoenix', 'arizona', 'usa']],
  ['PHL', 'Philadelphia', 'United States', 'Philadelphia International Airport', 'AMERICAS', ['philadelphia', 'usa']],
  ['DTW', 'Detroit', 'United States', 'Detroit Metropolitan Airport', 'AMERICAS', ['detroit', 'usa']],
  ['MSP', 'Minneapolis', 'United States', 'Minneapolis-Saint Paul International Airport', 'AMERICAS', ['minneapolis', 'usa']],
  ['HNL', 'Honolulu', 'United States', 'Daniel K. Inouye International Airport', 'AMERICAS', ['honolulu', 'hawaii', 'usa']],
  ['YYZ', 'Toronto', 'Canada', 'Toronto Pearson International Airport', 'AMERICAS', ['toronto', 'pearson', 'canada']],
  ['YVR', 'Vancouver', 'Canada', 'Vancouver International Airport', 'AMERICAS', ['vancouver', 'canada']],
  ['YUL', 'Montreal', 'Canada', 'Montreal-Pierre Elliott Trudeau International Airport', 'AMERICAS', ['montreal', 'canada']],
  ['YYC', 'Calgary', 'Canada', 'Calgary International Airport', 'AMERICAS', ['calgary', 'canada']],
  ['YOW', 'Ottawa', 'Canada', 'Ottawa Macdonald-Cartier International Airport', 'AMERICAS', ['ottawa', 'canada']],
  ['MEX', 'Mexico City', 'Mexico', 'Benito Juarez International Airport', 'AMERICAS', ['mexico city', 'mexico']],
  ['CUN', 'Cancun', 'Mexico', 'Cancun International Airport', 'AMERICAS', ['cancun', 'mexico']],
  ['GDL', 'Guadalajara', 'Mexico', 'Guadalajara International Airport', 'AMERICAS', ['guadalajara', 'mexico']],
  ['PTY', 'Panama City', 'Panama', 'Tocumen International Airport', 'AMERICAS', ['panama']],
  ['SJO', 'San Jose', 'Costa Rica', 'Juan Santamaria International Airport', 'AMERICAS', ['costa rica', 'san jose']],
  ['GRU', 'Sao Paulo', 'Brazil', 'Sao Paulo-Guarulhos International Airport', 'AMERICAS', ['sao paulo', 'guarulhos', 'brazil']],
  ['GIG', 'Rio de Janeiro', 'Brazil', 'Rio de Janeiro-Galeao International Airport', 'AMERICAS', ['rio de janeiro', 'brazil']],
  ['EZE', 'Buenos Aires', 'Argentina', 'Ministro Pistarini International Airport', 'AMERICAS', ['buenos aires', 'argentina']],
  ['SCL', 'Santiago', 'Chile', 'Arturo Merino Benitez International Airport', 'AMERICAS', ['santiago', 'chile']],
  ['BOG', 'Bogota', 'Colombia', 'El Dorado International Airport', 'AMERICAS', ['bogota', 'colombia']],
  ['LIM', 'Lima', 'Peru', 'Jorge Chavez International Airport', 'AMERICAS', ['lima', 'peru']],
  ['CUZ', 'Cusco', 'Peru', 'Alejandro Velasco Astete International Airport', 'AMERICAS', ['cusco', 'machu picchu', 'peru']],
  ['UIO', 'Quito', 'Ecuador', 'Mariscal Sucre International Airport', 'AMERICAS', ['quito', 'ecuador']],
  ['PUJ', 'Punta Cana', 'Dominican Republic', 'Punta Cana International Airport', 'AMERICAS', ['punta cana', 'dominican']],
  ['HAV', 'Havana', 'Cuba', 'Jose Marti International Airport', 'AMERICAS', ['havana', 'cuba']],

  // ── MIDDLE EAST & AFRICA (20) ───────────────────────────────────────────────
  ['DXB', 'Dubai', 'United Arab Emirates', 'Dubai International Airport', 'MIDDLE_EAST_AFRICA', ['dubai', 'uae', 'emirates']],
  ['AUH', 'Abu Dhabi', 'United Arab Emirates', 'Zayed International Airport', 'MIDDLE_EAST_AFRICA', ['abu dhabi', 'uae', 'etihad']],
  ['DOH', 'Doha', 'Qatar', 'Hamad International Airport', 'MIDDLE_EAST_AFRICA', ['doha', 'qatar', 'hamad']],
  ['RUH', 'Riyadh', 'Saudi Arabia', 'King Khalid International Airport', 'MIDDLE_EAST_AFRICA', ['riyadh', 'saudi arabia']],
  ['JED', 'Jeddah', 'Saudi Arabia', 'King Abdulaziz International Airport', 'MIDDLE_EAST_AFRICA', ['jeddah', 'saudi arabia']],
  ['MCT', 'Muscat', 'Oman', 'Muscat International Airport', 'MIDDLE_EAST_AFRICA', ['muscat', 'oman']],
  ['BAH', 'Manama', 'Bahrain', 'Bahrain International Airport', 'MIDDLE_EAST_AFRICA', ['bahrain', 'manama']],
  ['KWI', 'Kuwait City', 'Kuwait', 'Kuwait International Airport', 'MIDDLE_EAST_AFRICA', ['kuwait']],
  ['AMM', 'Amman', 'Jordan', 'Queen Alia International Airport', 'MIDDLE_EAST_AFRICA', ['amman', 'jordan']],
  ['TLV', 'Tel Aviv', 'Israel', 'Ben Gurion Airport', 'MIDDLE_EAST_AFRICA', ['tel aviv', 'israel']],
  ['CAI', 'Cairo', 'Egypt', 'Cairo International Airport', 'MIDDLE_EAST_AFRICA', ['cairo', 'ai cap', 'egypt']],
  ['CMN', 'Casablanca', 'Morocco', 'Mohammed V International Airport', 'MIDDLE_EAST_AFRICA', ['casablanca', 'morocco']],
  ['RAK', 'Marrakech', 'Morocco', 'Marrakech Menara Airport', 'MIDDLE_EAST_AFRICA', ['marrakech', 'morocco']],
  ['JNB', 'Johannesburg', 'South Africa', 'O. R. Tambo International Airport', 'MIDDLE_EAST_AFRICA', ['johannesburg', 'nam phi', 'south africa']],
  ['CPT', 'Cape Town', 'South Africa', 'Cape Town International Airport', 'MIDDLE_EAST_AFRICA', ['cape town', 'south africa']],
  ['NBO', 'Nairobi', 'Kenya', 'Jomo Kenyatta International Airport', 'MIDDLE_EAST_AFRICA', ['nairobi', 'kenya']],
  ['ADD', 'Addis Ababa', 'Ethiopia', 'Addis Ababa Bole International Airport', 'MIDDLE_EAST_AFRICA', ['addis ababa', 'ethiopia']],
  ['LOS', 'Lagos', 'Nigeria', 'Murtala Muhammed International Airport', 'MIDDLE_EAST_AFRICA', ['lagos', 'nigeria']],
  ['ACC', 'Accra', 'Ghana', 'Kotoka International Airport', 'MIDDLE_EAST_AFRICA', ['accra', 'ghana']],
  ['MRU', 'Port Louis', 'Mauritius', 'Sir Seewoosagur Ramgoolam International Airport', 'MIDDLE_EAST_AFRICA', ['mauritius']],

  // ── OCEANIA (11) ────────────────────────────────────────────────────────────
  ['SYD', 'Sydney', 'Australia', 'Sydney Kingsford Smith Airport', 'OCEANIA', ['sydney', 'uc', 'australia']],
  ['MEL', 'Melbourne', 'Australia', 'Melbourne Tullamarine Airport', 'OCEANIA', ['melbourne', 'uc', 'australia']],
  ['BNE', 'Brisbane', 'Australia', 'Brisbane Airport', 'OCEANIA', ['brisbane', 'australia']],
  ['PER', 'Perth', 'Australia', 'Perth Airport', 'OCEANIA', ['perth', 'australia']],
  ['ADL', 'Adelaide', 'Australia', 'Adelaide Airport', 'OCEANIA', ['adelaide', 'australia']],
  ['OOL', 'Gold Coast', 'Australia', 'Gold Coast Airport', 'OCEANIA', ['gold coast', 'australia']],
  ['CNS', 'Cairns', 'Australia', 'Cairns Airport', 'OCEANIA', ['cairns', 'australia']],
  ['AKL', 'Auckland', 'New Zealand', 'Auckland Airport', 'OCEANIA', ['auckland', 'new zealand']],
  ['WLG', 'Wellington', 'New Zealand', 'Wellington International Airport', 'OCEANIA', ['wellington', 'new zealand']],
  ['CHC', 'Christchurch', 'New Zealand', 'Christchurch International Airport', 'OCEANIA', ['christchurch', 'new zealand']],
  ['NAN', 'Nadi', 'Fiji', 'Nadi International Airport', 'OCEANIA', ['nadi', 'fiji']],
];

const GLOBAL_AIRPORTS = RAW_AIRPORTS.map(([code, city, country, name, region, aliases]) => ({
  code,
  city,
  country,
  name,
  region,
  aliases: Array.from(new Set([...(aliases || []), code.toLowerCase()])),
}));

// Balanced default showcase mixing top Vietnam & Worldwide International Hubs
const DEFAULT_GLOBAL_HUB_CODES = [
  'SGN', 'HAN', 'DAD', 'SIN', 'BKK', 'NRT', 'ICN', 'TPE',
  'DXB', 'DOH', 'LHR', 'CDG', 'FRA', 'AMS', 'JFK', 'LAX', 'SYD', 'AKL',
];

function normalizeAirportText(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function searchGlobalAirports(query = '', { region = 'ALL', limit = 20 } = {}) {
  const cleanRegion = String(region || 'ALL').toUpperCase();
  const pool =
    cleanRegion !== 'ALL'
      ? GLOBAL_AIRPORTS.filter((a) => a.region === cleanRegion)
      : GLOBAL_AIRPORTS;

  const qNorm = normalizeAirportText(query);
  if (!qNorm) {
    if (cleanRegion === 'ALL') {
      const byCode = new Map(GLOBAL_AIRPORTS.map((a) => [a.code, a]));
      return DEFAULT_GLOBAL_HUB_CODES.map((c) => byCode.get(c))
        .filter(Boolean)
        .slice(0, limit);
    }
    return pool.slice(0, limit);
  }

  return pool
    .map((airport) => {
      const codeNorm = airport.code.toLowerCase();
      const cityNorm = normalizeAirportText(airport.city);
      const countryNorm = normalizeAirportText(airport.country);
      const nameNorm = normalizeAirportText(airport.name);
      const aliasNorms = (airport.aliases || []).map(normalizeAirportText);

      let score = 0;
      if (codeNorm === qNorm) score += 100;
      else if (codeNorm.startsWith(qNorm)) score += 60;
      else if (codeNorm.includes(qNorm)) score += 25;

      if (cityNorm === qNorm) score += 90;
      else if (cityNorm.startsWith(qNorm)) score += 50;
      else if (cityNorm.includes(qNorm)) score += 25;

      if (aliasNorms.some((al) => al === qNorm)) score += 85;
      else if (aliasNorms.some((al) => al.startsWith(qNorm))) score += 40;
      else if (aliasNorms.some((al) => al.includes(qNorm))) score += 20;

      if (countryNorm === qNorm) score += 45;
      else if (countryNorm.includes(qNorm)) score += 20;

      if (nameNorm.includes(qNorm)) score += 15;

      return { airport, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.airport);
}

module.exports = {
  AIRPORT_REGIONS,
  GLOBAL_AIRPORTS,
  DEFAULT_GLOBAL_HUB_CODES,
  searchGlobalAirports,
  normalizeAirportText,
};
