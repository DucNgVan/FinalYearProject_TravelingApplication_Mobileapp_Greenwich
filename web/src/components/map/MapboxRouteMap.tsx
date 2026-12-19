import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crosshair, Map as MapIcon, Compass, Navigation } from 'lucide-react';
import { StopItem, TripDay } from '../../stores/itinerary.store';
import { useThemeStore } from '../../stores/theme.store';
import { normalizeSearchText } from '../../utils/format';

const LIGHT_DAY_PALETTE = ['#0E1B2C', '#0B7A75', '#D97706', '#7C3AED', '#E11D48'];
const DARK_DAY_PALETTE = ['#38BDF8', '#34D399', '#FBBF24', '#A78BFA', '#FB7185'];

const CITY_FALLBACK_CENTERS: Record<string, [number, number]> = {
  'da nang': [108.2208, 16.0544],
  'ha noi': [105.8542, 21.0285],
  hanoi: [105.8542, 21.0285],
  'ho chi minh': [106.7009, 10.7769],
  'phu quoc': [103.984, 10.2899],
  'da lat': [108.4583, 11.9404],
  'nha trang': [109.1967, 12.2388],
  hue: [107.5909, 16.4637],
  tokyo: [139.6917, 35.6895],
  seoul: [126.978, 37.5665],
  bangkok: [100.5018, 13.7563],
  singapore: [103.8198, 1.3521],
  paris: [2.3522, 48.8566],
  zurich: [8.5417, 47.3769],
};

function resolveCityFallbackCenter(city: string): [number, number] {
  const norm = normalizeSearchText(city);
  for (const [key, coords] of Object.entries(CITY_FALLBACK_CENTERS)) {
    if (norm.includes(key)) return coords;
  }
  return [108.2208, 16.0544];
}

export function extractStopCoords(stop: StopItem | null | undefined): { lat: number; lng: number } | null {
  if (!stop || typeof stop !== 'object') return null;
  const s = stop as StopItem & {
    lat?: number;
    lng?: number;
    latitude?: number;
    longitude?: number;
    location?: {
      lat?: number;
      lng?: number;
      coordinates?: { lat?: number; lng?: number } | [number, number];
    };
  };

  let lat = Number.NaN;
  let lng = Number.NaN;

  if (s.coordinates && typeof s.coordinates === 'object') {
    lat = Number(s.coordinates.lat);
    lng = Number(s.coordinates.lng);
  }

  if ((!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) && s.location?.coordinates) {
    const locCoords = s.location.coordinates;
    if (Array.isArray(locCoords) && locCoords.length >= 2) {
      lng = Number(locCoords[0]);
      lat = Number(locCoords[1]);
    } else if (!Array.isArray(locCoords) && typeof locCoords === 'object') {
      lat = Number(locCoords.lat);
      lng = Number(locCoords.lng);
    }
  }

  if ((!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) && s.location) {
    lat = Number(s.location.lat);
    lng = Number(s.location.lng);
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    lat = Number(s.lat ?? s.latitude);
    lng = Number(s.lng ?? s.longitude);
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  return { lat, lng };
}

export function createCurvedArc(
  start: [number, number],
  end: [number, number],
  curvature = 0.16,
  steps = 48
): [number, number][] {
  const [sLng, sLat] = start;
  const [eLng, eLat] = end;
  const midLng = (sLng + eLng) / 2;
  const midLat = (sLat + eLat) / 2;
  const dLng = eLng - sLng;
  const dLat = eLat - sLat;
  const ctrlLng = midLng - dLat * curvature;
  const ctrlLat = midLat + dLng * curvature;

  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    coords.push([
      Number((inv * inv * sLng + 2 * inv * t * ctrlLng + t * t * eLng).toFixed(6)),
      Number((inv * inv * sLat + 2 * inv * t * ctrlLat + t * t * eLat).toFixed(6)),
    ]);
  }
  return coords;
}

