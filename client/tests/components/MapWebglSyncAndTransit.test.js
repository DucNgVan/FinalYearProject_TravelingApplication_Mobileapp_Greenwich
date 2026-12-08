import { buildInteractiveMapboxHtml } from '../../src/components/map/InteractiveMapboxRouteMap';

describe('TD-101 TDD RED: WebGL-Synced Mapbox Pins & Zero-Drift ResizeObserver', () => {
  test('RED-FE-MAP-SYNC-01: InteractiveMapboxRouteMap renders numbered pins on native WebGL GeoJSON circle+symbol layers with ResizeObserver so pins NEVER drift off route polylines', () => {
    const html = buildInteractiveMapboxHtml({
      mapboxToken: 'pk.test-token',
      isDark: false,
      stops: [
        { id: 's1', name: 'Cầu Thuận Phước', category: 'Sights', lat: 16.0919, lng: 108.222, dayNumber: 1 },
        { id: 's2', name: 'Mì Quảng Bà Mua', category: 'Restaurant', lat: 16.0692, lng: 108.2186, dayNumber: 1 },
        { id: 's3', name: 'Chợ Đêm Sơn Trà', category: 'Nightlife', lat: 16.063, lng: 108.232, dayNumber: 1 },
      ],
    });

    // Pins MUST be drawn in the same WebGL canvas projection matrix as the route lines (circle + symbol layers)
    expect(html).toContain('nx-stops-source');
    expect(html).toContain('nx-stops-circle');
    expect(html).toContain('nx-stops-label');

    // Must observe container resize & call map.resize() so expand/collapse never desyncs projection
    expect(html).toContain('ResizeObserver');
    expect(html).toContain("window.addEventListener('resize'");

    // Must snap road polyline start & end cleanly to exact stop coordinates so no detached gaps appear
    expect(html).toContain('snapPolylineToStops');
  });
});
