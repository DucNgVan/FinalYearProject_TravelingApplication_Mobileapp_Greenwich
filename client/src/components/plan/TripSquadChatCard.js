import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Image,
  Linking,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import LucideIcon from '../common/LucideIcon';
import TravelerProfileModal from '../common/TravelerProfileModal';
import apiClient from '../../api/client';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import {
  joinTripRoom,
  leaveTripRoom,
  subscribeSocketEvent,
  isSocketActive,
} from '../../realtime/chatSocket';

const isJestEnv = () => typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

const AVATAR_PALETTE = ['#0E1B2C', '#0284C7', '#059669', '#7C3AED', '#D97706', '#DC2626'];

function colorForUser(seed = '') {
  let hash = 0;
  const s = String(seed || 'u');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function getInitials(name = 'U') {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Private Trip-Scoped Squad Chat View.
 * Lives in its own dedicated "Chat" tab inside Plan -> Trip Details.
 * Supports Text, Photo (Cloudflare R2 CDN), GPS Location Cards, and Sender Avatars.
 */
export default function TripSquadChatCard({
  trip,
  squadMembers = [],
  fullScreen = true,
  initialMessages = [],
}) {
  const { mode } = useThemeStore();
  const isDark = mode === 'dark';
  const authUser = useAuthStore((s) => s.user);
  const scrollRef = useRef(null);

  const [draftText, setDraftText] = useState('');
  const [messages, setMessages] = useState(() =>
    Array.isArray(initialMessages) ? initialMessages : []
  );
  const [isSending, setIsSending] = useState(false);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [mediaBusy, setMediaBusy] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [selectedProfile, setSelectedProfile] = useState(null);

  const tripId = trip?.id || trip?._id || 'active-trip';
  const currentUserId = authUser?.id || 'u1';
  const currentUserName = authUser?.fullName || 'You';
  const currentUserAvatar = authUser?.avatarUrl || authUser?.avatar_url || null;

  // Instant WebSocket real-time chat subscription
  useEffect(() => {
    if (!tripId || tripId === 'active-trip') return undefined;
    const targetConvId = `trip-chat-${tripId}`;
    joinTripRoom(tripId);

    const unsubMsg = subscribeSocketEvent('chat:message', (payload) => {
      if (!payload || !payload.message) return;
      const matchesConv =
        payload.conversationId === targetConvId ||
        (payload.tripId && String(payload.tripId) === String(tripId));
      if (!matchesConv) return;

      const incoming = payload.message;
      setMessages((prev) => {
        if (incoming.id && prev.some((m) => m.id === incoming.id)) {
          return prev;
        }
        const optIdx = prev.findIndex(
          (m) =>
            m._optimistic &&
            String(m.senderId) === String(incoming.senderId) &&
            String(m.content) === String(incoming.content)
        );
        if (optIdx >= 0) {
          const next = [...prev];
          next[optIdx] = { ...incoming, _optimistic: false };
          return next;
        }
        return [...prev, { ...incoming, _optimistic: false }];
      });
      setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 40);
    });

    return () => {
      unsubMsg?.();
      leaveTripRoom(tripId);
    };
  }, [tripId]);

  // Fetch initial private trip chat history & resilient backup sync
  useEffect(() => {
    if (isJestEnv() || !tripId || tripId === 'active-trip') return undefined;

    let cancelled = false;
    const loadChat = async () => {
      try {
        const res = await apiClient.get(`/trips/${encodeURIComponent(tripId)}/chat`);
        const remoteMsgs = Array.isArray(res?.messages)
          ? res.messages
          : Array.isArray(res?.data?.messages)
          ? res.data.messages
          : null;
        if (!cancelled && Array.isArray(remoteMsgs)) {
          setMessages((prev) => {
            const remoteIds = new Set(remoteMsgs.map((m) => m.id));
            const pendingLocal = prev.filter((m) => m._optimistic && !remoteIds.has(m.id));
            return [...remoteMsgs, ...pendingLocal];
          });
        }
      } catch {
        // Offline / local trip fallback
      }
    };

    loadChat();
    const timer = setInterval(() => {
      if (!isSocketActive()) {
        loadChat();
      }
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tripId]);

  const membersDisplay = useMemo(() => {
    if (Array.isArray(squadMembers) && squadMembers.length > 0) return squadMembers;
    if (Array.isArray(trip?.collaborators) && trip.collaborators.length > 0) {
      return trip.collaborators.map((c, idx) => ({
        userId: c.userId || `m-${idx}`,
        name: c.fullName || c.name || `Member ${idx + 1}`,
        avatarUrl: c.avatarUrl || c.avatar_url || null,
      }));
    }
    return [{ userId: currentUserId, name: currentUserName, avatarUrl: currentUserAvatar }];
  }, [squadMembers, trip?.collaborators, currentUserId, currentUserName, currentUserAvatar]);

  const avatarByUserId = useMemo(() => {
    const map = {};
    if (currentUserId && currentUserAvatar) {
      map[String(currentUserId)] = currentUserAvatar;
    }
    for (const m of membersDisplay) {
      if (m?.userId && (m.avatarUrl || m.avatar_url)) {
        map[String(m.userId)] = m.avatarUrl || m.avatar_url;
      }
    }
    for (const c of trip?.collaborators || []) {
      if (c?.userId && (c.avatarUrl || c.avatar_url)) {
        map[String(c.userId)] = c.avatarUrl || c.avatar_url;
      }
    }
    return map;
  }, [membersDisplay, trip?.collaborators, currentUserId, currentUserAvatar]);

  const sendRichMessage = async ({ type = 'TEXT', content = '', attachment = null }) => {
    const optimisticId = `squad-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newMsg = {
      id: optimisticId,
      senderId: currentUserId,
      senderName: currentUserName,
      senderAvatarUrl: currentUserAvatar,
      type,
      content,
      attachment,
      createdAt: new Date().toISOString(),
      _optimistic: true,
    };

    setMessages((prev) => [...prev, newMsg]);
    setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 50);

    if (!tripId || tripId === 'active-trip') return;
    if (isJestEnv() && type === 'TEXT') return;

    setIsSending(true);
    try {
      const saved = await apiClient.post(`/trips/${encodeURIComponent(tripId)}/chat`, {
        type,
        content,
        attachment,
        senderName: currentUserName,
        senderAvatarUrl: currentUserAvatar,
      });
      const persisted = saved?.data || saved;
      if (persisted?.id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticId ? { ...persisted, _optimistic: false } : m))
        );
      }
    } catch {
      // Keep optimistic message visible locally
    } finally {
      setIsSending(false);
    }
  };

  const handleSend = async () => {
    const trimmed = draftText.trim();
    if (!trimmed || isSending) return;
    setDraftText('');
    await sendRichMessage({ type: 'TEXT', content: trimmed });
  };

  const handlePickChatPhoto = async (source = 'library') => {
    setPhotoPickerOpen(false);
    if (isSending || mediaBusy) return;
    setMediaBusy('Uploading photo...');
    try {
      const permRes =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync?.()
          : await ImagePicker.requestMediaLibraryPermissionsAsync?.();
      if (permRes && permRes.granted === false && permRes.status !== 'granted') {
        setMediaBusy('');
        return;
      }

      const pickerRes =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync?.({
              mediaTypes: ImagePicker.MediaTypeOptions?.Images || 'images',
              quality: 0.72,
              base64: true,
            })
          : await ImagePicker.launchImageLibraryAsync?.({
              mediaTypes: ImagePicker.MediaTypeOptions?.Images || 'images',
              quality: 0.72,
              base64: true,
            });

      if (!pickerRes || pickerRes.canceled || !pickerRes.assets?.[0]?.uri) {
        setMediaBusy('');
        return;
      }

      const asset = pickerRes.assets[0];
      let finalUrl = asset.uri;

      if (!isJestEnv() && asset.base64) {
        try {
          const uploadRes = await apiClient.post('/social/media/upload', {
            fileData: `data:image/jpeg;base64,${asset.base64}`,
            fileName: `chat_${tripId}_${Date.now()}.jpg`,
            mimeType: 'image/jpeg',
          });
          const uploadedUrl = uploadRes?.url || uploadRes?.data?.url;
          if (uploadedUrl) finalUrl = uploadedUrl;
        } catch {
          // Keep local URI fallback when offline
        }
      }

      await sendRichMessage({
        type: 'IMAGE',
        content: draftText.trim() || 'Shared a photo',
        attachment: { url: finalUrl },
      });
      if (draftText.trim()) setDraftText('');
    } finally {
      setMediaBusy('');
    }
  };

  const handleSendGpsLocation = async () => {
    if (isSending || mediaBusy) return;
    setPhotoPickerOpen(false);
    setGpsError('');
    setMediaBusy('Getting GPS location...');
    try {
      const permRes = await Location.requestForegroundPermissionsAsync?.();
      if (permRes && permRes.granted === false && permRes.status !== 'granted') {
        setGpsError('Location permission denied. Enable Location access to share GPS pins.');
        return;
      }

      let pos = null;
      try {
        pos = await Location.getCurrentPositionAsync?.({
          accuracy: Location.Accuracy?.Balanced || 3,
        });
      } catch {
        // Fallback cleanly to last known position (e.g. iOS Simulator kCLErrorDomain error 0)
        try {
          pos = await Location.getLastKnownPositionAsync?.();
        } catch {
          pos = null;
        }
      }

      const lat = Number(pos?.coords?.latitude);
      const lng = Number(pos?.coords?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setGpsError(
          'Unable to obtain GPS location. Enable Location Services (or Simulator → Features → Location) and try again.'
        );
        return;
      }

      let placeName = 'Current GPS Pin';
      let address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      try {
        const geo = await Location.reverseGeocodeAsync?.({ latitude: lat, longitude: lng });
        const top = Array.isArray(geo) ? geo[0] : null;
        if (top) {
          placeName = top.name || top.street || top.district || top.city || placeName;
          const parts = [top.street, top.district, top.city, top.country].filter(Boolean);
          if (parts.length > 0) address = parts.join(', ');
        }
      } catch {
        // Coordinates fallback already ready
      }

      await sendRichMessage({
        type: 'LOCATION',
        content: `Shared location: ${placeName}`,
        attachment: { lat, lng, placeName, address },
      });
    } catch {
      setGpsError('Unable to share GPS location right now. Please try again.');
    } finally {
      setMediaBusy('');
    }
  };

  const openGpsInMaps = (attachment) => {
    const lat = Number(attachment?.lat);
    const lng = Number(attachment?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const label = encodeURIComponent(attachment?.placeName || 'Shared Location');
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?ll=${lat},${lng}&q=${label}`
        : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    Linking.openURL(url).catch(() => {});
  };

  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const surfaceBg = isDark ? '#121316' : '#F8FAFC';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const mutedColor = isDark ? '#94A3B8' : '#64748B';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  return (
    <KeyboardAvoidingView
      style={fullScreen ? styles.fullScreenRoot : undefined}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
    >
      <View
        testID="trip-squad-chat-card"
        style={[
          styles.card,
          fullScreen && styles.cardFullScreen,
          { backgroundColor: cardBg, borderColor },
        ]}
      >
        {/* Top Squad Chat Header */}
        <View style={[styles.headerRow, { borderBottomColor: borderColor }]}>
          <View style={[styles.iconBadge, { backgroundColor: isDark ? '#24262C' : '#F1F5F9' }]}>
            <LucideIcon name="lock" size={16} color={textColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
              Private Squad Chat
            </Text>
            <Text style={[styles.subtitle, { color: mutedColor }]} numberOfLines={1}>
              {membersDisplay.length} {membersDisplay.length === 1 ? 'member' : 'members'} · Trip-only channel
            </Text>
          </View>
          <View
            style={[
              styles.privacyChip,
              { backgroundColor: isDark ? 'rgba(16,185,129,0.16)' : '#ECFDF5' },
            ]}
          >
            <LucideIcon name="shield-check" size={12} color="#10B981" />
            <Text style={styles.privacyChipText}>Private</Text>
          </View>
        </View>

        {/* Compact Squad Avatars Strip */}
        <View style={[styles.membersStrip, { borderBottomColor: borderColor, backgroundColor: surfaceBg }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {membersDisplay.map((m, idx) => {
              const memberAvatar = m.avatarUrl || m.avatar_url || avatarByUserId[String(m.userId)] || null;
              return (
                <TouchableOpacity
                  key={m.userId || idx}
                  testID={`chat-member-chip-${m.userId || idx}`}
                  activeOpacity={0.75}
                  onPress={() =>
                    setSelectedProfile({
                      id: m.userId || null,
                      displayName: m.name || 'Traveler',
                      avatarUrl: memberAvatar,
                      role: 'traveler',
                    })
                  }
                  style={[styles.memberChip, { backgroundColor: cardBg, borderColor }]}
                >
                  {memberAvatar ? (
                    <Image source={{ uri: memberAvatar }} style={styles.miniAvatarImg} />
                  ) : (
                    <View
                      style={[
                        styles.miniAvatar,
                        { backgroundColor: colorForUser(m.userId || m.name) },
                      ]}
                    >
                      <Text style={styles.miniAvatarText}>{getInitials(m.name)}</Text>
                    </View>
                  )}
                  <Text style={[styles.memberChipText, { color: textColor }]} numberOfLines={1}>
                    {m.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Full-Height Scrollable Message Stream */}
        <ScrollView
          ref={scrollRef}
          style={[styles.messagesScroll, { backgroundColor: surfaceBg }]}
          contentContainerStyle={[
            styles.messagesContent,
            messages.length === 0 && styles.messagesContentEmpty,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd?.({ animated: false })}
        >
          {messages.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={[styles.emptyIconWrap, { backgroundColor: cardBg, borderColor }]}>
                <LucideIcon name="message-circle" size={24} color={textColor} />
              </View>
              <Text style={[styles.emptyTitle, { color: textColor }]}>
                Start your trip squad chat
              </Text>
              <Text style={[styles.emptySubtitle, { color: mutedColor }]}>
                Share messages, real-time photos, and GPS pins privately with your invited companions.
              </Text>
            </View>
          ) : (
            messages.map((msg, idx) => {
              const isMe = String(msg.senderId) === String(currentUserId);
              const msgType = String(msg.type || 'TEXT').toUpperCase();
              const resolvedSenderAvatar =
                msg.senderAvatarUrl ||
                avatarByUserId[String(msg.senderId || '')] ||
                null;
              const timeLabel = msg.createdAt
                ? new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';

              const openSenderProfile = () =>
                setSelectedProfile({
                  id: msg.senderId || null,
                  displayName: msg.senderName || 'Squad Member',
                  avatarUrl: resolvedSenderAvatar,
                  role: 'traveler',
                });

              return (
                <View
                  key={msg.id || idx}
                  style={[
                    styles.messageRow,
                    isMe ? styles.messageRowRight : styles.messageRowLeft,
                  ]}
                >
                  {!isMe && (
                    <TouchableOpacity
                      testID={`chat-msg-avatar-${msg.id || idx}`}
                      activeOpacity={0.75}
                      onPress={openSenderProfile}
                      style={styles.msgAvatarWrap}
                    >
                      {resolvedSenderAvatar ? (
                        <Image
                          source={{ uri: resolvedSenderAvatar }}
                          style={styles.msgAvatarImg}
                        />
                      ) : (
                        <View
                          style={[
                            styles.msgAvatarFallback,
                            { backgroundColor: colorForUser(msg.senderId || msg.senderName) },
                          ]}
                        >
                          <Text style={styles.msgAvatarText}>
                            {getInitials(msg.senderName || 'S')}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  )}

                  <View
                    style={[
                      styles.bubbleWrap,
                      isMe ? styles.bubbleWrapRight : styles.bubbleWrapLeft,
                    ]}
                  >
                    {!isMe && (
                      <TouchableOpacity activeOpacity={0.75} onPress={openSenderProfile}>
                        <Text style={[styles.senderLabel, { color: mutedColor }]}>
                          {msg.senderName || 'Squad Member'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <View
                      style={[
                        styles.bubble,
                        isMe
                          ? { backgroundColor: accentBg, borderBottomRightRadius: 4 }
                          : {
                              backgroundColor: cardBg,
                              borderColor,
                              borderWidth: 1,
                              borderBottomLeftRadius: 4,
                            },
                      ]}
                    >
                      {msgType === 'IMAGE' && msg.attachment?.url ? (
                        <View testID={`chat-image-bubble-${idx}`}>
                          <Image
                            source={{ uri: msg.attachment.url }}
                            style={styles.chatImagePreview}
                            resizeMode="cover"
                          />
                          {msg.content && msg.content !== 'Shared a photo' ? (
                            <Text
                              style={[
                                styles.bubbleText,
                                { color: isMe ? accentText : textColor, marginTop: 6 },
                              ]}
                            >
                              {msg.content}
                            </Text>
                          ) : null}
                        </View>
                      ) : (msgType === 'LOCATION' || msgType === 'LOCATION_CARD') &&
                        msg.attachment ? (
                        <TouchableOpacity
                          testID={`chat-location-card-${idx}`}
                          activeOpacity={0.85}
                          onPress={() => openGpsInMaps(msg.attachment)}
                          style={[
                            styles.locationCard,
                            {
                              backgroundColor: isMe
                                ? isDark
                                  ? 'rgba(14,27,44,0.08)'
                                  : 'rgba(255,255,255,0.12)'
                                : isDark
                                ? '#121316'
                                : '#F1F5F9',
                            },
                          ]}
                        >
                          <View style={styles.locationHeader}>
                            <LucideIcon
                              name="map-pin"
                              size={15}
                              color={isMe ? (isDark ? '#0284C7' : '#38BDF8') : '#0284C7'}
                            />
                            <Text
                              style={[
                                styles.locationTitle,
                                { color: isMe ? accentText : textColor },
                              ]}
                              numberOfLines={1}
                            >
                              {msg.attachment.placeName || 'Shared GPS Pin'}
                            </Text>
                          </View>
                          {msg.attachment.address ? (
                            <Text
                              style={[
                                styles.locationAddr,
                                {
                                  color: isMe
                                    ? isDark
                                      ? '#334155'
                                      : '#CBD5E1'
                                    : mutedColor,
                                },
                              ]}
                              numberOfLines={2}
                            >
                              {msg.attachment.address}
                            </Text>
                          ) : null}
                          <Text
                            style={[
                              styles.locationCoords,
                              { color: isMe ? (isDark ? '#0284C7' : '#7DD3FC') : '#0284C7' },
                            ]}
                          >
                            Open in Maps · {Number(msg.attachment.lat).toFixed(4)},{' '}
                            {Number(msg.attachment.lng).toFixed(4)}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <Text style={[styles.bubbleText, { color: isMe ? accentText : textColor }]}>
                          {msg.content}
                        </Text>
                      )}

                      {timeLabel ? (
                        <Text
                          style={[
                            styles.timeText,
                            {
                              color: isMe
                                ? isDark
                                  ? 'rgba(14,27,44,0.62)'
                                  : 'rgba(255,255,255,0.68)'
                                : mutedColor,
                            },
                          ]}
                        >
                          {timeLabel}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Inline Photo Source Chooser Strip (No Nested Modal — iOS Fabric Safe) */}
        {photoPickerOpen ? (
          <View
            testID="trip-chat-photo-chooser"
            style={[styles.photoChooserBar, { backgroundColor: surfaceBg, borderTopColor: borderColor }]}
          >
            <TouchableOpacity
              testID="trip-chat-photo-camera-btn"
              onPress={() => handlePickChatPhoto('camera')}
              style={[styles.chooserBtn, { backgroundColor: cardBg, borderColor }]}
            >
              <LucideIcon name="camera" size={15} color={textColor} />
              <Text style={[styles.chooserBtnText, { color: textColor }]}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="trip-chat-photo-library-btn"
              onPress={() => handlePickChatPhoto('library')}
              style={[styles.chooserBtn, { backgroundColor: cardBg, borderColor }]}
            >
              <LucideIcon name="image" size={15} color={textColor} />
              <Text style={[styles.chooserBtnText, { color: textColor }]}>Photo Library</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPhotoPickerOpen(false)}
              style={[styles.chooserCancelBtn, { backgroundColor: cardBg, borderColor }]}
            >
              <LucideIcon name="x" size={14} color={mutedColor} />
            </TouchableOpacity>
          </View>
        ) : null}

        {mediaBusy ? (
          <View style={[styles.mediaBusyBar, { backgroundColor: surfaceBg, borderTopColor: borderColor }]}>
            <Text style={[styles.mediaBusyText, { color: mutedColor }]}>{mediaBusy}</Text>
          </View>
        ) : null}

        {gpsError ? (
          <View
            testID="chat-gps-error-banner"
            style={[
              styles.mediaBusyBar,
              {
                backgroundColor: isDark ? '#2A1618' : '#FEF2F2',
                borderTopColor: isDark ? '#7F1D1D' : '#FECACA',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              },
            ]}
          >
            <Text style={[styles.mediaBusyText, { color: isDark ? '#FCA5A5' : '#B91C1C', flex: 1 }]}>
              {gpsError}
            </Text>
            <TouchableOpacity onPress={() => setGpsError('')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <LucideIcon name="x" size={14} color={isDark ? '#FCA5A5' : '#B91C1C'} />
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Pinned Bottom Composer with Photo & GPS Buttons */}
        <View style={[styles.composerBar, { borderTopColor: borderColor, backgroundColor: cardBg }]}>
          <TouchableOpacity
            testID="trip-chat-photo-btn"
            accessibilityRole="button"
            accessibilityLabel="Send photo to squad chat"
            onPress={() => setPhotoPickerOpen((prev) => !prev)}
            disabled={isSending || Boolean(mediaBusy)}
            activeOpacity={0.8}
            style={[
              styles.mediaIconBtn,
              { backgroundColor: surfaceBg, borderColor },
            ]}
          >
            <LucideIcon name="image" size={17} color={textColor} />
          </TouchableOpacity>

          <TouchableOpacity
            testID="trip-chat-gps-btn"
            accessibilityRole="button"
            accessibilityLabel="Send GPS location to squad chat"
            onPress={handleSendGpsLocation}
            disabled={isSending || Boolean(mediaBusy)}
            activeOpacity={0.8}
            style={[
              styles.mediaIconBtn,
              { backgroundColor: surfaceBg, borderColor },
            ]}
          >
            <LucideIcon name="map-pin" size={17} color="#0284C7" />
          </TouchableOpacity>

          <TextInput
            testID="trip-squad-chat-input"
            value={draftText}
            onChangeText={setDraftText}
            placeholder="Message your trip squad..."
            placeholderTextColor={mutedColor}
            onSubmitEditing={handleSend}
            returnKeyType="send"
            style={[
              styles.input,
              {
                backgroundColor: surfaceBg,
                borderColor,
                color: textColor,
              },
            ]}
          />
          <TouchableOpacity
            testID="trip-squad-chat-send-btn"
            accessibilityRole="button"
            accessibilityLabel="Send squad message"
            onPress={handleSend}
            disabled={!draftText.trim() || isSending}
            activeOpacity={0.85}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={[
              styles.sendBtn,
              {
                backgroundColor: draftText.trim() ? accentBg : isDark ? '#2A2D35' : '#CBD5E1',
              },
            ]}
          >
            <LucideIcon
              name="send"
              size={16}
              color={draftText.trim() ? accentText : isDark ? '#64748B' : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>
      </View>

      <TravelerProfileModal
        visible={Boolean(selectedProfile)}
        userId={selectedProfile?.id || null}
        initialProfile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fullScreenRoot: {
    flex: 1,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardFullScreen: {
    flex: 1,
    minHeight: 430,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  privacyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  privacyChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#10B981',
  },
  membersStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    maxWidth: 160,
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarImg: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
  },
  miniAvatarText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  memberChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    padding: 14,
    gap: 10,
    flexGrow: 1,
  },
  messagesContentEmpty: {
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowLeft: {
    justifyContent: 'flex-start',
  },
  messageRowRight: {
    justifyContent: 'flex-end',
  },
  msgAvatarWrap: {
    marginBottom: 2,
  },
  msgAvatarImg: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#E2E8F0',
  },
  msgAvatarFallback: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  bubbleWrap: {
    maxWidth: '78%',
  },
  bubbleWrapLeft: {
    alignItems: 'flex-start',
  },
  bubbleWrapRight: {
    alignItems: 'flex-end',
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
    marginLeft: 4,
  },
  bubble: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  chatImagePreview: {
    width: 205,
    height: 154,
    borderRadius: 12,
    backgroundColor: '#1E293B',
  },
  locationCard: {
    borderRadius: 12,
    padding: 10,
    minWidth: 196,
    gap: 4,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationTitle: {
    fontSize: 13,
    fontWeight: '800',
    flex: 1,
  },
  locationAddr: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  locationCoords: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  timeText: {
    fontSize: 10,
    marginTop: 4,
    textAlign: 'right',
  },
  photoChooserBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  chooserBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  chooserBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  chooserCancelBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaBusyBar: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderTopWidth: 1,
  },
  mediaBusyText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  mediaIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 90,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
