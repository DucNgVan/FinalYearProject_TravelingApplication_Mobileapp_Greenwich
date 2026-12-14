import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { WebView } from 'react-native-webview';

const LIGHT_DAY_PALETTE = ['#0E1B2C', '#0B7A75', '#D97706', '#7C3AED', '#E11D48'];
const DARK_DAY_PALETTE = ['#38BDF8', '#34D399', '#FBBF24', '#A78BFA', '#FB7185'];

/**
 * Generates a smooth Quadratic Bézier curved arc between two [lng, lat] points.
 * Uses perpendicular control-point offset to mimic Great-Circle / TREK flight arcs.
 */
export function createCurvedArc(start, end, curvature = 0.2, steps = 80) {
  const sLng = Number(start[0]);
  const sLat = Number(start[1]);
  const eLng = Number(end[0]);
  const eLat = Number(end[1]);

  const midLng = (sLng + eLng) / 2;
  const midLat = (sLat + eLat) / 2;
  const dLng = eLng - sLng;
  const dLat = eLat - sLat;

  const ctrlLng = midLng - dLat * curvature;
  const ctrlLat = midLat + dLng * curvature;

  const coords = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const lng = inv * inv * sLng + 2 * inv * t * ctrlLng + t * t * eLng;
    const lat = inv * inv * sLat + 2 * inv * t * ctrlLat + t * t * eLat;
    coords.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  }
  return coords;
}

/**
 * Computes initial geodesic bearing (0..360 deg clockwise from North) between two [lng, lat] points.
 */
export function computeBearing(start, end) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const lat1 = toRad(Number(start[1]));
  const lat2 = toRad(Number(end[1]));
  const dLng = toRad(Number(end[0]) - Number(start[0]));
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Computes initial map center & city-level zoom from stop coordinates so frame 1
 * opens cleanly on city streets rather than zoomed out to country/continent scale.
 */
