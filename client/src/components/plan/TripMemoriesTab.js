import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useMemoryStore } from '../../stores/memory.store';
import { usePlacesStore } from '../../stores/places.store';
import { useAuthStore } from '../../stores/auth.store';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from '../common/LucideIcon';

const MEMORY_CATEGORIES = ['Sights', 'Drinks', 'Restaurant'];

export default function TripMemoriesTab({ trip, onOpenPrivacyModal }) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const authUser = useAuthStore((s) => s.user);
  const tripId = trip?.id || trip?._id || 'default-trip';
  const memories = useMemoryStore((s) => s.memoriesByTrip[String(tripId)]) || [];
  const fetchMemories = useMemoryStore((s) => s.fetchMemories);
  const addMemory = useMemoryStore((s) => s.addMemory);
  const updateMemoryPrivacy = useMemoryStore((s) => s.updateMemoryPrivacy);
  const deleteMemory = useMemoryStore((s) => s.deleteMemory);
  const createUgcPlace = usePlacesStore((s) => s.createUgcPlace);

  const [photoUri, setPhotoUri] = useState(null);
  const [photoTitle, setPhotoTitle] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState('Sights');
  const [gpsLocation, setGpsLocation] = useState(null);
  const [isFetchingGps, setIsFetchingGps] = useState(false);
  // STRICTLY Private by Default (Opt-In = false)
  const [allowAnonymousPoiPhoto, setAllowAnonymousPoiPhoto] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    if (tripId) fetchMemories(tripId);
  }, [tripId]);

  const handleFetchRealGps = async () => {
    setIsFetchingGps(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm && perm.status !== 'granted' && !perm.granted) {
        Alert.alert('Location Permission', 'Please enable GPS permission to tag real locations.');
        setIsFetchingGps(false);
        return null;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy?.Balanced || 3,
      });
      const lat = Number(pos?.coords?.latitude?.toFixed(4));
      const lng = Number(pos?.coords?.longitude?.toFixed(4));

      let locationName = trip?.destinationCity || 'Current GPS Location';
      let address = `${lat}, ${lng}`;
      try {
        const geos = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (Array.isArray(geos) && geos.length > 0) {
          const g = geos[0];
          locationName = g.name || g.street || g.district || g.city || locationName;
          const parts = [g.street, g.district, g.city, g.country].filter(Boolean);
          if (parts.length > 0) address = parts.join(', ');
        }
      } catch (_) {}

      const locObj = { lat, lng, locationName, address };
      setGpsLocation(locObj);
      setIsFetchingGps(false);
      return locObj;
    } catch (_) {
      setIsFetchingGps(false);
      return null;
    }
  };

  const handleCaptureCamera = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm && perm.status !== 'granted' && !perm.granted) {
        Alert.alert('Camera Permission', 'Please allow camera access to capture travel memories.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions?.Images || 'Images',
        allowsEditing: true,
        quality: 0.85,
      });
      if (!res?.canceled && res?.assets?.[0]?.uri) {
        setPhotoUri(res.assets[0].uri);
        if (!gpsLocation) handleFetchRealGps();
      }
    } catch (_) {}
  };

  const handlePickGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm && perm.status !== 'granted' && !perm.granted) {
        Alert.alert('Photos Permission', 'Please allow photo library access to pick images.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions?.Images || 'Images',
        allowsEditing: true,
        quality: 0.85,
      });
      if (!res?.canceled && res?.assets?.[0]?.uri) {
        setPhotoUri(res.assets[0].uri);
        if (!gpsLocation) handleFetchRealGps();
      }
    } catch (_) {}
  };

  const handleSaveMemory = async () => {
    if (!photoUri && !note.trim() && !photoTitle.trim()) return;
    const loc = gpsLocation || {
      locationName: trip?.destinationCity || 'Vietnam',
      address: trip?.destinationCity || '',
      lat: null,
      lng: null,
    };

    const authorName = authUser?.fullName || authUser?.email || 'You';

    await addMemory(tripId, {
      authorId: authUser?.id || 'u-me',
      authorName,
      title: photoTitle.trim() || loc.locationName,
      category,
      city: trip?.destinationCity || 'Da Nang',
      photoUri,
      note: note.trim(),
      locationName: loc.locationName,
      address: loc.address,
      lat: loc.lat,
      lng: loc.lng,
      visibility: 'PRIVATE',
      allowAnonymousPoiPhoto,
    });

    // Pillar 4: Opt-In Anonymous POI Grounding (ONLY when user explicitly opts in)
    if (allowAnonymousPoiPhoto && loc.lat && loc.lng && typeof createUgcPlace === 'function') {
      createUgcPlace({
        name: photoTitle.trim() || loc.locationName,
        city: trip?.destinationCity || 'Da Nang',
        category,
        address: loc.address,
        lat: loc.lat,
        lng: loc.lng,
        authorName: 'Anonymous Verified Traveler',
      });
    }

    setPhotoUri(null);
    setPhotoTitle('');
    setNote('');
    setGpsLocation(null);
    setAllowAnonymousPoiPhoto(false);
    setSaveMessage(
      allowAnonymousPoiPhoto
        ? 'Private memory saved + anonymous POI photo verified for map & AI.'
        : 'Private memory saved (Squad Only).'
    );
    setTimeout(() => setSaveMessage(''), 2500);
  };

  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';
  const canSave = Boolean(photoUri || note.trim() || photoTitle.trim());

  return (
    <ScrollView
      testID="trip-memories-tab"
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 148 }}
      showsVerticalScrollIndicator={false}
    >
      {/* IMG_8622-Inspired Midnight Navy Hero Capture Card */}
      <View testID="memory-hero-capture-card" style={styles.heroCaptureCard}>
        {/* Ambient subtle glow blobs */}
        <View style={styles.heroCloudTop} />
        <View style={styles.heroCloudBottom} />

        {/* Dual Circular Capture Cluster: Left Gallery Circle + Center Dashed-Ring Camera */}
        <View style={styles.heroButtonCluster}>
          <TouchableOpacity
            testID="memory-pick-gallery-btn"
            style={styles.heroGalleryCircleBtn}
            onPress={handlePickGallery}
            activeOpacity={0.82}
          >
            <LucideIcon name="image" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <View testID="memory-camera-dashed-ring" style={styles.heroCameraDashedRing}>
            <TouchableOpacity
              testID="memory-capture-camera-btn"
              style={styles.heroCameraSolidBtn}
              onPress={handleCaptureCamera}
              activeOpacity={0.85}
            >
              <LucideIcon name="camera" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.heroCaptureTitle}>Add photos for this memory</Text>
        <Text style={styles.heroCaptureSubtitle}>
          Capture now or pick from library. Each photo has its own title, description, and real GPS spot.
        </Text>

        <TouchableOpacity
          testID="memory-fetch-gps-btn"
          style={styles.heroGpsPillBtn}
          onPress={handleFetchRealGps}
          activeOpacity={0.82}
        >
          {isFetchingGps ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <LucideIcon name="map-pin" size={13} color="#34D399" />
          )}
          <Text style={styles.heroGpsPillText}>
            {gpsLocation ? 'Refresh GPS Location' : 'Tag Real GPS Location'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Per-Photo Title, Description, Category & Tier-3 UGC Check-in Form */}
      <View style={[styles.composerCard, { backgroundColor: cardBg, borderColor }]}>
        {/* Selected Photo Preview */}
        {photoUri ? (
          <View style={styles.previewWrap}>
            <Image
              testID="memory-photo-preview"
              source={{ uri: photoUri }}
              style={styles.previewImg}
              resizeMode="cover"
            />
            <TouchableOpacity
              style={styles.removePhotoBtn}
              onPress={() => setPhotoUri(null)}
            >
              <Text style={styles.removePhotoBtnText}>✕</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Real GPS Location Badge */}
        {gpsLocation ? (
          <View
            testID="memory-gps-badge"
            style={[
              styles.gpsResultBox,
              {
                backgroundColor: isDark ? '#121316' : '#F8FAFC',
                borderColor,
              },
            ]}
          >
            <LucideIcon name="map-pin" size={14} color="#0B7A75" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.gpsPlaceName, { color: textColor }]} numberOfLines={1}>
                {gpsLocation.locationName}
              </Text>
              <Text style={[styles.gpsCoordsText, { color: mutedColor }]} numberOfLines={1}>
                {gpsLocation.address} · GPS {gpsLocation.lat}, {gpsLocation.lng}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Per-photo Title Input */}
        <TextInput
          testID="memory-title-input"
          style={[
            styles.titleInput,
            {
              backgroundColor: isDark ? '#121316' : '#F8FAFC',
              borderColor,
              color: textColor,
            },
          ]}
          placeholder="Title for this photo (e.g. Sunset at Sơn Trà Marina)..."
          placeholderTextColor={mutedColor}
          value={photoTitle}
          onChangeText={setPhotoTitle}
        />

        {/* Per-photo Description / Note Input */}
        <TextInput
          testID="memory-note-input"
          style={[
            styles.noteInput,
            {
              backgroundColor: isDark ? '#121316' : '#F8FAFC',
              borderColor,
              color: textColor,
            },
          ]}
          placeholder="Write a description or note about this moment, food, or view..."
          placeholderTextColor={mutedColor}
          value={note}
          onChangeText={setNote}
          multiline
        />

        {/* Category Pills: Sights | Drinks | Restaurant (OnDetour Tier 3 taxonomy) */}
        <View style={styles.categoryRow}>
          {MEMORY_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <TouchableOpacity
                key={cat}
                testID={`memory-category-${cat}`}
                style={[
                  styles.categoryPill,
                  {
                    backgroundColor: active ? accentBg : (isDark ? '#121316' : '#F1F5F9'),
                    borderColor: active ? accentBg : borderColor,
                  },
                ]}
                onPress={() => setCategory(cat)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    { color: active ? accentText : textColor },
                  ]}
                >
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Pillar 4: Explicit Opt-In Anonymous POI Toggle (OFF by default — Private by Default) */}
        <View style={styles.composerFooter}>
          <View testID="memory-ugc-toggle" style={{ flex: 1 }}>
            <TouchableOpacity
              testID="memory-optin-poi-toggle"
              accessibilityRole="switch"
              accessibilityState={{ checked: allowAnonymousPoiPhoto }}
              style={styles.ugcToggleRow}
              onPress={() => setAllowAnonymousPoiPhoto((prev) => !prev)}
              activeOpacity={0.75}
            >
              <View
                style={[
                  styles.ugcCheckbox,
                  { borderColor: allowAnonymousPoiPhoto ? '#0B7A75' : mutedColor },
                  allowAnonymousPoiPhoto && { backgroundColor: '#0B7A75' },
                ]}
              >
                {allowAnonymousPoiPhoto && <Text style={styles.ugcCheckmark}>✓</Text>}
              </View>
              <Text style={[styles.ugcToggleLabel, { color: mutedColor }]}>
                Allow anonymous place photo (GPS + timestamp) for live map &amp; AI
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            testID="memory-save-btn"
            style={[
              styles.saveBtn,
              {
                backgroundColor: canSave ? accentBg : (isDark ? '#2A2D35' : '#CBD5E1'),
              },
            ]}
            onPress={handleSaveMemory}
            disabled={!canSave}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.saveBtnText,
                { color: canSave ? accentText : mutedColor },
              ]}
            >
              Save Memory
            </Text>
          </TouchableOpacity>
        </View>

        {saveMessage ? (
          <Text style={styles.saveSuccessBanner}>{saveMessage}</Text>
        ) : null}
      </View>

      {/* Saved Trip Memories Journal + Privacy & Web Recap Link CTA */}
      <View style={[styles.listHeader, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={[styles.listTitle, { color: textColor }]}>
          Private Group Memories ({memories.length})
        </Text>
        {typeof onOpenPrivacyModal === 'function' ? (
          <TouchableOpacity
            testID="memory-open-recap-btn"
            onPress={onOpenPrivacyModal}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 10,
              borderWidth: 1,
              borderColor,
              backgroundColor: cardBg,
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: textColor }}>
              Privacy &amp; Web Recap
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {memories.length > 0 &&
        memories.map((mem, idx) => (
          <View
            key={mem.id || idx}
            testID={`memory-card-${idx}`}
            style={[styles.memoryCard, { backgroundColor: cardBg, borderColor }]}
          >
            <View style={styles.memoryCardHeader}>
              <View style={[styles.memAvatar, { backgroundColor: isDark ? '#334155' : '#0E1B2C' }]}>
                <Text style={styles.memAvatarText}>
                  {(mem.authorName || 'Y').charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.memAuthor, { color: textColor }]}>{mem.authorName}</Text>
                <Text style={[styles.memDate, { color: mutedColor }]}>
                  {new Date(mem.createdAt || Date.now()).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
              </View>
              {mem.category ? (
                <View style={[styles.memCategoryBadge, { borderColor }]}>
                  <Text style={[styles.memCategoryText, { color: textColor }]}>{mem.category}</Text>
                </View>
              ) : null}
              <TouchableOpacity
                testID={`memory-privacy-chip-${idx}`}
                onPress={() => {
                  const isShared = mem.visibility === 'PUBLIC_BLUEPRINT' || mem.allowAnonymousPoiPhoto;
                  if (typeof updateMemoryPrivacy === 'function') {
                    updateMemoryPrivacy(tripId, mem.id, {
                      visibility: 'PRIVATE',
                      allowAnonymousPoiPhoto: isShared ? false : true,
                    });
                  }
                }}
                style={[
                  styles.memCategoryBadge,
                  {
                    marginLeft: 4,
                    borderColor: mem.allowAnonymousPoiPhoto || mem.visibility === 'PUBLIC_BLUEPRINT' ? '#10B981' : borderColor,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.memCategoryText,
                    {
                      color:
                        mem.allowAnonymousPoiPhoto || mem.visibility === 'PUBLIC_BLUEPRINT'
                          ? '#10B981'
                          : mutedColor,
                    },
                  ]}
                >
                  {mem.allowAnonymousPoiPhoto
                    ? 'POI Verified • Revoke'
                    : mem.visibility === 'PUBLIC_BLUEPRINT'
                    ? 'Blueprint • Revoke'
                    : 'Private'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => deleteMemory(tripId, mem.id)}
                style={{ paddingLeft: 8 }}
              >
                <Text style={{ color: mutedColor, fontSize: 13, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {mem.title ? (
              <Text style={[styles.memTitleText, { color: textColor }]}>{mem.title}</Text>
            ) : null}

            {/* GPS Location Row */}
            <View style={styles.memLocationRow}>
              <LucideIcon name="map-pin" size={12} color="#F43F5E" />
              <Text style={[styles.memLocationTitle, { color: textColor }]} numberOfLines={1}>
                {mem.locationName}
              </Text>
            </View>
            {(mem.address || (mem.lat && mem.lng)) ? (
              <Text style={[styles.memGpsSub, { color: mutedColor }]} numberOfLines={1}>
                {mem.address ? `${mem.address} ` : ''}
                {mem.lat && mem.lng ? `(${mem.lat}, ${mem.lng})` : ''}
              </Text>
            ) : null}

            {mem.note ? (
              <Text style={[styles.memNoteText, { color: textColor }]}>{mem.note}</Text>
            ) : null}

            {mem.photoUri ? (
              <Image
                source={{ uri: mem.photoUri }}
                style={styles.memPhoto}
                resizeMode="cover"
              />
            ) : null}
          </View>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroCaptureCard: {
    backgroundColor: '#121E2D',
    borderRadius: 24,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  heroCloudTop: {
    position: 'absolute',
    top: -30,
    left: 20,
    width: 170,
    height: 70,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  heroCloudBottom: {
    position: 'absolute',
    bottom: -24,
    right: 10,
    width: 190,
    height: 64,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  heroButtonCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 18,
  },
  heroGalleryCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCameraDashedRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCameraSolidBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#F43F5E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  heroCaptureTitle: {
    color: '#FFFFFF',
    fontSize: 17.5,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  heroCaptureSubtitle: {
    color: '#94A3B8',
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 290,
    marginBottom: 14,
  },
  heroGpsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
  },
  heroGpsPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  composerCard: {
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    marginBottom: 16,
  },
  previewWrap: {
    position: 'relative',
    marginBottom: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  previewImg: {
    width: '100%',
    height: 190,
    borderRadius: 14,
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(14, 27, 44, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhotoBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  gpsResultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  gpsPlaceName: {
    fontSize: 13,
    fontWeight: '800',
  },
  gpsCoordsText: {
    fontSize: 11,
    marginTop: 1,
  },
  titleInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 64,
    textAlignVertical: 'top',
    fontSize: 13.5,
    marginBottom: 10,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  ugcToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  ugcCheckbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ugcCheckmark: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  ugcToggleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  saveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  saveBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  saveSuccessBanner: {
    marginTop: 10,
    color: '#0B7A75',
    fontSize: 12,
    fontWeight: '700',
  },
  listHeader: {
    marginBottom: 10,
  },
  listTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  memoryCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  memoryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  memAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  memAvatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  memAuthor: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  memDate: {
    fontSize: 11,
  },
  memCategoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  memCategoryText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  memTitleText: {
    fontSize: 15.5,
    fontWeight: '800',
    marginBottom: 4,
  },
  memLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  memLocationTitle: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  memGpsSub: {
    fontSize: 11,
    marginBottom: 8,
  },
  memNoteText: {
    fontSize: 13.5,
    lineHeight: 19,
    marginBottom: 10,
  },
  memPhoto: {
    width: '100%',
    height: 220,
    borderRadius: 14,
  },
});
