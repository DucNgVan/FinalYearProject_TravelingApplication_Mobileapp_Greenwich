import { useAuthStore } from '../../../src/stores/auth.store';
import apiClient from '../../../src/api/client';

jest.mock('../../../src/api/client');

describe('Unit Test: Auth Store (Zustand State Management)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  test('RED-FE-04: useAuthStore should initialize in unauthenticated state', () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isLoading).toBe(false);
  });

  test('RED-FE-05: useAuthStore.login should call API, update user state, and set isAuthenticated true', async () => {
    const mockUserData = {
      user: { id: 'user-01', email: 'traveler@nomadix.vn', fullName: 'Nguyen Van Duc' },
      tokens: { accessToken: 'token-abc-123', refreshToken: 'refresh-xyz-456' },
    };

    apiClient.post.mockResolvedValueOnce(mockUserData);

    await useAuthStore.getState().login('traveler@nomadix.vn', 'CorrectPassword2026!');

    const state = useAuthStore.getState();
    expect(apiClient.post).toHaveBeenCalledWith('/auth/login', {
      email: 'traveler@nomadix.vn',
      password: 'CorrectPassword2026!',
    });
    expect(state.user).toEqual(mockUserData.user);
    expect(state.accessToken).toBe('token-abc-123');
    expect(state.isAuthenticated).toBe(true);
    expect(state.error).toBeNull();
  });

  test('RED-FE-06: useAuthStore.logout should clear user credentials and reset state to initial', () => {
    useAuthStore.setState({
      user: { id: 'user-01', email: 'traveler@nomadix.vn' },
      accessToken: 'token-abc-123',
      isAuthenticated: true,
    });

    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  test('should register user and set tokens on success', async () => {
    const mockUserData = {
      user: { id: 'user-02', email: 'new@nomadix.vn', fullName: 'Nguyen Van Duc' },
      tokens: { accessToken: 'token-reg-123', refreshToken: 'refresh-reg-456' },
    };

    apiClient.post.mockResolvedValueOnce(mockUserData);

    await useAuthStore.getState().register({
      fullName: 'Nguyen Van Duc',
      email: 'new@nomadix.vn',
      password: 'CorrectPassword2026!',
    });

    const state = useAuthStore.getState();
    expect(state.user).toEqual(mockUserData.user);
    expect(state.accessToken).toBe('token-reg-123');
    expect(state.isAuthenticated).toBe(true);
  });

  test('should handle login error and update error state', async () => {
    apiClient.post.mockRejectedValueOnce(new Error('Invalid credentials'));

    await expect(
      useAuthStore.getState().login('wrong@nomadix.vn', 'wrongpass')
    ).rejects.toThrow('Invalid credentials');

    const state = useAuthStore.getState();
    expect(state.error).toBe('Invalid credentials');
    expect(state.isLoading).toBe(false);
    expect(state.isAuthenticated).toBe(false);
  });

  test('should handle register error and update error state', async () => {
    apiClient.post.mockRejectedValueOnce(new Error('Email already taken'));

    await expect(
      useAuthStore.getState().register({
        fullName: 'Test User',
        email: 'taken@nomadix.vn',
        password: 'Password123!',
      })
    ).rejects.toThrow('Email already taken');

    const state = useAuthStore.getState();
    expect(state.error).toBe('Email already taken');
    expect(state.isLoading).toBe(false);
  });

  test('RED-GOOG-MOB-02: useAuthStore.loginWithGoogle forwards authorization code + redirectUri to POST /auth/google and sets authenticated state', async () => {
    const mockGoogleUser = {
      user: {
        id: 'user-goog-mob-1',
        email: 'iphone.user@gmail.com',
        fullName: 'Duc iPhone',
        avatarUrl: 'https://lh3.googleusercontent.com/a.jpg',
      },
      accessToken: 'jwt-goog-mob-access',
      refreshToken: 'jwt-goog-mob-refresh',
    };

    apiClient.post.mockResolvedValueOnce(mockGoogleUser);

    await useAuthStore.getState().loginWithGoogle({
      code: '4/0A_iphone_code_777',
      redirectUri: 'https://nomadix-web.onrender.com/auth/google/callback',
      verifyReal: true,
    });

    expect(apiClient.post).toHaveBeenCalledWith('/auth/google', {
      code: '4/0A_iphone_code_777',
      redirectUri: 'https://nomadix-web.onrender.com/auth/google/callback',
      verifyReal: true,
    });
    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user.email).toBe('iphone.user@gmail.com');
    expect(state.accessToken).toBe('jwt-goog-mob-access');
    expect(state.refreshToken).toBe('jwt-goog-mob-refresh');
  });

  test('RED-SYNC-MOB-01: useAuthStore.fetchCurrentUser hydrates latest user profile from GET /auth/me', async () => {
    useAuthStore.setState({
      user: {
        id: 'user-sync-1',
        email: 'ducnv1792005@gmail.com',
        fullName: 'Old Stale Name',
        avatarUrl: 'https://lh3.googleusercontent.com/old.jpg',
      },
      accessToken: 'jwt-live-token',
      isAuthenticated: true,
      isGuest: false,
    });

    apiClient.get.mockResolvedValueOnce({
      user: {
        id: 'user-sync-1',
        email: 'ducnv1792005@gmail.com',
        fullName: 'Duc Synced Latest',
        phoneNumber: '+84788551709',
        avatarUrl: 'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/latest.jpg',
        xp: 770,
        level: 3,
      },
    });

    const synced = await useAuthStore.getState().fetchCurrentUser();
    expect(apiClient.get).toHaveBeenCalledWith('/auth/me');
    expect(synced.fullName).toBe('Duc Synced Latest');
    expect(useAuthStore.getState().user.fullName).toBe('Duc Synced Latest');
    expect(useAuthStore.getState().user.avatarUrl).toBe(
      'https://pub-f221d1e71c7047498ed6f79267e39802.r2.dev/avatars/latest.jpg'
    );
  });
});