function computeInitialCamera(stops) {
  if (!stops || stops.length === 0) {
    return { center: [108.2208, 16.0678], zoom: 12.2, maxSpan: 0.05 };
  }
  if (stops.length === 1) {
    return { center: [stops[0].lng, stops[0].lat], zoom: 13.5, maxSpan: 0.01 };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  stops.forEach((s) => {
    if (s.lat < minLat) minLat = s.lat;
    if (s.lat > maxLat) maxLat = s.lat;
    if (s.lng < minLng) minLng = s.lng;
    if (s.lng > maxLng) maxLng = s.lng;
  });
  const midLng = Number(((minLng + maxLng) / 2).toFixed(6));
  const midLat = Number(((minLat + maxLat) / 2).toFixed(6));
  const latSpan = Math.max(0.005, maxLat - minLat);
  const lngSpan = Math.max(0.005, maxLng - minLng);
  const maxSpan = Math.max(latSpan, lngSpan);

  let zoom = 12.2;
  if (maxSpan <= 0.015) zoom = 13.8;
  else if (maxSpan <= 0.04) zoom = 12.8;
  else if (maxSpan <= 0.09) zoom = 11.8;
  else if (maxSpan <= 0.18) zoom = 11.1;
  else if (maxSpan <= 0.35) zoom = 10.4;
  else if (maxSpan <= 2.0) zoom = 7.6;
  else zoom = 4.2;

  return { center: [midLng, midLat], zoom, maxSpan };
}

/**
 * Generates a self-contained TREK-inspired Mapbox GL JS v3 interactive map HTML document:
 * 1. Clean Minimalist Basemap with POI/noise layer filtering (`filterNoiseLayers`)
 * 2. Dual Route Geometry: Quadratic Bézier curved arcs (flights / long-haul / instant preview)
 *    + real road-hugging routes via Mapbox Directions API & OSRM fallback
 * 3. 2-Layer Glow/Casing + Core Line + `requestAnimationFrame` animated flow + bearing-rotated vehicle icon
 * 4. Custom HTML numbered markers with `nx-pulse` halo & parabolic `map.flyTo()`
 */
export function buildInteractiveMapboxHtml({ stops = [], mapboxToken, isDark = false, userLocation = null }) {
  const palette = isDark ? DARK_DAY_PALETTE : LIGHT_DAY_PALETTE;
  const safeStops = (stops || [])
    .filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)))
    .map((s, idx) => {
      const dayNum = Number(s.dayNumber || s.dayIndex || 1);
      const isCompleted = Boolean(s.completed);
      const baseColor = palette[(dayNum - 1) % palette.length];
      const color = isCompleted ? '#94A3B8' : baseColor;
      return {
        id: String(s.id || `stop-${idx}`),
        index: idx + 1,
        name: String(s.name || s.title || `Stop ${idx + 1}`),
        category: String(s.categoryName || s.category || 'Stop'),
        arrivalTime: String(s.arrivalTime || ''),
        transitMode: String(s.transitToNext?.mode || '').toUpperCase(),
        dayNum,
        completed: isCompleted,
        color,
        baseColor,
        lat: Number(s.lat),
        lng: Number(s.lng),
      };
    });

  const validUserLoc =
    userLocation &&
    Number.isFinite(Number(userLocation.lat)) &&
    Number.isFinite(Number(userLocation.lng))
      ? { lat: Number(userLocation.lat), lng: Number(userLocation.lng) }
      : null;

  const nextTargetStop = safeStops.find((s) => !s.completed) || null;
  const nextTargetStopId = nextTargetStop ? nextTargetStop.id : null;

  const initialCamera = computeInitialCamera(safeStops);
  const styleUrl = isDark
    ? 'mapbox://styles/mapbox/dark-v11'
    : 'mapbox://styles/mapbox/light-v11';
  const stopsJson = JSON.stringify(safeStops).replace(/</g, '\\u003c');
  const userLocJson = JSON.stringify(validUserLoc);
  const nextTargetStopIdJson = JSON.stringify(nextTargetStopId);
  const tokenJson = JSON.stringify(mapboxToken || '');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link href="https://api.mapbox.com/mapbox-gl-js/v3.4.0/mapbox-gl.css" rel="stylesheet" />
  <script src="https://api.mapbox.com/mapbox-gl-js/v3.4.0/mapbox-gl.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #map { width: 100%; height: 100%; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    @keyframes nx-pulse {
      0% { transform: scale(1); opacity: 0.72; }
      70% { transform: scale(1.95); opacity: 0; }
      100% { transform: scale(1.95); opacity: 0; }
    }
    .nx-marker-wrap {
      position: relative;
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .nx-marker-pulse {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      opacity: 0;
      pointer-events: none;
    }
    .nx-marker-wrap.is-active .nx-marker-pulse,
    .nx-marker-wrap.is-start .nx-marker-pulse {
      animation: nx-pulse 2s cubic-bezier(0.24, 0, 0.38, 1) infinite;
    }
    .nx-marker {
      position: relative;
      width: 26px;
      height: 26px;
      border-radius: 13px;
      color: #FFFFFF;
      font-weight: 800;
      font-size: 11.5px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.34);
      cursor: pointer;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .nx-marker-wrap.is-active .nx-marker {
      transform: scale(1.24);
      box-shadow: 0 4px 16px rgba(14, 27, 44, 0.45);
      z-index: 10;
    }
    .nx-vehicle-badge {
      width: 22px;
      height: 22px;
      border-radius: 11px;
      background: #FFFFFF;
      border: 1.5px solid rgba(14, 27, 44, 0.16);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.24);
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    .nx-vehicle-icon {
      font-size: 11px;
      line-height: 11px;
      display: inline-block;
    }
    .mapboxgl-popup-content {
      border-radius: 12px;
      padding: 8px 11px;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.18);
      border: 1px solid rgba(15, 23, 42, 0.08);
    }
    .nx-popup-day {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #64748B;
      margin-bottom: 2px;
    }
    .nx-popup-title {
      font-size: 13px;
      font-weight: 800;
      color: #0F172A;
      margin-bottom: 2px;
    }
    .nx-popup-meta {
      font-size: 11px;
      color: #475569;
    }
    .mapboxgl-ctrl-top-right {
      top: 48px !important;
      right: 10px !important;
    }
    .mapboxgl-ctrl-group {
      border-radius: 10px !important;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.14) !important;
      overflow: hidden;
    }
    .mapboxgl-ctrl-group button {
      width: 30px !important;
      height: 30px !important;
    }
    .mapboxgl-ctrl-logo {
      opacity: 0.5;
      transform: scale(0.72);
      transform-origin: bottom left;
      margin: 0 0 26px 8px !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    (function() {
      const TOKEN = ${tokenJson};
      const STOPS = ${stopsJson};
      const USER_LOCATION = ${userLocJson};
      const NEXT_TARGET_STOP_ID = ${nextTargetStopIdJson};
      const INITIAL_CENTER = ${JSON.stringify(initialCamera.center)};
      const INITIAL_ZOOM = ${initialCamera.zoom};
      const MAX_SPAN = ${initialCamera.maxSpan};
      const IS_DARK = ${isDark ? 'true' : 'false'};
      mapboxgl.accessToken = TOKEN;

      const map = new mapboxgl.Map({
        container: 'map',
        style: '${styleUrl}',
        center: INITIAL_CENTER,
        zoom: INITIAL_ZOOM,
        minZoom: 3,
        maxZoom: 18,
        attributionControl: false,
      });

      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

      let activeStopId = NEXT_TARGET_STOP_ID || (STOPS.length > 0 ? STOPS[0].id : null);
      let activePopup = null;
      let routeBounds = null;
      const animatedFlowLayers = [];

      // 1. Clean Basemap: hide noisy commercial POIs, transit badges & minor road shields
      function filterNoiseLayers() {
        try {
          const style = map.getStyle();
          if (!style || !Array.isArray(style.layers)) return;
          const noisyPatterns = [
            'poi-label',
            'transit-label',
            'airport-label',
            'road-number-shield',
            'natural-point-label',
            'water-point-label'
          ];
          style.layers.forEach(function(layer) {
            const id = layer.id || '';
            if (noisyPatterns.some(function(p) { return id.indexOf(p) !== -1; })) {
              try { map.setLayoutProperty(id, 'visibility', 'none'); } catch (e) {}
            }
          });
        } catch (e) {}
      }

      // 2. Quadratic Bezier Curved Arc (80 steps) for flights, long-haul & smooth preview
      function createCurvedArc(start, end, curvature, steps) {
        const curv = typeof curvature === 'number' ? curvature : 0.2;
        const count = typeof steps === 'number' ? steps : 80;
        const midLng = (start[0] + end[0]) / 2;
        const midLat = (start[1] + end[1]) / 2;
        const dLng = end[0] - start[0];
        const dLat = end[1] - start[1];
        const ctrlLng = midLng - dLat * curv;
        const ctrlLat = midLat + dLng * curv;
        const coords = [];
        for (let i = 0; i <= count; i++) {
          const t = i / count;
          const inv = 1 - t;
          const lng = inv * inv * start[0] + 2 * inv * t * ctrlLng + t * t * end[0];
          const lat = inv * inv * start[1] + 2 * inv * t * ctrlLat + t * t * end[1];
          coords.push([lng, lat]);
        }
        return coords;
      }

      function computeBearing(start, end) {
        const toRad = function(d) { return (d * Math.PI) / 180; };
        const toDeg = function(r) { return (r * 180) / Math.PI; };
        const lat1 = toRad(start[1]);
        const lat2 = toRad(end[1]);
        const dLng = toRad(end[0] - start[0]);
        const y = Math.sin(dLng) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
        return (toDeg(Math.atan2(y, x)) + 360) % 360;
      }

      function haversineKm(a, b) {
        const R = 6371;
        const dLat = ((b[1] - a[1]) * Math.PI) / 180;
        const dLng = ((b[0] - a[0]) * Math.PI) / 180;
        const s =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) *
          Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
      }

      function buildCurvedPolylineForStops(stopList, curvature) {
        if (!stopList || stopList.length < 2) return [];
        const merged = [];
        for (let i = 0; i < stopList.length - 1; i++) {
          const arc = createCurvedArc(
            [stopList[i].lng, stopList[i].lat],
            [stopList[i + 1].lng, stopList[i + 1].lat],
            curvature,
            40
          );
          arc.forEach(function(pt, idx) {
            if (i > 0 && idx === 0) return;
            merged.push(pt);
          });
        }
        return merged;
      }

      function notifyNative(payload) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(JSON.stringify(payload), '*');
          }
        } catch (e) {}
      }

      function buildStopPopupHtml(stop) {
        return (
          '<div class="nx-popup-day">Day ' + stop.dayNum + ' · Stop ' + stop.index + '</div>' +
          '<div class="nx-popup-title">' + stop.name.replace(/</g, '&lt;') + '</div>' +
          '<div class="nx-popup-meta">' + stop.category.replace(/</g, '&lt;') + (stop.arrivalTime ? ' · ' + stop.arrivalTime : '') + '</div>'
        );
      }

      function showPopupForStop(stop) {
        if (!stop) return;
        if (activePopup) {
          try { activePopup.remove(); } catch (e) {}
        }
        activePopup = new mapboxgl.Popup({ offset: 18, closeButton: false })
          .setLngLat([stop.lng, stop.lat])
          .setHTML(buildStopPopupHtml(stop))
          .addTo(map);
      }

      function updateActiveStopVisual(stopId) {
        activeStopId = String(stopId || '');
        try {
          if (map.getLayer('nx-stops-halo')) {
            map.setPaintProperty('nx-stops-halo', 'circle-radius', [
              'case',
              ['==', ['get', 'id'], activeStopId], 20,
              15
            ]);
            map.setPaintProperty('nx-stops-halo', 'circle-opacity', [
              'case',
              ['==', ['get', 'id'], activeStopId], 0.32,
              0.14
            ]);
          }
          if (map.getLayer('nx-stops-circle')) {
            map.setPaintProperty('nx-stops-circle', 'circle-radius', [
              'case',
              ['==', ['get', 'id'], activeStopId], 15,
              13
            ]);
          }
        } catch (e) {}
      }

      // 4. Parabolic flyTo + WebGL active ring highlight
      window.focusStop = function(stopId) {
        const target = STOPS.find(function(s) { return s.id === String(stopId); });
        if (!target) return;
        updateActiveStopVisual(target.id);
        showPopupForStop(target);
        map.flyTo({
          center: [target.lng, target.lat],
          zoom: Math.max(map.getZoom(), 13.8),
          curve: 1.42,
          speed: 1.15,
          essential: true
        });
      };

      window.handleMapResize = function() {
        try {
          map.resize();
          if (routeBounds) {
            fitRouteCamera(routeBounds);
          }
        } catch (e) {}
      };

      function snapPolylineToStops(coords, segmentStops) {
        if (!Array.isArray(coords) || coords.length < 2 || !Array.isArray(segmentStops) || segmentStops.length < 2) {
          return coords;
        }
        const firstStop = segmentStops[0];
        const lastStop = segmentStops[segmentStops.length - 1];
        const snapped = coords.slice();
        const firstPt = [firstStop.lng, firstStop.lat];
        const lastPt = [lastStop.lng, lastStop.lat];
        if (haversineKm(snapped[0], firstPt) > 0.015) {
          snapped.unshift(firstPt);
        }
        if (haversineKm(snapped[snapped.length - 1], lastPt) > 0.015) {
          snapped.push(lastPt);
        }
        return snapped;
      }

      // Keep route layers BELOW WebGL stop pins so numbered badges always stay crisp on top
      function getPinBeforeLayerId() {
        return map.getLayer('nx-stops-halo') ? 'nx-stops-halo' : undefined;
      }

      // 3. 2-Layer Glow/Casing + Sharp Core + Animated Flowing Dash
      function addOrUpdateRouteSource(id, coordinates, color, isFlightOrBridge) {
        const geojson = {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: coordinates }
        };
        if (map.getSource(id)) {
          map.getSource(id).setData(geojson);
          return;
        }
        map.addSource(id, { type: 'geojson', data: geojson });
        const beforeId = getPinBeforeLayerId();

        // Bottom Layer: Soft Blurred Glow / Casing for depth
        map.addLayer({
          id: id + '-glow',
          type: 'line',
          source: id,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': color,
            'line-width': 6.5,
            'line-opacity': IS_DARK ? 0.34 : 0.25,
            'line-blur': 3
          }
        }, beforeId);

        // Core Layer: Crisp colored line (dashed for flights/inter-day arcs, solid for road routes)
        const corePaint = {
          'line-color': color,
          'line-width': 3.2,
          'line-opacity': 0.96
        };
        if (isFlightOrBridge) {
          corePaint['line-dasharray'] = [2, 2];
        }
        map.addLayer({
          id: id + '-core',
          type: 'line',
          source: id,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: corePaint
        }, beforeId);

        // Subtle Animated Flow Highlight Overlay
        const flowLayerId = id + '-flow';
        map.addLayer({
          id: flowLayerId,
          type: 'line',
          source: id,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': 1.6,
            'line-opacity': isFlightOrBridge ? 0.55 : 0.42,
            'line-dasharray': [0, 4, 3]
          }
        }, beforeId);
        animatedFlowLayers.push(flowLayerId);
      }

      // Smooth requestAnimationFrame dash flow animation
      const dashSequence = [
        [0, 4, 3],
        [0.5, 4, 2.5],
        [1, 4, 2],
        [1.5, 4, 1.5],
        [2, 4, 1],
        [2.5, 4, 0.5],
        [3, 4, 0],
        [0, 0.5, 3, 3.5],
        [0, 1, 3, 3],
        [0, 1.5, 3, 2.5],
        [0, 2, 3, 2],
        [0, 2.5, 3, 1.5],
        [0, 3, 3, 1],
        [0, 3.5, 3, 0.5]
      ];
      let dashStep = 0;
      let lastTick = 0;
      function animateDashFlow(timestamp) {
        if (timestamp - lastTick > 75 && animatedFlowLayers.length > 0) {
          lastTick = timestamp;
          dashStep = (dashStep + 1) % dashSequence.length;
          const nextDash = dashSequence[dashStep];
          animatedFlowLayers.forEach(function(layerId) {
            try {
              if (map.getLayer(layerId)) {
                map.setPaintProperty(layerId, 'line-dasharray', nextDash);
              }
            } catch (e) {}
          });
        }
        requestAnimationFrame(animateDashFlow);
      }

      // Dual street routing: Mapbox Directions API first, OSRM open engine fallback
      async function fetchRoadRoute(segmentStops, sourceId, color, keepDashed) {
        if (!segmentStops || segmentStops.length < 2) return;
        const coordStr = segmentStops.slice(0, 24).map(function(s) { return s.lng + ',' + s.lat; }).join(';');
        const dashedFlag = Boolean(keepDashed);

        // 1) Try Mapbox Directions API
        if (TOKEN) {
          const mbUrl = 'https://api.mapbox.com/directions/v5/mapbox/driving/' + coordStr + '?geometries=geojson&overview=full&access_token=' + encodeURIComponent(TOKEN);
          try {
            const res = await fetch(mbUrl);
            if (res && res.ok) {
              const data = await res.json();
              const coords = data && data.routes && data.routes[0] && data.routes[0].geometry && data.routes[0].geometry.coordinates;
              if (Array.isArray(coords) && coords.length >= 2) {
                addOrUpdateRouteSource(sourceId, snapPolylineToStops(coords, segmentStops), color, dashedFlag);
                return;
              }
            }
          } catch (e) {}
        }

        // 2) Fallback to OSRM Open Routing Engine
        try {
          const osrmUrl = 'https://router.project-osrm.org/route/v1/driving/' + coordStr + '?geometries=geojson&overview=full';
          const res = await fetch(osrmUrl);
          if (res && res.ok) {
            const data = await res.json();
            const coords = data && data.routes && data.routes[0] && data.routes[0].geometry && data.routes[0].geometry.coordinates;
            if (Array.isArray(coords) && coords.length >= 2) {
              addOrUpdateRouteSource(sourceId, snapPolylineToStops(coords, segmentStops), color, dashedFlag);
            }
          }
        } catch (e) {}
      }

      function buildDayGroups(list) {
        const byDay = {};
        list.forEach(function(s) {
          if (!byDay[s.dayNum]) byDay[s.dayNum] = [];
          byDay[s.dayNum].push(s);
        });
        return byDay;
      }

      function fitRouteCamera(bounds) {
        map.resize();
        if (STOPS.length >= 2 || (USER_LOCATION && NEXT_TARGET_STOP_ID)) {
          map.fitBounds(bounds, {
            padding: { top: 62, bottom: 88, left: 40, right: 56 },
            maxZoom: 14.4,
            duration: 0
          });
          if (MAX_SPAN < 0.4 && map.getZoom() < 10.5) {
            map.jumpTo({ center: INITIAL_CENTER, zoom: INITIAL_ZOOM });
          }
        } else if (STOPS.length === 1) {
          map.jumpTo({ center: [STOPS[0].lng, STOPS[0].lat], zoom: 13.5 });
        }
      }

      window.focusUserGps = function() {
        if (USER_LOCATION) {
          map.flyTo({ center: [USER_LOCATION.lng, USER_LOCATION.lat], zoom: 13.8, duration: 700 });
        } else if (routeBounds) {
          fitRouteCamera(routeBounds);
        }
      };

      map.on('style.load', filterNoiseLayers);

      map.on('load', function() {
        filterNoiseLayers();
        map.resize();
        if (STOPS.length === 0) return;

        // 1. Render numbered stop pins as NATIVE WebGL GeoJSON circle + symbol layers
        //    so pins & route polylines share the EXACT same WebGL projection matrix (0.0px drift!)
        const bounds = new mapboxgl.LngLatBounds();
        const stopFeatures = STOPS.map(function(stop) {
          bounds.extend([stop.lng, stop.lat]);
          return {
            type: 'Feature',
            properties: {
              id: stop.id,
              indexLabel: String(stop.index),
              name: stop.name,
              category: stop.category,
              color: stop.color,
              completed: Boolean(stop.completed),
              dayNum: stop.dayNum
            },
            geometry: {
              type: 'Point',
              coordinates: [stop.lng, stop.lat]
            }
          };
        });
        routeBounds = bounds;

        map.addSource('nx-stops-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: stopFeatures
          }
        });

        map.addLayer({
          id: 'nx-stops-halo',
          type: 'circle',
          source: 'nx-stops-source',
          paint: {
            'circle-radius': [
              'case',
              ['==', ['get', 'id'], activeStopId || ''], 20,
              15
            ],
            'circle-color': ['get', 'color'],
            'circle-opacity': [
              'case',
              ['==', ['get', 'id'], activeStopId || ''], 0.30,
              0.14
            ]
          }
        });

        map.addLayer({
          id: 'nx-stops-circle',
          type: 'circle',
          source: 'nx-stops-source',
          paint: {
            'circle-radius': [
              'case',
              ['==', ['get', 'id'], activeStopId || ''], 15,
              13
            ],
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2.8
          }
        });

        map.addLayer({
          id: 'nx-stops-label',
          type: 'symbol',
          source: 'nx-stops-source',
          layout: {
            'text-field': ['get', 'indexLabel'],
            'text-size': 12,
            'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
            'text-allow-overlap': true,
            'text-ignore-placement': true
          },
          paint: {
            'text-color': '#FFFFFF'
          }
        });

        function handleStopLayerClick(ev) {
          const feat = ev && ev.features && ev.features[0];
          const sid = feat && feat.properties && feat.properties.id;
          if (!sid) return;
          window.focusStop(sid);
          notifyNative({ type: 'SELECT_STOP', stopId: sid });
        }
        map.on('click', 'nx-stops-circle', handleStopLayerClick);
        map.on('click', 'nx-stops-label', handleStopLayerClick);

        // 2. Fit camera safely once immediately, on layout settle, and on ANY WebView resize!
        fitRouteCamera(bounds);
        setTimeout(function() { fitRouteCamera(bounds); }, 250);
        window.addEventListener('resize', function() {
          window.handleMapResize();
        });
        if (typeof ResizeObserver !== 'undefined') {
          try {
            const ro = new ResizeObserver(function() {
              window.handleMapResize();
            });
            ro.observe(document.getElementById('map'));
          } catch (e) {}
        }

        // 3. Render Dual-Engine Routes (Bezier Arcs for long-haul/preview + Real Road Routes for driving)
        const byDay = buildDayGroups(STOPS);
        const dayKeys = Object.keys(byDay).sort(function(a, b) { return Number(a) - Number(b); });
        let drewAnyDayLine = false;

        dayKeys.forEach(function(dayKey) {
          const dayStops = byDay[dayKey];
          if (dayStops.length >= 2) {
            drewAnyDayLine = true;
            const color = dayStops[0].color;
            const sourceId = 'route-day-' + dayKey;
            const spanKm = haversineKm(
              [dayStops[0].lng, dayStops[0].lat],
              [dayStops[dayStops.length - 1].lng, dayStops[dayStops.length - 1].lat]
            );
            const isFlight = spanKm >= 80 || dayStops[0].transitMode === 'FLIGHT';

            // Always start with smooth Quadratic Bezier curve (never stiff straight lines)
            const curvedPreview = buildCurvedPolylineForStops(dayStops, isFlight ? 0.22 : 0.12);
            addOrUpdateRouteSource(sourceId, curvedPreview, color, isFlight);

            // For intra-city/driving legs, upgrade smoothly to real street-hugging route
            if (!isFlight) {
              fetchRoadRoute(dayStops, sourceId, color);
            }
          }
        });

        // Connect consecutive stops across days so multi-day journeys always form a continuous connected plan
        if (STOPS.length >= 2 && (!drewAnyDayLine || dayKeys.length > 1)) {
          if (!drewAnyDayLine) {
            const spanKm = haversineKm(
              [STOPS[0].lng, STOPS[0].lat],
              [STOPS[STOPS.length - 1].lng, STOPS[STOPS.length - 1].lat]
            );
            const isFlight = spanKm >= 80;
            const fullColor = IS_DARK ? '#38BDF8' : '#0E1B2C';
            const curvedFull = buildCurvedPolylineForStops(STOPS, isFlight ? 0.22 : 0.14);
            addOrUpdateRouteSource('route-full', curvedFull, fullColor, isFlight);
            if (!isFlight) {
              fetchRoadRoute(STOPS, 'route-full', fullColor);
            }
          } else {
            for (let i = 0; i < dayKeys.length - 1; i++) {
              const prevDay = byDay[dayKeys[i]];
              const nextDay = byDay[dayKeys[i + 1]];
              if (prevDay.length > 0 && nextDay.length > 0) {
                const a = prevDay[prevDay.length - 1];
                const b = nextDay[0];
                const bridgeKm = haversineKm([a.lng, a.lat], [b.lng, b.lat]);
                const bridgeArc = createCurvedArc([a.lng, a.lat], [b.lng, b.lat], bridgeKm >= 80 ? 0.22 : 0.16, 60);
                addOrUpdateRouteSource('route-bridge-' + i, bridgeArc, bridgeKm >= 80 ? '#0284C7' : '#64748B', true);
              }
            }
          }
        }

        // 4. Live GPS Blue Dot & Dashed Blue Route to First Uncompleted Stop (1 -> 2 -> 3; none when all done)
        const nextActiveStop = NEXT_TARGET_STOP_ID
          ? STOPS.find(function(s) { return s.id === NEXT_TARGET_STOP_ID; }) || null
          : null;
        if (USER_LOCATION) {
          map.addSource('nx-user-gps-source', {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [USER_LOCATION.lng, USER_LOCATION.lat] },
              properties: { label: 'Your GPS' }
            }
          });
          map.addLayer({
            id: 'nx-user-gps-halo',
            type: 'circle',
            source: 'nx-user-gps-source',
            paint: { 'circle-radius': 16, 'circle-color': '#0284C7', 'circle-opacity': 0.24 }
          });
          map.addLayer({
            id: 'nx-user-gps-dot',
            type: 'circle',
            source: 'nx-user-gps-source',
            paint: { 'circle-radius': 7.5, 'circle-color': '#0284C7', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }
          });

          if (nextActiveStop) {
            const gpsDistKm = haversineKm([USER_LOCATION.lng, USER_LOCATION.lat], [nextActiveStop.lng, nextActiveStop.lat]);
            if (gpsDistKm <= 200) {
              bounds.extend([USER_LOCATION.lng, USER_LOCATION.lat]);
              fitRouteCamera(bounds);
            }

            const gpsLegStops = [
              { lng: USER_LOCATION.lng, lat: USER_LOCATION.lat },
              { lng: nextActiveStop.lng, lat: nextActiveStop.lat }
            ];
            const gpsPreview = createCurvedArc([USER_LOCATION.lng, USER_LOCATION.lat], [nextActiveStop.lng, nextActiveStop.lat], 0.08, 40);
            addOrUpdateRouteSource('nx-gps-route', gpsPreview, '#0284C7', true);
            if (gpsDistKm < 120) {
              fetchRoadRoute(gpsLegStops, 'nx-gps-route', '#0284C7', true);
            }
          }
        }

        // Start smooth flowing dash animation
        requestAnimationFrame(animateDashFlow);
      });
    })();
  </script>
