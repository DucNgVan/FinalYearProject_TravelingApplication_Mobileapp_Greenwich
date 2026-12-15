import React from 'react';
import { StyleSheet } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import PlanScreen from '../../src/screens/plan/PlanScreen';
import ProfileScreen from '../../src/screens/account/ProfileScreen';
import AccountSettingsModal from '../../src/screens/account/AccountSettingsModal';
import { useAuthStore } from '../../src/stores/auth.store';
import { useItineraryStore } from '../../src/stores/itinerary.store';
import { useGamificationStore } from '../../src/stores/gamification.store';
import { useThemeStore } from '../../src/stores/theme.store';

import { pickImageFromDevice } from '../../src/utils/imagePicker.util';

jest.mock('../../src/utils/imagePicker.util', () => ({
  pickImageFromDevice: jest.fn().mockResolvedValue({
    canceled: false,
    uri: 'file:///avatar-new.jpg',
    dataUri: 'data:image/jpeg;base64,AAAA',
    mimeType: 'image/jpeg',
    error: null,
  }),
}));

describe('TD-143 Mobile RED: Map GPS Control, Profile Avatar Update & Refined Deep Crimson Logout Button', () => {
  const realUpdateProfile = useAuthStore.getState().updateProfile;
  const sampleTrip = {
    id: 'trip-mob-143',
    title: 'Da Nang Trip',
    destinationCity: 'Da Nang',
    status: 'ACTIVE',
    collaborators: [{ userId: 'u-mob-143', fullName: 'Duc Traveler', role: 'OWNER', status: 'ACCEPTED' }],
    days: [
      {
        dayIndex: 1,
        dayNumber: 1,
        items: [
          { id: 'st-1', name: 'Cham Museum', category: 'Culture', lat: 16.0605, lng: 108.2234, completed: false },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.getState().setThemeMode('light');
    useAuthStore.setState({
      user: {
        id: 'u-mob-143',
        fullName: 'Duc Traveler',
        email: 'duc@nomadix.vn',
        avatarUrl: null,
      },
      isAuthenticated: true,
      accessToken: 'tok-mob-143',
      updateProfile: jest.fn().mockResolvedValue({
        id: 'u-mob-143',
        fullName: 'Duc Traveler',
        email: 'duc@nomadix.vn',
        avatarUrl: 'https://cdn.nomadix.app/avatars/mob-143.jpg',
      }),
      fetchCurrentUser: jest.fn().mockResolvedValue(null),
      logout: jest.fn(),
    });
    useGamificationStore.setState({
      fetchProfile: jest.fn().mockResolvedValue(null),
    });
    useItineraryStore.setState({
      trips: [sampleTrip],
      currentTrip: sampleTrip,
      isLoading: false,
      fetchTrips: jest.fn().mockResolvedValue([sampleTrip]),
    });
  });

  test('RED-TD143-MOB-01: PlanScreen Map mode renders interactive GPS locate button synchronized with Web', () => {
    const { getByTestId } = render(<PlanScreen />);
    fireEvent.press(getByTestId('itinerary-toggle-map-btn'));

    const gpsBtn = getByTestId('map-locate-gps-btn');
    expect(gpsBtn).toBeTruthy();
    fireEvent.press(gpsBtn);
  });

  test('RED-TD145-MOB-01: ProfileScreen & AccountSettingsModal invoke real pickImageFromDevice (1:1 aspect), update avatar, position camera badge away from Lv pill, and keep deep crimson Logout', async () => {
    const actualPicker = jest.requireActual('../../src/utils/imagePicker.util');
    expect(typeof actualPicker.pickImageFromDevice).toBe('function');

    const updateProfileMock = useAuthStore.getState().updateProfile;

    const { getByTestId } = render(<ProfileScreen />);

    // Camera badge is positioned at top-right so it never overlaps the bottom-left Lv pill
    const camBadge = getByTestId('profile-avatar-camera-badge');
    const camBadgeStyle = StyleSheet.flatten(camBadge.props.style);
    expect(camBadgeStyle.top).toBe(-2);
    expect(camBadgeStyle.bottom).toBeUndefined();

    // Avatar update trigger on Profile Hero invokes real pickImageFromDevice
    const avatarBtn = getByTestId('profile-change-avatar-btn');
    expect(avatarBtn).toBeTruthy();
    fireEvent.press(avatarBtn);

    await waitFor(() => {
      expect(pickImageFromDevice).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'gallery',
          aspect: [1, 1],
        })
      );
      expect(updateProfileMock).toHaveBeenCalledWith(
        expect.objectContaining({
          avatarFileData: 'data:image/jpeg;base64,AAAA',
        })
      );
    });

    // Logout button uses deep crimson #B91C1C with crisp white text (no glaring neon red tint)
    const logoutBtn = getByTestId('profile-logout-btn');
    const logoutFlat = StyleSheet.flatten(logoutBtn.props.style);
    expect(logoutFlat.backgroundColor).toBe('#B91C1C');

    // AccountSettingsModal Change Photo button also calls pickImageFromDevice & persists avatarFileData
    pickImageFromDevice.mockClear();
    updateProfileMock.mockClear();
    const modal = render(<AccountSettingsModal visible={true} onClose={jest.fn()} />);
    const modalAvatarBtn = modal.getByTestId('account-change-avatar-btn');
    expect(modalAvatarBtn).toBeTruthy();
    fireEvent.press(modalAvatarBtn);

    await waitFor(() => {
      expect(pickImageFromDevice).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'gallery',
          aspect: [1, 1],
        })
      );
      expect(updateProfileMock).toHaveBeenCalledWith(
        expect.objectContaining({
          avatarFileData: 'data:image/jpeg;base64,AAAA',
        })
      );
    });
  });

  test('RED-TD148-MOB-02: imagePicker normalizes iOS image/heif base64 to data:image/jpeg and auth.store.updateProfile rejects & rolls back on avatar API failure', async () => {
    const ImagePicker = require('expo-image-picker');
    const prevReq = ImagePicker.requestMediaLibraryPermissionsAsync;
    const prevLaunch = ImagePicker.launchImageLibraryAsync;
    ImagePicker.requestMediaLibraryPermissionsAsync = jest
      .fn()
      .mockResolvedValue({ granted: true, status: 'granted' });
    ImagePicker.launchImageLibraryAsync = jest.fn().mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///IMG_0001.HEIC',
          mimeType: 'image/heif',
          base64: 'FAKEJPEGBYTES',
        },
      ],
    });

    try {
      const actualPicker = jest.requireActual('../../src/utils/imagePicker.util');
      const picked = await actualPicker.pickImageFromDevice({
        source: 'gallery',
        aspect: [1, 1],
        quality: 0.45,
      });
      expect(picked.canceled).toBe(false);
      expect(picked.dataUri).toBe('data:image/jpeg;base64,FAKEJPEGBYTES');
      expect(picked.mimeType).toBe('image/jpeg');
    } finally {
      ImagePicker.requestMediaLibraryPermissionsAsync = prevReq;
      ImagePicker.launchImageLibraryAsync = prevLaunch;
    }

    // Verify real auth.store.updateProfile rolls back avatarUrl & throws when PUT /auth/profile fails
    const apiClient = require('../../src/api/client').default;
    const putSpy = jest
      .spyOn(apiClient, 'put')
      .mockRejectedValueOnce({ status: 503, message: 'Server unavailable' });

    const actualAuthStore = useAuthStore;
    actualAuthStore.setState({
      user: {
        id: 'u-real-148',
        fullName: 'Duc',
        email: 'duc@nomadix.vn',
        avatarUrl: 'https://cdn.nomadix.app/old-avatar.jpg',
      },
      accessToken: 'tok-real-148',
      isGuest: false,
      isAuthenticated: true,
      updateProfile: realUpdateProfile,
    });

    await expect(
      actualAuthStore.getState().updateProfile({
        avatarFileData: 'data:image/jpeg;base64,FAKEJPEGBYTES',
      })
    ).rejects.toMatchObject({ status: 503 });

    expect(actualAuthStore.getState().user.avatarUrl).toBe(
      'https://cdn.nomadix.app/old-avatar.jpg'
    );
    putSpy.mockRestore();
  });
});
