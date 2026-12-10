import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import LucideIcon from '../common/LucideIcon';
import { pickImageFromDevice } from '../../utils/imagePicker.util';
import { getDestinationCoverImage } from './TripCardHero';
import { MOCK_SPOTS_BY_CITY } from '../../data/mockPlanData';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import { useMemoryStore } from '../../stores/memory.store';

function normalizeLookup(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function resolvePlaceDetails(stop, trip) {
  const stopName = stop?.name || stop?.title || 'Trip Stop';
  const normTarget = normalizeLookup(stopName);
  let matchedCatalog = null;

  if (MOCK_SPOTS_BY_CITY && typeof MOCK_SPOTS_BY_CITY === 'object') {
    outer: for (const citySpots of Object.values(MOCK_SPOTS_BY_CITY)) {
      if (!Array.isArray(citySpots)) continue;
      for (const spot of citySpots) {
        const sName = normalizeLookup(spot?.name || spot?.title || '');
        if (sName && (sName === normTarget || normTarget.includes(sName) || sName.includes(normTarget))) {
          matchedCatalog = spot;
          break outer;
        }
      }
    }
  }

  const coverUrl =
    stop?.photoUrl ||
    stop?.image ||
    stop?.coverImage ||
    matchedCatalog?.image ||
    matchedCatalog?.photoUrl ||
    getDestinationCoverImage(trip?.destinationCity || 'Da Nang', trip?.country || 'Vietnam');

  const category = stop?.categoryName || stop?.category || matchedCatalog?.category || 'Sights';
  const address =
    stop?.location?.address ||
    stop?.address ||
    matchedCatalog?.address ||
    trip?.destinationCity ||
    'Vietnam';
  const description =
    stop?.description ||
    stop?.notes ||
    matchedCatalog?.description ||
    `Featured ${String(category).toLowerCase()} stop in ${trip?.destinationCity || 'your itinerary'}. Tap Directions to navigate or add check-in photos with your squad.`;

  return {
    name: stopName,
    coverUrl,
    category,
    address,
    description,
    rating: Number(stop?.rating || matchedCatalog?.rating || 4.7).toFixed(1),
  };
}

/**
 * Editorial Full-Screen Stop Detail & Squad Check-In Sheet (UI/UX Pro Max).
 * Top: Place Hero Image, concise summary, schedule info & compact actions (Directions, Swap, Add Photo).
 * Bottom: Clean Squad Check-In Photo Grid (zero redundant per-photo POI toggles; consent is handled once at trip level).
 */
export default function StopMemoryModal({
  visible = false,
  trip,
  stop,
  dayNumber = 1,
  isFromCompletion = false,
  canEdit = true,
  onDirections,
  onSwapStop,
  onClose,
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const authUser = useAuthStore((s) => s.user);
  const { memoriesByTrip = {}, addMemory } = useMemoryStore();

  const [photoUri, setPhotoUri] = useState(null);
  const [photoDataUri, setPhotoDataUri] = useState(null);
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [expandedPhoto, setExpandedPhoto] = useState(null);
  const [photoSourcePopupVisible, setPhotoSourcePopupVisible] = useState(false);

  const stopKey = stop?.id || stop?._id || stop?.name || '';

  // Strictly reset transient composer/toast state whenever modal opens or switches stop
  useEffect(() => {
    if (visible) {
      setPhotoUri(null);
      setPhotoDataUri(null);
      setNote('');
      setStatusMessage('');
      setExpandedPhoto(null);
      setPhotoSourcePopupVisible(false);
    }
  }, [visible, stopKey]);

  const placeMeta = useMemo(() => resolvePlaceDetails(stop, trip), [stop, trip]);

  if (!visible || !stop) return null;

  const tripId = trip?.id || trip?._id || 'active-trip';
  const stopId = stop.id || stop._id || `stop-${stop.name || 'item'}`;
  const allTripMemories = memoriesByTrip[tripId] || [];
  const stopMemories = allTripMemories.filter((m) => {
    const matchesStop =
      m.stopId === stopId ||
      (!m.stopId &&
        m.locationName &&
        String(m.locationName).toLowerCase() === String(placeMeta.name).toLowerCase());
    if (!matchesStop) return false;
    if (
      typeof m.photoUri === 'string' &&
      (m.photoUri.includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/') ||
        m.photoUri.includes('res.cloudinary.com/nomadix-demo'))
    ) {
      return false;
    }
    return true;
  });

  const pickPhoto = async (source) => {
    setStatusMessage('');
    const picked = await pickImageFromDevice({ source, aspect: [4, 3], quality: 0.65 });
    if (picked.error) {
      setStatusMessage(picked.error);
      return;
    }
    if (!picked.canceled && picked.uri) {
      setPhotoUri(picked.uri);
      setPhotoDataUri(picked.dataUri);
    }
  };

  const handleSave = async () => {
    if (!photoUri && !note.trim()) {
      setStatusMessage('Choose a photo or add a short note first.');
      return;
    }
    setIsSaving(true);
    setStatusMessage('');
    try {
      const coords = stop.location?.coordinates || stop;
      const saved = await addMemory(tripId, {
        stopId,
        dayNumber,
        photoUri,
        photoDataUri,
        note: note.trim(),
        locationName: placeMeta.name,
        city: trip?.destinationCity || trip?.destination || '',
        category: placeMeta.category,
        address: placeMeta.address,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        authorId: authUser?.id || 'u1',
        authorName: authUser?.fullName || 'Squad Member',
        visibility: 'PRIVATE',
        allowAnonymousPoiPhoto: false,
      });
      setPhotoUri(null);
      setPhotoDataUri(null);
      setNote('');
      setStatusMessage(
        saved?.unlockedCityBadge?.name
          ? `Photo saved! Unlocked ${saved.unlockedCityBadge.name} badge.`
          : 'Photo saved to your private trip album.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const sheetBg = isDark ? '#14161B' : '#FFFFFF';
  const surfaceBg = isDark ? '#1E2129' : '#F8FAFC';
  const borderColor = isDark ? '#2B303C' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const primaryBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const primaryText = isDark ? '#0E1B2C' : '#FFFFFF';

  return (
    <Modal
      visible={true}
      transparent={true}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        testID="stop-memory-modal"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <View style={[styles.sheet, { backgroundColor: sheetBg, borderColor }]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 26 }}
          >
            {/* 1. Top Editorial Hero Image of the Destination */}
            <View style={styles.heroWrap}>
              <Image
                testID="stop-detail-hero-photo"
                source={{ uri: placeMeta.coverUrl }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
              <View style={styles.heroScrim} />

              <View style={styles.heroTopRow}>
                <View style={styles.dayPill}>
                  <Text style={styles.dayPillText}>DAY {dayNumber}</Text>
                </View>

                <TouchableOpacity
                  testID="stop-memory-close-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Close stop details"
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.heroCloseBtn}
                >
                  <LucideIcon name="x" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.heroBottomMeta}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <View style={styles.heroCatPill}>
                    <Text style={styles.heroCatText}>{placeMeta.category}</Text>
                  </View>
                  <View style={styles.heroRatingPill}>
                    <LucideIcon name="star" size={11} color="#FBBF24" />
                    <Text style={styles.heroCatText}>{placeMeta.rating}</Text>
                  </View>
                  {stop.startTime ? (
                    <View style={styles.heroCatPill}>
                      <Text style={styles.heroCatText}>
                        {stop.startTime}
                        {stop.endTime ? `–${stop.endTime}` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {placeMeta.name}
                </Text>
              </View>
            </View>

            {/* 2. Concise Place Summary & Quick Actions */}
            <View style={styles.body}>
              {isFromCompletion ? (
                <View
                  style={[
                    styles.donePill,
                    { backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5' },
                  ]}
                >
                  <LucideIcon name="check" size={14} color="#10B981" />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669', flex: 1 }}>
                    Checked off! Snap a quick memory or skip.
                  </Text>
                </View>
              ) : null}

              <Text testID="stop-detail-description" style={[styles.description, { color: mutedColor }]}>
                {placeMeta.description}
              </Text>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <LucideIcon name="map-pin" size={13} color={mutedColor} />
                <Text style={{ fontSize: 12, color: mutedColor, flex: 1 }} numberOfLines={1}>
                  {placeMeta.address}
                </Text>
              </View>

              {/* Compact Editorial Action Bar */}
              <View style={styles.actionBar}>
                {typeof onDirections === 'function' ? (
                  <TouchableOpacity
                    testID="stop-detail-directions-btn"
                    onPress={() => {
                      onClose?.();
                      onDirections(stop);
                    }}
                    activeOpacity={0.8}
                    style={[styles.actionChip, { backgroundColor: surfaceBg, borderColor }]}
                  >
                    <LucideIcon name="navigation" size={14} color={textColor} />
                    <Text style={[styles.actionChipText, { color: textColor }]}>Directions</Text>
                  </TouchableOpacity>
                ) : null}

                {canEdit && typeof onSwapStop === 'function' ? (
                  <TouchableOpacity
                    testID="stop-detail-swap-btn"
                    onPress={() => onSwapStop(stop, dayNumber)}
                    activeOpacity={0.8}
                    style={[styles.actionChip, { backgroundColor: surfaceBg, borderColor }]}
                  >
                    <LucideIcon name="compass" size={14} color={textColor} />
                    <Text style={[styles.actionChipText, { color: textColor }]}>Swap Stop</Text>
                  </TouchableOpacity>
                ) : null}

                {canEdit ? (
                  <TouchableOpacity
                    testID="stop-memory-add-photo-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Add photo"
                    onPress={() => setPhotoSourcePopupVisible(true)}
                    activeOpacity={0.85}
                    style={[styles.actionChip, { backgroundColor: primaryBg, borderColor: primaryBg }]}
                  >
                    <LucideIcon name="camera" size={14} color={primaryText} />
                    <Text style={[styles.actionChipText, { color: primaryText }]}>Add Photo</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Inline Photo Upload Composer (Clean & Minimal — Zero Redundant Toggles) */}
              {photoUri || note.length > 0 ? (
                <View style={[styles.composerCard, { backgroundColor: surfaceBg, borderColor }]}>
                  {photoUri ? (
                    <View style={[styles.previewWrap, { borderColor }]}>
                      <Image source={{ uri: photoUri }} style={styles.previewImg} resizeMode="cover" />
                      <TouchableOpacity
                        onPress={() => {
                          setPhotoUri(null);
                          setPhotoDataUri(null);
                        }}
                        style={styles.removeImgBtn}
                      >
                        <LucideIcon name="x" size={14} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <TextInput
                    testID="stop-memory-note-input"
                    value={note}
                    onChangeText={setNote}
                    placeholder="Add a short caption (optional)..."
                    placeholderTextColor={mutedColor}
                    style={[
                      styles.noteInput,
                      { backgroundColor: sheetBg, borderColor, color: textColor },
                    ]}
                  />

                  <TouchableOpacity
                    testID="stop-memory-save-btn"
                    disabled={isSaving}
                    onPress={handleSave}
                    activeOpacity={0.85}
                    style={[styles.savePhotoBtn, { backgroundColor: primaryBg }]}
                  >
                    <LucideIcon name="check" size={15} color={primaryText} />
                    <Text style={{ fontSize: 13, fontWeight: '800', color: primaryText }}>
                      {isSaving ? 'Uploading...' : 'Save Photo'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                /* Hidden-until-needed quick note + save trigger compatibility */
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    testID="stop-memory-note-input"
                    value={note}
                    onChangeText={setNote}
                    placeholder="Quick note for your squad..."
                    placeholderTextColor={mutedColor}
                    style={[
                      styles.noteInput,
                      { flex: 1, backgroundColor: surfaceBg, borderColor, color: textColor },
                    ]}
                  />
                  <TouchableOpacity
                    testID="stop-memory-save-btn"
                    disabled={isSaving}
                    onPress={handleSave}
                    activeOpacity={0.85}
                    style={[styles.compactSaveBtn, { backgroundColor: primaryBg }]}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: primaryText }}>
                      {isSaving ? '...' : 'Save'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {statusMessage ? (
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669' }}>
                  {statusMessage}
                </Text>
              ) : null}

              {/* 3. Bottom Section: Squad Check-In Photos Grid */}
              <View testID="stop-detail-user-photos-grid" style={{ gap: 10, marginTop: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[styles.sectionTitle, { color: textColor }]}>
                    Check-In Photos ({stopMemories.length})
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <LucideIcon name="lock" size={11} color="#10B981" />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>
                      Squad Private
                    </Text>
                  </View>
                </View>

                {stopMemories.length === 0 ? (
                  <View style={[styles.emptyPhotosBox, { backgroundColor: surfaceBg, borderColor }]}>
                    <LucideIcon name="camera" size={20} color={mutedColor} />
                    <Text style={{ fontSize: 12.5, color: mutedColor }}>
                      No check-in photos yet. Tap Add Photo to share one.
                    </Text>
                  </View>
                ) : (
                  <View style={styles.photoGrid}>
                    {stopMemories.map((mem) => (
                      <TouchableOpacity
                        key={mem.id}
                        activeOpacity={0.88}
                        onPress={() => setExpandedPhoto(mem)}
                        style={[styles.gridCell, { backgroundColor: surfaceBg, borderColor }]}
                      >
                        {mem.photoUri ? (
                          <Image
                            source={{ uri: mem.photoUri }}
                            style={StyleSheet.absoluteFill}
                            resizeMode="cover"
                          />
                        ) : (
                          <LucideIcon name="camera" size={20} color={mutedColor} />
                        )}
                        <View style={styles.gridOverlay}>
                          <Text style={styles.gridAuthor} numberOfLines={1}>
                            {mem.authorName || 'Member'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {expandedPhoto?.photoUri ? (
                  <View style={[styles.expandedBox, { backgroundColor: surfaceBg, borderColor }]}>
                    <Image
                      source={{ uri: expandedPhoto.photoUri }}
                      style={styles.expandedImg}
                      resizeMode="cover"
                    />
                    <View style={styles.expandedCaptionRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: textColor }}>
                          {expandedPhoto.authorName || 'Squad Member'}
                        </Text>
                        {expandedPhoto.note ? (
                          <Text style={{ fontSize: 12, color: mutedColor, marginTop: 2 }}>
                            {expandedPhoto.note}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity onPress={() => setExpandedPhoto(null)}>
                        <LucideIcon name="x" size={16} color={mutedColor} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Footer Done / Skip Button */}
              <TouchableOpacity
                testID="stop-memory-skip-btn"
                onPress={onClose}
                activeOpacity={0.82}
                style={[styles.doneFooterBtn, { backgroundColor: surfaceBg, borderColor }]}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: textColor }}>
                  {isFromCompletion ? 'Skip, mark done' : 'Done'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>

        {photoSourcePopupVisible ? (
          <View
            testID="stop-photo-source-popup"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: 'rgba(10, 18, 32, 0.58)',
                justifyContent: 'center',
                alignItems: 'center',
                padding: 24,
                zIndex: 40,
              },
            ]}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setPhotoSourcePopupVisible(false)}
            />
            <View
              style={{
                width: '100%',
                maxWidth: 320,
                backgroundColor: sheetBg,
                borderRadius: 22,
                padding: 18,
                borderWidth: 1,
                borderColor,
                gap: 10,
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: '800', color: textColor, textAlign: 'center' }}>
                Add Photo
              </Text>
              <Text style={{ fontSize: 12.5, color: mutedColor, textAlign: 'center', marginBottom: 4 }}>
                Choose how you want to attach a photo
              </Text>

              <TouchableOpacity
                testID="stop-memory-camera-btn"
                onPress={() => {
                  setPhotoSourcePopupVisible(false);
                  pickPhoto('camera');
                }}
                activeOpacity={0.82}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 13,
                  borderRadius: 14,
                  backgroundColor: primaryBg,
                }}
              >
                <LucideIcon name="camera" size={16} color={primaryText} />
                <Text style={{ fontSize: 14, fontWeight: '800', color: primaryText }}>
                  Take Photo (Camera)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="stop-memory-gallery-btn"
                onPress={() => {
                  setPhotoSourcePopupVisible(false);
                  pickPhoto('gallery');
                }}
                activeOpacity={0.82}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 13,
                  borderRadius: 14,
                  backgroundColor: surfaceBg,
                  borderWidth: 1,
                  borderColor,
                }}
              >
                <LucideIcon name="image" size={16} color={textColor} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: textColor }}>
                  Choose from Library
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="stop-photo-source-cancel-btn"
                onPress={() => setPhotoSourcePopupVisible(false)}
                activeOpacity={0.75}
                style={{ paddingVertical: 10, alignItems: 'center' }}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: mutedColor }}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 18, 32, 0.68)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  heroWrap: {
    height: 196,
    width: '100%',
    position: 'relative',
    justifyContent: 'space-between',
    padding: 16,
  },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10, 18, 32, 0.44)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(14, 27, 44, 0.72)',
  },
  dayPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  heroCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(14, 27, 44, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBottomMeta: {
    zIndex: 2,
  },
  heroCatPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(14, 27, 44, 0.68)',
  },
  heroRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(14, 27, 44, 0.68)',
  },
  heroCatText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  body: {
    padding: 16,
    gap: 12,
  },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  description: {
    fontSize: 13,
    lineHeight: 19,
  },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  composerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  previewWrap: {
    height: 170,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  removeImgBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(14,27,44,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  savePhotoBtn: {
    minHeight: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  compactSaveBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  emptyPhotosBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gridCell: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gridOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: 'rgba(14,27,44,0.65)',
  },
  gridAuthor: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  expandedBox: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 4,
  },
  expandedImg: {
    width: '100%',
    height: 220,
  },
  expandedCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  doneFooterBtn: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