</body>
</html>`;
}

export default function InteractiveMapboxRouteMap({
  stops = [],
  mapboxToken,
  isDark = false,
  focusedStopId = null,
  onSelectStop,
  fallbackStaticImageUrl = null,
  headerOverlay = null,
  footerOverlay = null,
  userLocation = null,
  gpsStatus = 'idle',
  onLocateGps,
  fullScreen = false,
}) {
  const webViewRef = useRef(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const mapHtml = useMemo(
    () => buildInteractiveMapboxHtml({ stops, mapboxToken, isDark, userLocation }),
    [stops, mapboxToken, isDark, userLocation]
  );

  useEffect(() => {
    if (focusedStopId && webViewRef.current?.injectJavaScript) {
      const safeId = JSON.stringify(String(focusedStopId));
      webViewRef.current.injectJavaScript(`window.focusStop && window.focusStop(${safeId}); true;`);
    }
  }, [focusedStopId]);

  useEffect(() => {
    if (webViewRef.current?.injectJavaScript) {
      const timer = setTimeout(() => {
        webViewRef.current?.injectJavaScript?.('window.handleMapResize && window.handleMapResize(); true;');
      }, 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isExpanded]);

  const handleMessage = (event) => {
    try {
      const parsed = JSON.parse(event?.nativeEvent?.data || '{}');
      if (parsed?.type === 'SELECT_STOP' && parsed.stopId && typeof onSelectStop === 'function') {
        onSelectStop(parsed.stopId);
      }
    } catch (_) {}
  };

  const mapHeight = isExpanded ? 390 : 242;

  return (
    <View
      testID="interactive-mapbox-container"
      accessibilityState={{ expanded: fullScreen || isExpanded }}
      style={[
        styles.container,
        fullScreen ? { flex: 1 } : { height: mapHeight },
        {
          backgroundColor: isDark ? '#0B131F' : '#E2E8F0',
        },
      ]}
    >
      {/* Background static Mapbox image acts as instant placeholder while WebView boots */}
      {fallbackStaticImageUrl ? (
        <Image
          testID="plan-mapbox-route-image"
          source={{ uri: fallbackStaticImageUrl }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}

      {/* Full Interactive Mapbox GL JS v3 Vector Map with TREK Visual Engine */}
      {Platform.OS === 'web' ? (
        <iframe
          title="Nomadix Interactive Mapbox Route"
          srcDoc={mapHtml}
          style={{ width: '100%', height: '100%', border: 0 }}
        />
      ) : (
        <WebView
          ref={webViewRef}
          testID="interactive-mapbox-webview"
          originWhitelist={['*']}
          source={{ html: mapHtml, baseUrl: 'https://api.mapbox.com' }}
          style={styles.webView}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          nestedScrollEnabled={true}
          mixedContentMode="always"
          onMessage={handleMessage}
        />
      )}

      {/* Optional top & bottom compact overlays */}
      {headerOverlay}
      {footerOverlay}

      {/* Synchronized Live GPS Locate Button (1:1 parity with Web MapboxRouteMap) */}
      <TouchableOpacity
        testID="map-locate-gps-btn"
        accessibilityRole="button"
        accessibilityLabel="Locate my GPS position"
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        style={[
          styles.gpsLocateBtn,
          {
            bottom: footerOverlay ? 72 : 16,
            backgroundColor: userLocation
              ? '#0284C7'
              : isDark
              ? 'rgba(18, 19, 22, 0.94)'
              : 'rgba(255, 255, 255, 0.96)',
            borderColor: userLocation
              ? '#0284C7'
              : isDark
              ? '#2A2D35'
              : 'rgba(15, 23, 42, 0.14)',
          },
        ]}
        onPress={() => {
          onLocateGps?.();
          if (userLocation && webViewRef.current?.injectJavaScript) {
            webViewRef.current.injectJavaScript('window.focusUserGps && window.focusUserGps(); true;');
          }
        }}
        activeOpacity={0.85}
      >
        <Text
          style={{
            fontSize: 11,
            fontWeight: '800',
            color: userLocation ? '#FFFFFF' : isDark ? '#FFFFFF' : '#0E1B2C',
          }}
        >
          {gpsStatus === 'locating' ? '...' : userLocation ? 'GPS ON' : 'GPS'}
        </Text>
      </TouchableOpacity>

      {/* Expand / Collapse Interactive Map Size Toggle cleanly tucked at top-right */}
      <TouchableOpacity
        testID="btn-toggle-map-expand"
        style={[
          styles.expandBtn,
          {
            backgroundColor: isDark ? 'rgba(18, 19, 22, 0.92)' : 'rgba(255, 255, 255, 0.95)',
            borderColor: isDark ? '#2A2D35' : 'rgba(15, 23, 42, 0.1)',
          },
        ]}
        onPress={() => setIsExpanded((prev) => !prev)}
        activeOpacity={0.85}
      >
        <Text style={[styles.expandBtnText, { color: isDark ? '#FFFFFF' : '#0E1B2C' }]}>
          {isExpanded ? '⤡' : '⤢'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  expandBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 4,
  },
  expandBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  gpsLocateBtn: {
    position: 'absolute',
    right: 14,
    minWidth: 54,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 15,
  },
});
