const { z } = require('zod');

const TripPaceSchema = z
  .enum(['RELAXED', 'BALANCED', 'PACKED'])
  .default('BALANCED');

const AnchorPointSchema = z.object({
  title: z.string().trim().min(1).max(120),
  dayNumber: z.coerce.number().int().min(1).default(1),
  time: z
    .string()
    .trim()
    .regex(/^\d{1,2}:\d{2}$/, 'Anchor time must be HH:MM'),
  durationMinutes: z.coerce.number().int().min(15).max(360).default(60),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
});

function parseAnchorEntry(entry) {
  if (entry && typeof entry === 'object') return entry;
  const raw = String(entry || '').trim();
  if (!raw) return null;
  const dayMatch = raw.match(/day\s*(\d+)/i);
  const dayNumber = dayMatch ? Math.max(1, Number(dayMatch[1])) : 1;
  const timeMatch = raw.match(/(\d{1,2}:\d{2})/);
  if (!timeMatch) return null;
  const [hh, mm] = timeMatch[1].split(':');
  const normalizedTime = `${String(Number(hh)).padStart(2, '0')}:${mm}`;
  const cleanedTitle = raw
    .replace(/day\s*\d+/i, '')
    .replace(timeMatch[0], '')
    .replace(/[-:@]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    title: cleanedTitle || 'Fixed Anchor',
    dayNumber,
    time: normalizedTime,
    durationMinutes: 60,
  };
}

function normalizeSelectedSpotInput(spot) {
  if (!spot || typeof spot !== 'object') return spot;
  const nestedLat = spot.coordinates?.lat ?? spot.location?.coordinates?.lat;
  const nestedLng = spot.coordinates?.lng ?? spot.location?.coordinates?.lng;
  return {
    ...spot,
    lat: spot.lat !== undefined ? spot.lat : nestedLat,
    lng: spot.lng !== undefined ? spot.lng : nestedLng,
  };
}

const SelectedSpotInputSchema = z.preprocess(
  normalizeSelectedSpotInput,
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    category: z.string().optional(),
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
    address: z.string().optional(),
    duration: z.union([z.string(), z.number()]).optional(),
    rating: z.coerce.number().optional(),
    estimatedCost: z.coerce.number().nonnegative().optional(),
    image: z.string().nullable().optional(),
  })
);

const PlannerInputBaseSchema = z.object({
  city: z.string().trim().min(1, 'Destination city is required').max(120),
  daysCount: z.coerce.number().int().min(1, 'daysCount must be at least 1').max(14, 'daysCount cannot exceed 14'),
  budgetPerPerson: z.coerce.number().nonnegative().default(3000000),
  travelMode: z.enum(['solo', 'group']).default('solo'),
  travelersCount: z.coerce.number().int().min(1).max(30).default(1),
  tripPace: TripPaceSchema,
  vibes: z.array(z.string().trim().min(1)).max(8).default(['Sights', 'Food']),
  startDate: z.string().optional(),
  preferencesNote: z.string().max(600).optional().default(''),
  selectedSpots: z.array(SelectedSpotInputSchema).max(25).optional().default([]),
  anchorPoints: z.array(AnchorPointSchema).max(15).optional().default([]),
  stayInfo: z.any().optional().nullable(),
  cityCoords: z
    .object({
      lat: z.coerce.number(),
      lng: z.coerce.number(),
    })
    .optional()
    .nullable(),
});

const PlannerInputSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const copy = { ...raw };
  if (copy.daysCount === undefined && copy.days !== undefined) {
    copy.daysCount = copy.days;
  }
  if (Array.isArray(copy.anchorPoints)) {
    copy.anchorPoints = copy.anchorPoints.map(parseAnchorEntry).filter(Boolean);
  }
  return copy;
}, PlannerInputBaseSchema);

const StopSchema = z.object({
  placeId: z.string().min(1),
  timeSlot: z
    .enum(['MORNING', 'LUNCH', 'AFTERNOON', 'SUNSET', 'DINNER', 'EVENING'])
    .default('MORNING'),
  duration: z.string().default('1.5h'),
  durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
  bestTimeToVisit: z.string().optional(),
  bestTimeReason: z.string().optional(),
  openingHours: z.string().optional(),
  closedDays: z.array(z.string()).optional(),
  isOptional: z.boolean().optional(),
  estimatedCost: z.coerce.number().nonnegative().default(0),
  reason: z.string().default('Recommended travel stop'),
});

const DayPlanSchema = z.object({
  dayNumber: z.coerce.number().int().min(1),
  theme: z.string().default('City Exploration'),
  stops: z.array(StopSchema).min(1).max(8),
});

const PlannerOutputSchema = z.object({
  tripTitle: z.string().min(1),
  days: z.array(DayPlanSchema).min(1),
  tips: z.array(z.string()).default([]),
});

module.exports = {
  TripPaceSchema,
  AnchorPointSchema,
  PlannerInputSchema,
  StopSchema,
  DayPlanSchema,
  PlannerOutputSchema,
};