export function snapPolylineToStops(
  coords: [number, number][],
  stops: { lng: number; lat: number }[]
): [number, number][] {
  if (!Array.isArray(coords) || coords.length < 2 || !Array.isArray(stops) || stops.length < 2) {
    return coords;
  }
  const snapped = coords.map((pt) => [pt[0], pt[1]] as [number, number]);
  const first = stops[0];
  const last = stops[stops.length - 1];
  snapped[0] = [first.lng, first.lat];
  snapped[snapped.length - 1] = [last.lng, last.lat];
  return snapped;
}

export function buildFallbackBezierRoute(
  stops: { lng: number; lat: number }[]
): [number, number][] {
  const routeCoords: [number, number][] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const arc = createCurvedArc([stops[i].lng, stops[i].lat], [stops[i + 1].lng, stops[i + 1].lat]);
    arc.forEach((pt, idx) => {
      if (i > 0 && idx === 0) return;
      routeCoords.push(pt);
    });
  }
  return routeCoords;
}

export async function fetchRoadRouteGeometry(
  stops: { lng: number; lat: number }[],
  token: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<[number, number][]> {
  if (!Array.isArray(stops) || stops.length < 2) return [];
  const slice = stops.slice(0, 24);
  const coordStr = slice.map((s) => `${s.lng},${s.lat}`).join(';');

  // 1. Mapbox Directions API (Real driving streets & bridges)
  if (token) {
    const mbUrl = `https://api.mapbox.com/directions/v5/mapbox/driving/${coordStr}?geometries=geojson&overview=full&access_token=${encodeURIComponent(token)}`;
    try {
      const res = await fetchImpl(mbUrl);
      if (res?.ok) {
        const data = (await res.json()) as {
          routes?: { geometry?: { coordinates?: [number, number][] } }[];
        };
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          return snapPolylineToStops(coords, slice);
        }
      }
    } catch {
      // Fall through to OSRM
    }
  }

  // 2. OSRM Open Routing Engine Fallback
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordStr}?geometries=geojson&overview=full`;
    const res = await fetchImpl(osrmUrl);
    if (res?.ok) {
      const data = (await res.json()) as {
        routes?: { geometry?: { coordinates?: [number, number][] } }[];
      };
      const coords = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        return snapPolylineToStops(coords, slice);
      }
    }
  } catch {
    // Fall through to Bezier fallback
  }

  // 3. Offline / Air-arc fallback
  return buildFallbackBezierRoute(slice);
}

interface Props {
  days: TripDay[];
  selectedDayNumber: number;
  destinationCity: string;
  userLocation?: { lat: number; lng: number } | null;
  gpsStatus?: 'idle' | 'locating' | 'active' | 'denied' | 'unavailable';
  onRequestGps?: () => void;
  fullHeight?: boolean;
  onSelectStop?: (stop: StopItem, dayNumber: number) => void;
}

export default function MapboxRouteMap({
  days,
  selectedDayNumber,
  destinationCity,
  userLocation = null,
  gpsStatus = 'idle',
  onRequestGps,
  fullHeight = false,
  onSelectStop,
}: Props) {
  const theme = useThemeStore((s) => s.mode);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ flyTo?: (opts: unknown) => void } | null>(null);
  const [webglReady, setWebglReady] = useState(false);

  const activeDay = useMemo(
    () => days.find((d) => d.dayNumber === selectedDayNumber) || days[0],
    [days, selectedDayNumber]
  );

  const geoStops = useMemo(() => {
    const list = activeDay?.items || [];
    return list
      .map((s, index) => {
        const coords = extractStopCoords(s);
        if (!coords) return null;
        return {
          stop: s,
          index: index + 1,
          lng: coords.lng,
          lat: coords.lat,
        };
      })
      .filter((x): x is { stop: StopItem; index: number; lng: number; lat: number } => Boolean(x));
  }, [activeDay]);

  const palette = theme === 'dark' ? DARK_DAY_PALETTE : LIGHT_DAY_PALETTE;
  const dayColor = palette[(Math.max(1, selectedDayNumber) - 1) % palette.length];
  const mapboxToken = (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined) || '';

  useEffect(() => {
    if (!mapboxToken || !containerRef.current) {
      setWebglReady(false);
      return undefined;
    }

    let mapInstance: { remove: () => void; resize: () => void } | null = null;
    let observer: ResizeObserver | null = null;
    let cancelled = false;

    import('mapbox-gl')
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const mapboxgl = mod.default;
        if (!mapboxgl.supported?.()) return;

        mapboxgl.accessToken = mapboxToken;
        const initialCenter: [number, number] =
          geoStops.length > 0
            ? [geoStops[0].lng, geoStops[0].lat]
            : activeDay?.startPoint &&
              Number.isFinite(Number(activeDay.startPoint.lat)) &&
              Number.isFinite(Number(activeDay.startPoint.lng))
            ? [Number(activeDay.startPoint.lng), Number(activeDay.startPoint.lat)]
            : resolveCityFallbackCenter(destinationCity);

        const map = new mapboxgl.Map({
          container: containerRef.current,
          style:
            theme === 'dark'
              ? 'mapbox://styles/mapbox/dark-v11'
              : 'mapbox://styles/mapbox/light-v11',
          center: initialCenter,
          zoom: 12.2,
          attributionControl: false,
        });
        mapInstance = map;
        mapRef.current = map;

        map.on('error', () => {
          if (!cancelled && !map.loaded?.()) {
            setWebglReady(false);
          }
        });

        map.on('load', () => {
          if (cancelled) return;
          setWebglReady(true);

          // Noise layer cleanup
          const layers = map.getStyle()?.layers || [];
          for (const layer of layers) {
            if (layer.id.includes('poi-label') || layer.id.includes('transit-label')) {
              try {
                map.setLayoutProperty(layer.id, 'visibility', 'none');
              } catch {
                // ignore
              }
            }
          }

          // Route source (initial preview upgraded immediately to real driving streets via Mapbox Directions / OSRM)
          const initialRouteCoords = buildFallbackBezierRoute(geoStops);

          if (initialRouteCoords.length > 1) {
            map.addSource('nx-route-source', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: initialRouteCoords },
              },
            });
            map.addLayer({
              id: 'nx-route-glow',
              type: 'line',
              source: 'nx-route-source',
              layout: { 'line-join': 'round', 'line-cap': 'round' },
              paint: { 'line-color': dayColor, 'line-width': 9, 'line-opacity': 0.2 },
            });
            map.addLayer({
              id: 'nx-route-core',
              type: 'line',
              source: 'nx-route-source',
              layout: { 'line-join': 'round', 'line-cap': 'round' },
              paint: { 'line-color': dayColor, 'line-width': 3.5, 'line-opacity': 0.96 },
            });

            fetchRoadRouteGeometry(geoStops, mapboxToken).then((roadCoords) => {
              if (cancelled || roadCoords.length < 2) return;
              const src = map.getSource('nx-route-source') as
                | { setData?: (d: unknown) => void }
                | undefined;
              src?.setData?.({
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: roadCoords },
              });
            });
          }

          // Zero-drift WebGL GeoJSON numbered circles & labels (completed stops turn gray #94A3B8)
          if (geoStops.length > 0) {
            map.addSource('nx-stops-source', {
              type: 'geojson',
              data: {
                type: 'FeatureCollection',
                features: geoStops.map((s) => ({
                  type: 'Feature',
                  properties: {
                    index: String(s.index),
                    name: s.stop.name || s.stop.title || 'Stop',
                    stopId: s.stop.id,
                    completed: Boolean(s.stop.completed),
                    pinColor: s.stop.completed ? '#94A3B8' : dayColor,
                  },
                  geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
                })),
              },
            });
            map.addLayer({
              id: 'nx-stops-circle',
              type: 'circle',
              source: 'nx-stops-source',
              paint: {
                'circle-radius': 13,
                'circle-color': ['get', 'pinColor'],
                'circle-stroke-width': 2.5,
                'circle-stroke-color': '#FFFFFF',
              },
            });
            map.addLayer({
              id: 'nx-stops-label',
              type: 'symbol',
              source: 'nx-stops-source',
              layout: {
                'text-field': ['get', 'index'],
                'text-size': 11,
                'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold'],
              },
              paint: { 'text-color': '#FFFFFF' },
            });

            // Live GPS blue dot & dashed street route to first uncompleted stop (1 -> 2 -> 3; none when all done)
            const nextUncompleted = geoStops.find((s) => !s.stop.completed) || null;
            if (
              userLocation &&
              Number.isFinite(userLocation.lat) &&
              Number.isFinite(userLocation.lng)
            ) {
              map.addSource('nx-user-gps-source', {
                type: 'geojson',
                data: {
                  type: 'Feature',
                  properties: { label: 'Your GPS' },
                  geometry: { type: 'Point', coordinates: [userLocation.lng, userLocation.lat] },
                },
              });
              map.addLayer({
                id: 'nx-user-gps-halo',
                type: 'circle',
                source: 'nx-user-gps-source',
                paint: { 'circle-radius': 16, 'circle-color': '#0284C7', 'circle-opacity': 0.24 },
              });
              map.addLayer({
                id: 'nx-user-gps-dot',
                type: 'circle',
                source: 'nx-user-gps-source',
                paint: {
                  'circle-radius': 7.5,
                  'circle-color': '#0284C7',
                  'circle-stroke-width': 2.5,
                  'circle-stroke-color': '#FFFFFF',
                },
              });

              if (nextUncompleted) {
                const gpsLegs = [
                  { lng: userLocation.lng, lat: userLocation.lat },
                  { lng: nextUncompleted.lng, lat: nextUncompleted.lat },
                ];
                map.addSource('nx-gps-route', {
                  type: 'geojson',
                  data: {
                    type: 'Feature',
                    properties: {},
                    geometry: {
                      type: 'LineString',
                      coordinates: buildFallbackBezierRoute(gpsLegs),
                    },
                  },
                });
                map.addLayer(
                  {
                    id: 'nx-gps-route-line',
                    type: 'line',
                    source: 'nx-gps-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round' },
                    paint: {
                      'line-color': '#0284C7',
                      'line-width': 3.2,
                      'line-dasharray': [2, 2],
                      'line-opacity': 0.9,
                    },
                  },
                  'nx-stops-circle'
                );

                fetchRoadRouteGeometry(gpsLegs, mapboxToken).then((gpsRoadCoords) => {
                  if (cancelled || gpsRoadCoords.length < 2) return;
                  const gSrc = map.getSource('nx-gps-route') as
                    | { setData?: (d: unknown) => void }
                    | undefined;
                  gSrc?.setData?.({
                    type: 'Feature',
                    properties: {},
                    geometry: { type: 'LineString', coordinates: gpsRoadCoords },
                  });
                });
              }
            }

            if (geoStops.length > 1 || (userLocation && nextUncompleted)) {
              const bounds = new mapboxgl.LngLatBounds();
              geoStops.forEach((s) => bounds.extend([s.lng, s.lat]));
              if (
                userLocation &&
                nextUncompleted &&
                Number.isFinite(userLocation.lat) &&
                Number.isFinite(userLocation.lng)
              ) {
                const R = 6371;
                const dLat = ((nextUncompleted.lat - userLocation.lat) * Math.PI) / 180;
                const dLng = ((nextUncompleted.lng - userLocation.lng) * Math.PI) / 180;
                const a =
                  Math.sin(dLat / 2) ** 2 +
                  Math.cos((userLocation.lat * Math.PI) / 180) *
                    Math.cos((nextUncompleted.lat * Math.PI) / 180) *
                    Math.sin(dLng / 2) ** 2;
                const gpsKm = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                if (gpsKm <= 200) {
                  bounds.extend([userLocation.lng, userLocation.lat]);
                }
              }
              map.fitBounds(bounds, { padding: 64, maxZoom: 14 });
            } else if (geoStops.length === 1) {
              map.flyTo({ center: [geoStops[0].lng, geoStops[0].lat], zoom: 13.5 });
            }

            const onPinClick = (e: { features?: unknown[] }) => {
              const first = e.features?.[0] as { properties?: Record<string, unknown> } | undefined;
              const clickedId = String(first?.properties?.stopId || '');
              const match = geoStops.find((s) => s.stop.id === clickedId);
              if (match) onSelectStop?.(match.stop, activeDay?.dayNumber || 1);
            };
            map.on('click', 'nx-stops-circle', onPinClick);
            map.on('click', 'nx-stops-label', onPinClick);
            map.on('mouseenter', 'nx-stops-circle', () => {
              map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', 'nx-stops-circle', () => {
              map.getCanvas().style.cursor = '';
            });
          }

          map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right');
          map.resize();
        });

        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => map.resize());
          observer.observe(containerRef.current);
        }
      })
      .catch(() => setWebglReady(false));

    return () => {
      cancelled = true;
      observer?.disconnect();
      mapRef.current = null;
      mapInstance?.remove();
    };
  }, [mapboxToken, geoStops, dayColor, theme, destinationCity, userLocation]);

  const nextUncompletedEntry = useMemo(
    () => geoStops.find((s) => !s.stop.completed) || null,
    [geoStops]
  );

  const nextGpsDistanceLabel = useMemo(() => {
    if (
      !userLocation ||
      !nextUncompletedEntry ||
      !Number.isFinite(userLocation.lat) ||
      !Number.isFinite(userLocation.lng)
    ) {
      return null;
    }
    const R = 6371;
    const dLat = ((nextUncompletedEntry.lat - userLocation.lat) * Math.PI) / 180;
    const dLng = ((nextUncompletedEntry.lng - userLocation.lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((userLocation.lat * Math.PI) / 180) *
        Math.cos((nextUncompletedEntry.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (km <= 0.05) return 'Nearby';
    return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
  }, [userLocation, nextUncompletedEntry]);

  const handleGpsButtonClick = () => {
    onRequestGps?.();
    if (userLocation && mapRef.current?.flyTo) {
      mapRef.current.flyTo({
        center: [userLocation.lng, userLocation.lat],
        zoom: 13.8,
        duration: 700,
      });
    }
  };

  // Normalized SVG coordinates for clean zero-WebGL / preview fallback
  const svgPoints = useMemo(() => {
    if (geoStops.length === 0) return [];
    const lats = geoStops.map((s) => s.lat);
    const lngs = geoStops.map((s) => s.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.01, maxLat - minLat);
    const lngSpan = Math.max(0.01, maxLng - minLng);

    return geoStops.map((s) => ({
      ...s,
      x: 60 + ((s.lng - minLng) / lngSpan) * 280,
      y: 200 - ((s.lat - minLat) / latSpan) * 140,
    }));
  }, [geoStops]);

  return (
    <div
      data-testid="web-mapbox-route-map"
      className="nx-card overflow-hidden relative flex flex-col"
    >
      {/* Top Overlay Header */}
      <div className="px-4 py-3 border-b border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between bg-white/90 dark:bg-[#1C1D21]/90">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#0B7A75]/15 text-[#0B7A75] flex items-center justify-center">
            <MapIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-extrabold">
              {destinationCity} · Day {activeDay?.dayNumber || 1} Route Map
            </div>
            <div className="text-[10px] font-semibold text-slate-500">
              {geoStops.length} mapped stops ·{' '}
              {activeDay?.distanceKm ? `${Number(activeDay.distanceKm).toFixed(1)} km` : 'Optimized corridor'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="web-map-gps-btn"
            onClick={handleGpsButtonClick}
            title={
              gpsStatus === 'denied'
                ? 'Location permission denied — enable in browser settings'
                : 'Locate my live GPS position'
            }
            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 border transition ${
              userLocation
                ? 'bg-[#0284C7]/12 border-[#0284C7]/35 text-[#0284C7] dark:text-sky-300'
                : 'bg-[#F5F6F2] dark:bg-[#121316] border-[#E3E6E0] dark:border-[#2A2D35] text-slate-600 dark:text-slate-300 hover:border-[#0284C7]'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            <span>
              {gpsStatus === 'locating'
                ? 'Locating...'
                : userLocation
                ? 'GPS Active'
                : gpsStatus === 'denied'
                ? 'GPS Off'
                : 'GPS'}
            </span>
          </button>
          <span className="px-2.5 py-1 rounded-full bg-[#F5F6F2] dark:bg-[#121316] text-[10px] font-extrabold text-[#0B7A75] hidden sm:inline-flex items-center gap-1">
            <Compass className="w-3 h-3" /> {webglReady ? 'Mapbox GL v3' : 'Interactive Vector'}
          </span>
        </div>
      </div>

      {/* Live WebGL Container with guaranteed explicit pixel height */}
      <div
        className={`relative w-full bg-gradient-to-br from-[#EEF2F6] to-[#E2EBE8] dark:from-[#12161E] dark:to-[#112224] ${
          fullHeight ? 'h-[65vh] min-h-[520px]' : 'h-[380px] lg:h-[560px]'
        }`}
      >
        <div ref={containerRef} className="absolute inset-0 w-full h-full" />

        {!webglReady && (
          <div className="relative z-10 p-5 h-full flex flex-col justify-between gap-4">
            <svg viewBox="0 0 400 240" className="w-full h-56 lg:h-80">
              {svgPoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke={dayColor}
                  strokeWidth="3.5"
                  strokeDasharray="6 4"
                  points={svgPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              )}
              {svgPoints.map((p) => {
                const pinFill = p.stop.completed ? '#94A3B8' : dayColor;
                return (
                  <g
                    key={p.stop.id}
                    onClick={() => onSelectStop?.(p.stop, activeDay?.dayNumber || 1)}
                    className="cursor-pointer"
                  >
                    <circle cx={p.x} cy={p.y} r="13" fill={pinFill} stroke="#FFFFFF" strokeWidth="3" />
                    <text
                      x={p.x}
                      y={p.y + 4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontWeight="800"
                    >
                      {p.index}
                    </text>
                    <text
                      x={p.x}
                      y={p.y + 27}
                      textAnchor="middle"
                      fill={theme === 'dark' ? '#E2E8F0' : '#0E1B2C'}
                      fontSize="10"
                      fontWeight="700"
                    >
                      {(p.stop.name || p.stop.title || 'Stop').slice(0, 18)}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap gap-2">
              {geoStops.map((s) => (
                <button
                  key={s.stop.id}
                  type="button"
                  onClick={() => onSelectStop?.(s.stop, activeDay?.dayNumber || 1)}
                  className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#1C1D21]/90 border border-[#E3E6E0] dark:border-[#2A2D35] text-[11px] font-bold flex items-center gap-1.5 hover:border-[#0B7A75]"
                >
                  <span
                    style={{ backgroundColor: s.stop.completed ? '#94A3B8' : dayColor }}
                    className="w-4 h-4 rounded-full text-white text-[10px] font-black flex items-center justify-center"
                  >
                    {s.index}
                  </span>
                  <span className={s.stop.completed ? 'line-through text-slate-400' : ''}>
                    {s.stop.name || s.stop.title}
                  </span>
                  <Navigation className="w-3 h-3 text-[#0B7A75]" />
                </button>
              ))}
            </div>
          </div>
        )}
        {geoStops.length > 0 && (
          <button
            type="button"
            data-testid="web-map-next-stop-pill"
            disabled={!nextUncompletedEntry}
            onClick={() => {
              if (nextUncompletedEntry) {
                onSelectStop?.(nextUncompletedEntry.stop, activeDay?.dayNumber || 1);
              }
            }}
            className="absolute left-3 right-14 bottom-3 z-20 flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left bg-white/95 dark:bg-[#121316]/95 border border-[#E3E6E0] dark:border-[#2A2D35] shadow-lg transition hover:border-[#0284C7] disabled:cursor-default"
          >
            <span
              className={`w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0 ${
                nextUncompletedEntry ? 'bg-[#0284C7]' : 'bg-emerald-600'
              }`}
            >
              {nextUncompletedEntry ? (
                <Navigation className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
            </span>
            <span className="text-xs font-extrabold text-[#0E1B2C] dark:text-white truncate flex-1">
              {nextUncompletedEntry
                ? `Next · #${nextUncompletedEntry.index} ${nextUncompletedEntry.stop.name || nextUncompletedEntry.stop.title}`
                : `Day ${activeDay?.dayNumber || 1} completed`}
            </span>
            {nextUncompletedEntry && (
              <span className="text-[11px] font-bold text-[#0284C7] shrink-0">
                {nextGpsDistanceLabel || nextUncompletedEntry.stop.startTime || 'View'}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
