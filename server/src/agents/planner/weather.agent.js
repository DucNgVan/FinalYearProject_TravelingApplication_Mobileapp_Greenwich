const weatherService = require('../../services/weather.service');

const RAIN_PATTERN = /rain|shower|storm|thunder|drizzle|mưa/i;

async function runWeatherAgent(state, { service = weatherService } = {}) {
  const { city, daysCount = 2 } = state.input;
  let forecast = [];

  try {
    const data = await service.getForecast({ city });
    forecast = Array.isArray(data?.forecast) ? data.forecast : [];
  } catch (_) {
    forecast = [];
  }

  const normalized = [];
  for (let i = 0; i < daysCount; i += 1) {
    const entry = forecast[i] || {};
    const condition = entry.condition || 'Partly Cloudy';
    normalized.push({
      dayNumber: i + 1,
      dayLabel: entry.day || `Day ${i + 1}`,
      condition,
      temp: entry.temp || '27°C',
      isRainy: RAIN_PATTERN.test(condition),
    });
  }

  return normalized;
}

module.exports = {
  runWeatherAgent,
};
