import { Platform } from 'react-native';

let isPickerActive = false;

/**
 * Unified, iOS 27-safe Expo SDK 58 Image Picker helper.
 * Uses `allowsEditing: true` on iOS photo library picks so native UIImagePickerController
 * presents explicit bottom-left "Cancel" and bottom-right "Choose" buttons (avoiding
 * PHPickerViewController top-right button obstruction and stuck sheets).
 */
export async function pickImageFromDevice({
  source = 'gallery',
  aspect = [4, 3],
  quality = 0.65,
} = {}) {
  if (isPickerActive) {
    return { canceled: true, uri: null, dataUri: null, error: null };
  }
  isPickerActive = true;
  try {
    const ImagePicker = require('expo-image-picker');
    const mediaTypes = ['images'];
    const presentationStyle =
      ImagePicker.UIImagePickerPresentationStyle?.FULL_SCREEN || 'fullScreen';
    const preferredAssetRepresentationMode =
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Compatible || 'compatible';

    let result;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync?.();
      if (perm && !perm.granted && perm.status !== 'granted') {
        return {
          canceled: true,
          uri: null,
          dataUri: null,
          error: 'Camera permission is required to take a photo.',
        };
      }
      result = await ImagePicker.launchCameraAsync({
        mediaTypes,
        allowsEditing: true,
        aspect,
        quality,
        base64: true,
      });
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync?.();
      if (perm && !perm.granted && perm.status !== 'granted' && perm.status !== 'limited') {
        return {
          canceled: true,
          uri: null,
          dataUri: null,
          error: 'Photo library permission is required to choose an image.',
        };
      }
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes,
        allowsEditing: Platform.OS === 'ios' ? true : false,
        allowsMultipleSelection: false,
        selectionLimit: 1,
        aspect,
        quality,
        base64: true,
        presentationStyle,
        preferredAssetRepresentationMode,
      });
    }

    if (result?.canceled || !Array.isArray(result?.assets) || !result.assets[0]?.uri) {
      return { canceled: true, uri: null, dataUri: null, error: null };
    }

    const asset = result.assets[0];
    const mime = asset.mimeType || 'image/jpeg';
    const dataUri = asset.base64 ? `data:${mime};base64,${asset.base64}` : null;
    return {
      canceled: false,
      uri: asset.uri,
      dataUri,
      mimeType: mime,
      error: null,
    };
  } catch {
    return {
      canceled: true,
      uri: null,
      dataUri: null,
      error: 'Unable to open camera or photo library on this device.',
    };
  } finally {
    isPickerActive = false;
  }
}
