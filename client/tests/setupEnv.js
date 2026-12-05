// Setup env shim for Jest with React Native 0.86
process.env.EXPO_PUBLIC_MAPBOX_TOKEN =
  process.env.EXPO_PUBLIC_MAPBOX_TOKEN || 'pk.test_nomadix_mapbox_token_2026';
try {
  const { NativeModules } = require('react-native');
  if (NativeModules && NativeModules.StatusBarManager) {
    NativeModules.StatusBarManager.setNetworkActivityIndicatorVisible = jest.fn();
    NativeModules.StatusBarManager.setColor = jest.fn();
    NativeModules.StatusBarManager.setStyle = jest.fn();
    NativeModules.StatusBarManager.setHidden = jest.fn();
  }
} catch (e) {}

try {
  const NativeStatusBarManagerIOS = require('react-native/src/private/specs_DEPRECATED/modules/NativeStatusBarManagerIOS').default;
  if (NativeStatusBarManagerIOS) {
    NativeStatusBarManagerIOS.setNetworkActivityIndicatorVisible = jest.fn();
  }
} catch (e) {}

// Proper mock for react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children, style, ...props }) => React.createElement(View, { style, ...props }, children),
    SafeAreaConsumer: ({ children }) => children(inset),
    SafeAreaView: ({ children, style, ...props }) => React.createElement(View, { style, ...props }, children),
    useSafeAreaInsets: () => inset,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

// Mock Expo AuthSession & WebBrowser for real Google OAuth tests
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn().mockResolvedValue({
    type: 'success',
    url: 'nomadix://oauthredirect#access_token=ya29.mock-google-access-token&token_type=Bearer',
  }),
}));

jest.mock('expo-auth-session', () => ({
  makeRedirectUri: jest.fn(() => 'nomadix://oauthredirect'),
}));

jest.mock('expo-auth-session/providers/google', () => ({
  useAuthRequest: jest.fn(() => [
    { url: 'https://accounts.google.com/o/oauth2/v2/auth' },
    null,
    jest.fn().mockResolvedValue({
      type: 'success',
      authentication: {
        idToken: 'eyJhbGciOiJSUzI1NiJ9.mock-google-id-token.sig',
        accessToken: 'ya29.mock-google-access-token',
      },
    }),
  ]),
}));

// Mock react-native-webview for interactive Mapbox GL JS map tests
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockWebView = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: jest.fn(),
      reload: jest.fn(),
    }));
    return React.createElement(View, props, props.children);
  });
  return {
    __esModule: true,
    default: MockWebView,
    WebView: MockWebView,
  };
});

// Mock expo-image-picker & expo-location for Trip Memories & Home Feed photo/GPS capture
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted', granted: true }),
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted', granted: true }),
  launchCameraAsync: jest.fn().mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///mock/captured-memory.jpg', width: 1080, height: 1350 }],
  }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///mock/gallery-photo.jpg', width: 1080, height: 1350 }],
  }),
  MediaTypeOptions: { Images: 'Images' },
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted', granted: true }),
  getCurrentPositionAsync: jest.fn().mockResolvedValue({
    coords: { latitude: 16.0984, longitude: 108.2821, accuracy: 12 },
  }),
  reverseGeocodeAsync: jest.fn().mockResolvedValue([
    {
      name: 'Sơn Trà Marina',
      street: 'Hồ Xanh',
      district: 'Sơn Trà',
      city: 'Đà Nẵng',
      country: 'Vietnam',
    },
  ]),
  Accuracy: { Balanced: 3, High: 4 },
}));

process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  '1087387228323-0krktp3url0h8eheeogi7qq31e5ar4f0.apps.googleusercontent.com';

module.exports = {};
