import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useConnectivityStore } from '../../stores/connectivity.store';
import { toServerOrigin } from '../../api/client';

const isJestEnv = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

/**
 * Pre-flight backend connectivity guard banner.
 * Automatically probes GET /health on mount (in runtime) so users immediately see a
 * clear warning BEFORE typing credentials or waiting 10s for an Axios timeout.
 */
export default function ServerStatusBanner({ autoCheck = true, compact = false, style }) {
  const status = useConnectivityStore((s) => s.status);
  const activeBaseUrl = useConnectivityStore((s) => s.activeBaseUrl);
  const lastError = useConnectivityStore((s) => s.lastError);
  const checkServerConnection = useConnectivityStore((s) => s.checkServerConnection);

  useEffect(() => {
    if (!autoCheck || isJestEnv()) return;
    if (status === 'idle') {
      checkServerConnection();
    }
  }, [autoCheck, status, checkServerConnection]);

  if (status === 'idle' || status === 'online') {
    return null;
  }

  const isChecking = status === 'checking';
  const serverOrigin = toServerOrigin(activeBaseUrl);
  const detailMessage = (() => {
    if (!lastError) {
      return `Server ${serverOrigin} is unreachable. Start backend on port 5001 and verify both devices share the same Wi-Fi.`;
    }
    const stripped = String(lastError).replace(/^Cannot connect to Nomadix server\s*/i, '').trim();
    return stripped || `Server ${serverOrigin} is unreachable. Start backend on port 5001 and verify both devices share the same Wi-Fi.`;
  })();

  return (
    <View
      testID="server-status-banner"
      accessibilityRole="alert"
      style={[
        styles.banner,
        isChecking ? styles.bannerChecking : styles.bannerOffline,
        compact && styles.bannerCompact,
        style,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          {isChecking ? (
            <ActivityIndicator size="small" color="#F59E0B" style={{ marginRight: 8 }} />
          ) : (
            <View style={styles.offlineDot} />
          )}
          <Text style={[styles.title, isChecking && styles.titleChecking]}>
            {isChecking
              ? 'Checking connection to Nomadix server...'
              : 'Cannot connect to Nomadix server'}
          </Text>
        </View>

        {!isChecking ? (
          <TouchableOpacity
            testID="server-retry-btn"
            accessibilityRole="button"
            accessibilityLabel="Retry server connection"
            onPress={() => checkServerConnection()}
            style={styles.retryBtn}
            activeOpacity={0.8}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!isChecking ? (
        <Text style={styles.detailText}>{detailMessage}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
    borderWidth: 1,
  },
  bannerCompact: {
    borderRadius: 0,
    marginBottom: 0,
    paddingVertical: 9,
  },
  bannerOffline: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  bannerChecking: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  offlineDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#DC2626',
    marginRight: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
    color: '#991B1B',
    flexShrink: 1,
  },
  titleChecking: {
    color: '#92400E',
  },
  detailText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#7F1D1D',
    marginTop: 5,
  },
  retryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
