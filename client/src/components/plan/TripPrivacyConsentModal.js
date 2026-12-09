import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  StyleSheet,
  Switch,
} from 'react-native';
import LucideIcon from '../common/LucideIcon';
import { useThemeStore } from '../../stores/theme.store';

const PRIVACY_LEVELS = [
  {
    id: 'PRIVATE',
    testId: 'privacy-option-private',
    title: 'Private (Squad Only)',
    badge: 'Default',
    description: 'Visible only to your trip members.',
  },
  {
    id: 'PUBLIC_BLUEPRINT_NO_PHOTOS',
    testId: 'privacy-option-blueprint-no-photos',
    title: 'Public · Route Only',
    badge: 'No Photos',
    description: 'Share stops & schedule. All photos stay private.',
  },
  {
    id: 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS',
    testId: 'privacy-option-blueprint-selected-photos',
    title: 'Public · With Selected Photos',
    badge: 'Pick Photos',
    description: 'Share route plus only the photos you tick below.',
  },
];

export default function TripPrivacyConsentModal({
  visible = false,
  trip = null,
  memories = [],
  existingRecap = null,
  isTripCompletionPrompt = false,
  onSavePrivacy,
  onGenerateRecap,
  onRevokeRecap,
  onClose,
}) {
  const { mode } = useThemeStore();
  const [selectedLevel, setSelectedLevel] = useState(trip?.privacyLevel || 'PRIVATE');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState(trip?.publishedPhotoIds || []);
  const [includeAnonymizedExpenses, setIncludeAnonymizedExpenses] = useState(
    Boolean(trip?.includeAnonymizedExpenses)
  );
  const [allowAnonymousPoiGrounding, setAllowAnonymousPoiGrounding] = useState(
    Boolean(trip?.allowAnonymousPoiGrounding)
  );
  const [recapIncludePhotos, setRecapIncludePhotos] = useState(
    Boolean(existingRecap?.includePhotos)
  );
  const [recapIncludeBudget, setRecapIncludeBudget] = useState(
    Boolean(existingRecap?.includeBudget)
  );
  const [statusBanner, setStatusBanner] = useState('');
  const [warningBanner, setWarningBanner] = useState('');

  useEffect(() => {
    if (visible) {
      setSelectedLevel(trip?.privacyLevel || 'PRIVATE');
      setSelectedPhotoIds(Array.isArray(trip?.publishedPhotoIds) ? trip.publishedPhotoIds : []);
      setIncludeAnonymizedExpenses(Boolean(trip?.includeAnonymizedExpenses));
      setAllowAnonymousPoiGrounding(Boolean(trip?.allowAnonymousPoiGrounding));
      setRecapIncludePhotos(Boolean(existingRecap?.includePhotos));
      setRecapIncludeBudget(Boolean(existingRecap?.includeBudget));
      setStatusBanner('');
      setWarningBanner('');
    }
  }, [
    visible,
    trip?.id,
    trip?.privacyLevel,
    trip?.includeAnonymizedExpenses,
    trip?.allowAnonymousPoiGrounding,
  ]);

  if (!visible) return null;

  const isDark = mode === 'dark';
  const backdropBg = isDark ? 'rgba(11, 13, 18, 0.90)' : 'rgba(14, 27, 44, 0.55)';
  const sheetBg = isDark ? '#181A20' : '#FFFFFF';
  const surfaceBg = isDark ? '#22252D' : '#F8FAFC';
  const borderColor = isDark ? '#2E323D' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  const photoMemories = (memories || []).filter(
    (m) =>
      m &&
      m.photoUri &&
      !String(m.photoUri).includes('res.cloudinary.com/nomadix-demo') &&
      !String(m.photoUri).includes('res.cloudinary.com/nomadix/image/upload/v1/receipts/')
  );

  const togglePhotoSelection = (memId) => {
    setWarningBanner('');
    setSelectedPhotoIds((prev) =>
      prev.includes(memId) ? prev.filter((id) => id !== memId) : [...prev, memId]
    );
  };

  const handleSaveConsent = () => {
    const cleanPhotos =
      selectedLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' ? selectedPhotoIds : [];
    if (
      selectedLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' &&
      photoMemories.length > 0 &&
      cleanPhotos.length === 0
    ) {
      setStatusBanner('');
      setWarningBanner('Select at least 1 photo above (or tap Select All) to show photos on Explore.');
      return;
    }
    setWarningBanner('');
    const allowExpenses = selectedLevel !== 'PRIVATE' && Boolean(includeAnonymizedExpenses);
    const allowPoi = selectedLevel !== 'PRIVATE' && Boolean(allowAnonymousPoiGrounding);
    if (typeof onSavePrivacy === 'function') {
      onSavePrivacy({
        privacyLevel: selectedLevel,
        publishedPhotoIds: cleanPhotos,
        includeAnonymizedExpenses: allowExpenses,
        allowAnonymousPoiGrounding: allowPoi,
      });
    }
    setStatusBanner(
      selectedLevel === 'PRIVATE'
        ? 'Saved as Private.'
        : cleanPhotos.length > 0
        ? `Published with ${cleanPhotos.length} ${cleanPhotos.length === 1 ? 'photo' : 'photos'}.`
        : 'Saved to Explore.'
    );
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  const handleInstantRevoke = () => {
    setSelectedLevel('PRIVATE');
    setSelectedPhotoIds([]);
    setIncludeAnonymizedExpenses(false);
    setAllowAnonymousPoiGrounding(false);
    if (typeof onSavePrivacy === 'function') {
      onSavePrivacy({
        privacyLevel: 'PRIVATE',
        publishedPhotoIds: [],
        includeAnonymizedExpenses: false,
        allowAnonymousPoiGrounding: false,
      });
    }
    setStatusBanner('Revoked to Private.');
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  const handleCreateRecap = () => {
    if (typeof onGenerateRecap === 'function') {
      onGenerateRecap({
        includePhotos: recapIncludePhotos,
        selectedPhotoIds: recapIncludePhotos ? selectedPhotoIds : [],
        includeBudget: recapIncludeBudget,
      });
    }
    setStatusBanner('Interactive Web Recap link updated.');
  };

  return (
    <Modal
      visible={true}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View testID="trip-privacy-consent-modal" style={[styles.overlay, { backgroundColor: backdropBg }]}>
        <View style={[styles.sheet, { backgroundColor: sheetBg, borderColor }]}>
        <View style={[styles.header, { borderBottomColor: borderColor }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: textMuted }]}>TRIP PRIVACY</Text>
            <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
              {trip?.title || 'Trip Privacy & Recap'}
            </Text>
          </View>
          <TouchableOpacity
            testID="privacy-modal-close-btn"
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: surfaceBg, borderColor }]}
          >
            <Text style={{ color: textColor, fontWeight: '800', fontSize: 14 }}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {isTripCompletionPrompt ? (
            <View
              testID="trip-completion-consent-banner"
              style={[
                styles.completionBanner,
                {
                  backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5',
                  borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0',
                },
              ]}
            >
              <LucideIcon name="trophy" size={18} color="#10B981" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: isDark ? '#34D399' : '#065F46', fontSize: 13, fontWeight: '800' }}>
                  Journey Completed!
                </Text>
                <Text style={{ color: isDark ? '#A7F3D0' : '#047857', fontSize: 11.5, marginTop: 2, lineHeight: 16 }}>
                  Share this route on Explore (+150 XP) or keep it private.
                </Text>
              </View>
            </View>
          ) : null}

          {statusBanner ? (
            <View style={[styles.banner, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
              <Text style={{ color: '#065F46', fontSize: 12, fontWeight: '700' }}>
                {statusBanner}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.sectionTitle, { color: textColor }]}>
            Visibility
          </Text>

          {PRIVACY_LEVELS.map((opt) => {
            const active = selectedLevel === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                testID={opt.testId}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => {
                  setWarningBanner('');
                  setSelectedLevel(opt.id);
                }}
                activeOpacity={0.8}
                style={[
                  styles.optionCard,
                  {
                    backgroundColor: active ? (isDark ? '#262A34' : '#F1F5F9') : surfaceBg,
                    borderColor: active ? accentBg : borderColor,
                  },
                ]}
              >
                <View style={styles.optionRow}>
                  <View
                    style={[
                      styles.radioOuter,
                      { borderColor: active ? accentBg : textMuted },
                    ]}
                  >
                    {active ? <View style={[styles.radioInner, { backgroundColor: accentBg }]} /> : null}
                  </View>
                  <Text style={[styles.optionTitle, { color: textColor }]}>{opt.title}</Text>
                  <View style={[styles.badge, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}>
                    <Text style={[styles.badgeText, { color: textColor }]}>
                      {opt.id === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && photoMemories.length > 0
                        ? `${photoMemories.length} ${photoMemories.length === 1 ? 'Photo' : 'Photos'}`
                        : opt.badge}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.optionDesc, { color: textMuted }]}>{opt.description}</Text>
              </TouchableOpacity>
            );
          })}

          {/* Selective Photo Picker for Level 3 */}
          {selectedLevel === 'PUBLIC_BLUEPRINT_SELECTED_PHOTOS' && (
            <View style={[styles.photoPickerBox, { backgroundColor: surfaceBg, borderColor }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[styles.photoPickerTitle, { color: textColor, flex: 1 }]}>
                  Photos to share ({selectedPhotoIds.length}/{photoMemories.length})
                </Text>
                {photoMemories.length > 0 ? (
                  <TouchableOpacity
                    testID="privacy-photos-toggle-all-btn"
                    onPress={() => {
                      setWarningBanner('');
                      setSelectedPhotoIds(
                        selectedPhotoIds.length === photoMemories.length
                          ? []
                          : photoMemories.map((m) => m.id)
                      );
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#2563EB' }}>
                      {selectedPhotoIds.length === photoMemories.length ? 'Clear' : 'Select All'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={[styles.photoPickerSub, { color: textMuted }]}>
                Only checked photos will appear on Explore.
              </Text>
              {photoMemories.length === 0 ? (
                <Text style={[styles.emptyPhotoText, { color: textMuted }]}>
                  No check-in photos uploaded for this trip yet.
                </Text>
              ) : (
                photoMemories.map((mem) => {
                  const checked = selectedPhotoIds.includes(mem.id);
                  return (
                    <TouchableOpacity
                      key={mem.id}
                      testID={`privacy-photo-toggle-${mem.id}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      onPress={() => togglePhotoSelection(mem.id)}
                      style={[
                        styles.photoRow,
                        {
                          borderColor: checked ? accentBg : borderColor,
                          backgroundColor: sheetBg,
                        },
                      ]}
                    >
                      <Image source={{ uri: mem.photoUri }} style={styles.photoThumb} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.photoLoc, { color: textColor }]} numberOfLines={1}>
                          {mem.locationName || 'Trip Memory'}
                        </Text>
                        <Text style={[styles.photoNote, { color: textMuted }]} numberOfLines={1}>
                          {mem.note || 'Check-in photo'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.checkbox,
                          {
                            backgroundColor: checked ? accentBg : 'transparent',
                            borderColor: checked ? accentBg : textMuted,
                          },
                        ]}
                      >
                        {checked ? <Text style={{ color: accentText, fontSize: 11, fontWeight: '900' }}>✓</Text> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
          )}

          {/* Compact Optional Data Consents */}
          {selectedLevel !== 'PRIVATE' && (
            <View style={{ gap: 8 }}>
              <View style={[styles.expenseOptInBox, { backgroundColor: surfaceBg, borderColor }]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <LucideIcon name="wallet" size={14} color="#10B981" />
                    <Text style={[styles.photoPickerTitle, { color: textColor, flexShrink: 1 }]}>
                      Share expense summary
                    </Text>
                  </View>
                  <Text style={[styles.photoPickerSub, { color: textMuted, marginTop: 2 }]}>
                    Totals &amp; category % only. No names.
                  </Text>
                </View>
                <Switch
                  testID="privacy-toggle-anonymized-expenses"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: includeAnonymizedExpenses }}
                  value={includeAnonymizedExpenses}
                  onValueChange={setIncludeAnonymizedExpenses}
                  trackColor={{ false: isDark ? '#334155' : '#CBD5E1', true: '#10B981' }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.expenseOptInBox, { backgroundColor: surfaceBg, borderColor }]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <LucideIcon name="shield-check" size={14} color="#2563EB" />
                    <Text style={[styles.photoPickerTitle, { color: textColor, flexShrink: 1 }]}>
                      Verify places for Map &amp; AI
                    </Text>
                  </View>
                  <Text style={[styles.photoPickerSub, { color: textMuted, marginTop: 2 }]}>
                    Anonymous place photo check (1-time).
                  </Text>
                </View>
                <Switch
                  testID="privacy-toggle-poi-grounding"
                  accessibilityRole="switch"
                  accessibilityState={{ checked: allowAnonymousPoiGrounding }}
                  value={allowAnonymousPoiGrounding}
                  onValueChange={setAllowAnonymousPoiGrounding}
                  trackColor={{ false: isDark ? '#334155' : '#CBD5E1', true: '#2563EB' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          )}

          {warningBanner ? (
            <View
              testID="privacy-select-photo-warning"
              style={[
                styles.banner,
                {
                  backgroundColor: isDark ? 'rgba(245,158,11,0.18)' : '#FFFBEB',
                  borderColor: isDark ? 'rgba(245,158,11,0.45)' : '#FCD34D',
                },
              ]}
            >
              <Text style={{ color: isDark ? '#FDE68A' : '#92400E', fontSize: 12, fontWeight: '700' }}>
                {warningBanner}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <TouchableOpacity
              testID="privacy-save-btn"
              onPress={handleSaveConsent}
              style={[styles.primaryBtn, { backgroundColor: accentBg }]}
            >
              <Text style={[styles.primaryBtnText, { color: accentText }]}>Save</Text>
            </TouchableOpacity>
            {trip?.privacyLevel && trip.privacyLevel !== 'PRIVATE' ? (
              <TouchableOpacity
                testID="privacy-revoke-btn"
                onPress={handleInstantRevoke}
                style={[styles.revokeBtn, { borderColor: '#EF4444' }]}
              >
                <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12.5 }}>
                  Revoke to Private
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Compact Web Recap Link */}
          <View style={[styles.recapBox, { backgroundColor: surfaceBg, borderColor }]}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>
              Shareable Recap Link
            </Text>

            <TouchableOpacity
              testID="recap-toggle-photos"
              accessibilityRole="switch"
              accessibilityState={{ checked: recapIncludePhotos }}
              onPress={() => setRecapIncludePhotos((p) => !p)}
              style={[styles.toggleRow, { borderColor }]}
            >
              <Text style={[styles.toggleLabel, { color: textColor }]}>
                Include selected check-in photos
              </Text>
              <Text style={{ color: recapIncludePhotos ? '#10B981' : textMuted, fontWeight: '800', fontSize: 12 }}>
                {recapIncludePhotos ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="recap-toggle-budget"
              accessibilityRole="switch"
              accessibilityState={{ checked: recapIncludeBudget }}
              onPress={() => setRecapIncludeBudget((p) => !p)}
              style={[styles.toggleRow, { borderColor }]}
            >
              <Text style={[styles.toggleLabel, { color: textColor }]}>
                Include total trip budget
              </Text>
              <Text style={{ color: recapIncludeBudget ? '#10B981' : textMuted, fontWeight: '800', fontSize: 12 }}>
                {recapIncludeBudget ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>

            {existingRecap?.recapUrl ? (
              <View style={[styles.urlPill, { backgroundColor: sheetBg, borderColor }]}>
                <Text style={{ color: textColor, fontSize: 11.5 }} numberOfLines={1}>
                  {existingRecap.recapUrl}
                </Text>
              </View>
            ) : null}

            <View style={[styles.actionRow, { marginTop: 10 }]}>
              <TouchableOpacity
                testID="recap-generate-btn"
                onPress={handleCreateRecap}
                style={[styles.secondaryBtn, { borderColor: accentBg }]}
              >
                <Text style={{ color: textColor, fontWeight: '800', fontSize: 12.5 }}>
                  {existingRecap?.recapUrl ? 'Update Recap Link' : 'Create Recap Link'}
                </Text>
              </TouchableOpacity>
              {existingRecap?.recapUrl ? (
                <TouchableOpacity
                  testID="recap-revoke-btn"
                  onPress={() => onRevokeRecap && onRevokeRecap()}
                  style={[styles.revokeBtn, { borderColor: '#EF4444' }]}
                >
                  <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12 }}>Revoke Link</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '88%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flexGrow: 0 },
  scrollContent: { padding: 16, gap: 10 },
  banner: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  completionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  expenseOptInBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  optionCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  optionTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  optionDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 6,
    marginLeft: 26,
  },
  photoPickerBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  photoPickerTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  photoPickerSub: {
    fontSize: 11,
  },
  emptyPhotoText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
  },
  photoThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  photoLoc: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  photoNote: {
    fontSize: 11,
    marginTop: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.2,
    alignItems: 'center',
  },
  revokeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recapBox: {
    marginTop: 8,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  toggleLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  urlPill: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
});
