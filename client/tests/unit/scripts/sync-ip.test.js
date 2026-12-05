const path = require('path');
const fs = require('fs');

// The module will export getLanIp and updateEnvContent
// In RED phase, this will fail before implementation exists.
let syncIpModule;
try {
  syncIpModule = require('../../../scripts/sync-ip');
} catch (e) {
  syncIpModule = null;
}

describe('Unit Test: Auto-Sync Wi-Fi LAN IP Script (sync-ip)', () => {
  test('RED-SYNC-IP-01: should extract valid non-internal IPv4 from network interfaces', () => {
    expect(syncIpModule).not.toBeNull();
    const { getLanIp } = syncIpModule;

    const mockInterfaces = {
      lo0: [
        { address: '127.0.0.1', family: 'IPv4', internal: true }
      ],
      en0: [
        { address: 'fe80::1', family: 'IPv6', internal: false },
        { address: '172.15.144.50', family: 'IPv4', internal: false }
      ]
    };

    const ip = getLanIp(mockInterfaces);
    expect(ip).toBe('172.15.144.50');
  });

  test('RED-SYNC-IP-02: should preserve existing env variables while updating EXPO_PUBLIC_API_URL', () => {
    expect(syncIpModule).not.toBeNull();
    const { updateEnvContent } = syncIpModule;

    const currentEnv = [
      '# Nomadix Configuration',
      'EXPO_PUBLIC_API_URL=http://192.168.1.106:5001/api/v1',
      'EXPO_PUBLIC_MAPBOX_TOKEN=pk.eyJ1IjoiZHVjbnYxNzkyMDA1In0.secret',
      ''
    ].join('\n');

    const updated = updateEnvContent(currentEnv, '172.15.144.50', 5001);

    expect(updated).toContain('EXPO_PUBLIC_API_URL=http://172.15.144.50:5001/api/v1');
    expect(updated).toContain('EXPO_PUBLIC_MAPBOX_TOKEN=pk.eyJ1IjoiZHVjbnYxNzkyMDA1In0.secret');
    expect(updated).not.toContain('192.168.1.106');
  });

  test('RED-SYNC-IP-03: should not overwrite EXPO_PUBLIC_API_URL if it is configured with a tunnel or https URL', () => {
    expect(syncIpModule).not.toBeNull();
    const { updateEnvContent } = syncIpModule;

    const tunnelEnv = [
      'EXPO_PUBLIC_API_URL=https://nomadix-dev.loca.lt/api/v1',
      'EXPO_PUBLIC_MAPBOX_TOKEN=pk.secret'
    ].join('\n');

    const updated = updateEnvContent(tunnelEnv, '172.15.144.50', 5001);
    // Tunnel URL must remain untouched so user can use tunnel across any network
    expect(updated).toContain('EXPO_PUBLIC_API_URL=https://nomadix-dev.loca.lt/api/v1');
  });

  test('RED-SYNC-IP-04: should fallback to 127.0.0.1 when no external interface is found', () => {
    expect(syncIpModule).not.toBeNull();
    const { getLanIp } = syncIpModule;

    const mockInterfaces = {
      lo0: [
        { address: '127.0.0.1', family: 'IPv4', internal: true }
      ]
    };

    const ip = getLanIp(mockInterfaces);
    expect(ip).toBe('127.0.0.1');
  });
});
