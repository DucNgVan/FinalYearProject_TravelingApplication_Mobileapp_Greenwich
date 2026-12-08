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

const SelectedSpotInputSchema = z.object({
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
});

const PlannerInputSchema = z.object({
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
});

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
