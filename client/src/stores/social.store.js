import { create } from 'zustand';
import apiClient from '../api/client';
import { useItineraryStore } from './itinerary.store';
import {
  connectSocket,
  disconnectSocket,
  joinConversationRoom,
  leaveConversationRoom,
  emitTyping,
} from '../realtime/chatSocket';

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeTrendingScore(post) {
  const createdMs = new Date(post.createdAt || Date.now()).getTime();
  const ageHours = Math.max(0, (Date.now() - createdMs) / 3600000);
  const engagement =
    1.0 * (post.likeCount || 0) +
    2.5 * ((post.comments || []).length) +
    3.0 * (post.bookmarkCount || 0) +
    1.0;
  return Number((engagement / Math.pow(ageHours + 2.0, 1.5)).toFixed(2));
}

function computeHotPlannerScore(post) {
  const clones = Number(post.cloneCount || 0);
  const likes = Number(post.likeCount ?? post.likesCount ?? 0);
  const comments = Array.isArray(post.comments) ? post.comments.length : 0;
  const bookmarks = Number(post.bookmarkCount || 0);
  return Number((clones * 5 + likes * 2 + comments * 3 + bookmarks * 2 + 1).toFixed(2));
}

function buildSharedPlanSnapshot(trip) {
  if (!trip || typeof trip !== 'object') return null;
  const rawDays = Array.isArray(trip.days) ? trip.days : [];
  const days = rawDays.map((d, idx) => ({
    dayIndex: d.dayIndex || d.dayNumber || idx + 1,
    dayNumber: d.dayNumber || d.dayIndex || idx + 1,
    title: d.title || `Day ${d.dayIndex || d.dayNumber || idx + 1}`,
    items: (d.items || []).map((item, sIdx) => ({
      id: item.id || `stop-${idx + 1}-${sIdx + 1}`,
      title: item.title || item.name || 'Travel Stop',
      category: item.category || 'Sights',
      duration: item.duration || '1.5h',
      lat: typeof item.lat === 'number' ? item.lat : undefined,
      lng: typeof item.lng === 'number' ? item.lng : undefined,
      address: item.address || '',
      notes: item.notes || '',
    })),
  }));
  const stopsCount = days.reduce((sum, d) => sum + d.items.length, 0);
  const durationDays = Number(trip.daysCount || trip.totalDays || days.length || 1);
  const estimatedBudget = Number(
    typeof trip.budget === 'number' ? trip.budget : trip.budget?.total || 0
  );
  const currency = typeof trip.budget === 'object' ? (trip.budget?.currency || 'USD') : 'USD';

  return {
    sourceTripId: trip.id || trip._id || null,
    title: trip.title || 'Shared Travel Plan',
    destinationCity: trip.destinationCity || trip.destination || 'Da Nang',
    durationDays: Math.max(1, durationDays),
    estimatedBudget,
    currency,
    coverImage: trip.coverImage || null,
    stopsCount,
    days,
  };
}

function syncSocialXpReward(payload) {
  if (!payload || typeof payload !== 'object') return;
  const totalXp = payload.newXpTotal;
  const levelObj = payload.currentLevel;
  if (typeof totalXp !== 'number' || Number.isNaN(totalXp)) return;
  try {
    const { useGamificationStore } = require('./gamification.store');
    useGamificationStore.getState().syncXp({
      xp: totalXp,
      level: levelObj?.level,
      title: levelObj?.title,
      nextLevelXp: levelObj?.nextLevelXp,
    });
  } catch {
    // Safe fallback
  }
}

async function uploadComposerPhotosToCloud(photos = []) {
  const normalized = (photos || []).filter(Boolean);
  const uploaded = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i];
    const localUri = typeof item === 'string' ? item : item?.uri || '';
    const dataUri =
      typeof item === 'string'
        ? item.startsWith('data:')
          ? item
          : null
        : item?.dataUri || (item?.base64 ? `data:${item.mimeType || 'image/jpeg'};base64,${item.base64}` : null);
    const fileName =
      (typeof item === 'object' && item?.fileName) || `post_${Date.now()}_${i}.jpg`;

    if (dataUri) {
      try {
        const res = await apiClient.post(
          '/social/media/upload',
          { fileData: dataUri, fileName },
          { timeout: 30000 }
        );
        const cloudUrl = res?.url || res?.data?.data?.url || res?.data?.url;
        if (cloudUrl) {
          uploaded.push({ url: cloudUrl, exifStripped: true });
          continue;
        }
      } catch {
        // Fall back to local URI if upload fails
      }
    }

    if (localUri) {
      uploaded.push({ url: localUri, exifStripped: true });
    }
  }

  return uploaded;
}

const pendingConversationPromises = new Map();
const resolvedTempIdMap = new Map();

function mergeConversationMessages(remoteMsgs = [], localMsgs = []) {
  const result = Array.isArray(remoteMsgs) ? [...remoteMsgs] : [];
  const existingIds = new Set(result.map((m) => m.id));
  for (const lm of localMsgs || []) {
    if (!lm || existingIds.has(lm.id)) continue;
    // Keep pending/failed optimistic messages or intro cards not yet echoed from server
    if (
      lm.deliveryStatus === 'SENDING' ||
      lm.deliveryStatus === 'FAILED' ||
      String(lm.id || '').startsWith('msg-intro-')
    ) {
      result.push(lm);
    }
  }
  result.sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );
  return result;
}

export const useSocialStore = create((set, get) => ({
  // Strictly ZERO hardcoded sample posts or conversations — 100% Real DB Data
  posts: [],
  conversations: [],
  directoryUsers: [],
  incomingRequests: [],
  outgoingRequests: [],
  blockedUserIds: [],
  friendUserIds: [],
  reportedPostIds: [],
  submittedReports: [],
  activeConversationId: null,
  userLocation: { lat: 16.0678, lng: 108.2208 },
  isLoadingFeed: false,
  isLoadingChat: false,
  xpEarnedBanner: null,
  chatError: null,
  onlineUserIds: [],
  typingByConversation: {},
  isSocketConnected: false,

  clearChatError: () => set({ chatError: null }),
  setOnlineUserIds: (ids = []) => set({ onlineUserIds: Array.isArray(ids) ? ids : [] }),

  connectChatSocket: () => {
    const store = get();
    connectSocket({
      onConnect: () => {
        set({ isSocketConnected: true });
        const activeId = get().activeConversationId;
        if (activeId) joinConversationRoom(activeId);
      },
      onDisconnect: () => set({ isSocketConnected: false }),
      onPresence: (ids) => get().setOnlineUserIds(ids),
      onMessage: (payload) => get().handleIncomingSocketMessage(payload),
      onRead: (payload) => get().handleSocketReadReceipt(payload),
      onTyping: (payload) => get().handleSocketTyping(payload),
    });
    return store;
  },

  disconnectChatSocket: () => {
    disconnectSocket();
    set({ isSocketConnected: false, onlineUserIds: [], typingByConversation: {} });
  },

  joinChatRoom: (conversationId) => {
    if (conversationId) joinConversationRoom(conversationId);
  },

  leaveChatRoom: (conversationId) => {
    if (conversationId) leaveConversationRoom(conversationId);
  },

  emitTypingStatus: ({ conversationId, isTyping = false, userName = '' }) => {
    emitTyping({ conversationId, isTyping, userName });
  },

  handleIncomingSocketMessage: (payload) => {
    if (!payload || !payload.conversationId || !payload.message) return;
    const { conversationId, message } = payload;
    const exists = (get().conversations || []).some((c) => c.id === conversationId);
    if (!exists) {
      get().fetchConversations({ silent: true });
      return;
    }

    set((state) => {
      const updated = (state.conversations || []).map((c) => {
        if (c.id !== conversationId) return c;
        const msgs = c.messages || [];
        if (msgs.some((m) => m.id === message.id)) {
          return c;
        }
        const optimisticIdx = msgs.findIndex(
          (m) =>
            m.deliveryStatus === 'SENDING' &&
            m.senderId === message.senderId &&
            m.content === message.content
        );
        const nextMsgs =
          optimisticIdx !== -1
            ? msgs.map((m, idx) =>
                idx === optimisticIdx ? { ...message, deliveryStatus: 'SENT' } : m
              )
            : [...msgs, { ...message, deliveryStatus: 'SENT' }];

        return {
          ...c,
          messages: nextMsgs,
          readBy: message.senderId ? [message.senderId] : c.readBy,
          lastMessageAt: message.createdAt || new Date().toISOString(),
        };
      });

      updated.sort(
        (a, b) =>
          new Date(b.lastMessageAt || b.createdAt || 0).getTime() -
          new Date(a.lastMessageAt || a.createdAt || 0).getTime()
      );
      return { conversations: updated };
    });
  },

  handleSocketReadReceipt: ({ conversationId, userId, readBy } = {}) => {
    if (!conversationId || !userId) return;
    set((state) => ({
      conversations: (state.conversations || []).map((c) => {
        if (c.id !== conversationId) return c;
        const nextReadBy =
          Array.isArray(readBy) && readBy.length > 0
            ? Array.from(new Set([...(c.readBy || []), ...readBy, userId]))
            : Array.from(new Set([...(c.readBy || []), userId]));
        return { ...c, readBy: nextReadBy };
      }),
    }));
  },

  handleSocketTyping: ({ conversationId, userId, userName = 'Traveler', isTyping = false } = {}) => {
    if (!conversationId || !userId) return;
    set((state) => ({
      typingByConversation: {
        ...(state.typingByConversation || {}),
        [conversationId]: isTyping ? { userId, userName, isTyping: true } : null,
      },
    }));
  },

  resetSocialState: () => {
    pendingConversationPromises.clear();
    resolvedTempIdMap.clear();
    disconnectSocket();
    set({
      posts: [],
      conversations: [],
      directoryUsers: [],
      incomingRequests: [],
      outgoingRequests: [],
      blockedUserIds: [],
      friendUserIds: [],
      reportedPostIds: [],
      submittedReports: [],
      activeConversationId: null,
      isLoadingFeed: false,
      isLoadingChat: false,
      xpEarnedBanner: null,
      chatError: null,
      onlineUserIds: [],
      typingByConversation: {},
      isSocketConnected: false,
    });
  },

  fetchFeed: () => {
    set({ isLoadingFeed: true });
    try {
      apiClient
        .get('/social/feed?limit=30')
        .then((res) => {
          const remote = res?.items || res?.data?.data?.items || res?.data?.items;
          if (Array.isArray(remote)) {
            set({ posts: remote, isLoadingFeed: false });
          } else {
            set({ isLoadingFeed: false });
          }
        })
        .catch(() => set({ isLoadingFeed: false }));
    } catch {
      set({ isLoadingFeed: false });
    }
  },

  fetchDirectoryUsers: (query = '') => {
    try {
      const qs = query ? `?q=${encodeURIComponent(query)}` : '';
      apiClient
        .get(`/social/users${qs}`)
        .then((res) => {
          const users = res?.data?.data || (Array.isArray(res) ? res : null);
          if (Array.isArray(users)) {
            set({ directoryUsers: users });
          }
        })
        .catch(() => {});
    } catch {
      // Offline resilient
    }
  },

  fetchFriendRequests: () => {
    try {
      apiClient
        .get('/social/friends/requests')
        .then((res) => {
          const payload = res?.data?.data || res;
          if (payload && Array.isArray(payload.incoming)) {
            set({
              incomingRequests: payload.incoming,
              outgoingRequests: payload.outgoing || [],
            });
          }
        })
        .catch(() => {});
    } catch {
      // Offline resilient
    }
  },

  sendFriendRequest: (targetUserId) => {
    if (!targetUserId) return;
    set((state) => {
      const targetUser = state.directoryUsers.find((u) => u.id === targetUserId);
      const alreadyOut = state.outgoingRequests.some((r) => r.targetUserId === targetUserId);
      return {
        directoryUsers: state.directoryUsers.map((u) =>
          u.id === targetUserId ? { ...u, friendshipStatus: 'PENDING_SENT' } : u
        ),
        outgoingRequests: alreadyOut
          ? state.outgoingRequests
          : [
              ...state.outgoingRequests,
              {
                targetUserId,
                targetName: targetUser?.fullName || targetUser?.email || 'Traveler',
                targetEmail: targetUser?.email || '',
                status: 'PENDING',
              },
            ],
      };
    });
    try {
      apiClient.post('/social/friends/request', { targetUserId }).catch(() => {});
    } catch {}
  },

  acceptFriendRequest: (requesterUserId) => {
    if (!requesterUserId) return;
    set((state) => {
      const reqObj = state.incomingRequests.find((r) => r.requesterId === requesterUserId);
      const existsInDir = state.directoryUsers.some((u) => u.id === requesterUserId);
      const nextDirectory = existsInDir
        ? state.directoryUsers.map((u) =>
            u.id === requesterUserId ? { ...u, friendshipStatus: 'ACCEPTED' } : u
          )
        : [
            ...state.directoryUsers,
            {
              id: requesterUserId,
              fullName: reqObj?.requesterName || 'Traveler',
              email: reqObj?.requesterEmail || '',
              avatarUrl: reqObj?.requesterAvatar || null,
              friendshipStatus: 'ACCEPTED',
            },
          ];
      return {
        incomingRequests: state.incomingRequests.filter((r) => r.requesterId !== requesterUserId),
        directoryUsers: nextDirectory,
        friendUserIds: state.friendUserIds.includes(requesterUserId)
          ? state.friendUserIds
          : [...state.friendUserIds, requesterUserId],
      };
    });
    try {
      apiClient.post('/social/friends/accept', { requesterUserId }).catch(() => {});
    } catch {}
  },

  declineFriendRequest: (requesterUserId) => {
    if (!requesterUserId) return;
    set((state) => ({
      incomingRequests: state.incomingRequests.filter((r) => r.requesterId !== requesterUserId),
      directoryUsers: state.directoryUsers.map((u) =>
        u.id === requesterUserId ? { ...u, friendshipStatus: 'NONE' } : u
      ),
    }));
    try {
      apiClient.post('/social/friends/decline', { requesterUserId }).catch(() => {});
    } catch {}
  },

  cancelOrRemoveFriend: (targetUserId) => {
    if (!targetUserId) return;
    set((state) => ({
      outgoingRequests: state.outgoingRequests.filter((r) => r.targetUserId !== targetUserId),
      friendUserIds: state.friendUserIds.filter((id) => id !== targetUserId),
      directoryUsers: state.directoryUsers.map((u) =>
        u.id === targetUserId ? { ...u, friendshipStatus: 'NONE' } : u
      ),
    }));
    try {
      apiClient.delete(`/social/friends/${targetUserId}`).catch(() => {});
    } catch {}
  },

  isFriendWith: (targetUserId) => {
    if (!targetUserId) return false;
    const { directoryUsers, friendUserIds } = get();
    if (friendUserIds.includes(targetUserId)) return true;
    const entry = directoryUsers.find((u) => u.id === targetUserId);
    return entry?.friendshipStatus === 'ACCEPTED';
  },

  fetchConversations: ({ silent = false } = {}) => {
    if (!silent) {
      set({ isLoadingChat: true });
    }
    try {
      return apiClient
        .get('/social/conversations')
        .then((res) => {
          const list = res?.data?.data || (Array.isArray(res) ? res : null);
          if (Array.isArray(list)) {
            set((state) => {
              const localById = new Map((state.conversations || []).map((c) => [c.id, c]));
              const remoteIds = new Set();
              const merged = list.map((rc) => {
                remoteIds.add(rc.id);
                const lc = localById.get(rc.id);
                return lc
                  ? {
                      ...rc,
                      messages: mergeConversationMessages(rc.messages, lc.messages),
                    }
                  : rc;
              });
              // Preserve any in-flight temp conversations until their POST /social/conversations settles
              for (const lc of state.conversations || []) {
                if (!remoteIds.has(lc.id) && pendingConversationPromises.has(lc.id)) {
                  merged.push(lc);
                }
              }
              merged.sort(
                (a, b) =>
                  new Date(b.lastMessageAt || b.createdAt || 0).getTime() -
                  new Date(a.lastMessageAt || a.createdAt || 0).getTime()
              );
              return {
                conversations: merged,
                isLoadingChat: false,
              };
            });
          } else if (!silent) {
            set({ isLoadingChat: false });
          }
        })
        .catch(() => {
          if (!silent) set({ isLoadingChat: false });
        });
    } catch {
      if (!silent) set({ isLoadingChat: false });
      return Promise.resolve();
    }
  },

  fetchHotPlanners: () => {
    try {
      apiClient
        .get('/social/hot-planners?limit=30')
        .then((res) => {
          const remote = res?.data?.data?.items || res?.items;
          if (Array.isArray(remote) && remote.length > 0) {
            set((state) => {
              const byId = new Map(state.posts.map((p) => [p.id, p]));
              for (const item of remote) {
                byId.set(item.id, { ...(byId.get(item.id) || {}), ...item });
              }
              return { posts: Array.from(byId.values()) };
            });
          }
        })
        .catch(() => {});
    } catch {
      // Offline resilient
    }
  },

  setUserLocation: (coords) => {
    if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
      set({ userLocation: coords });
    }
  },

  createPost: ({
    postType = 'MOMENT',
    sharedPlan = null,
    caption,
    category = 'Sights',
    privacy = 'PUBLIC',
    city = 'Da Nang',
    placeName = 'Vietnam',
    rating = 5,
    photos = [],
    lat,
    lng,
    authorId = 'u1',
    authorName = 'Nomadix Explorer',
  }) => {
    const trimmed = String(caption || '').trim();
    if (!trimmed) return null;

    const currentLoc = get().userLocation;
    const finalLat = typeof lat === 'number' ? lat : currentLoc.lat;
    const finalLng = typeof lng === 'number' ? lng : currentLoc.lng;
    const finalType = postType === 'PLAN' || sharedPlan ? 'PLAN' : 'MOMENT';

    const tempId = `soc-post-${Date.now()}`;
    const newPost = {
      id: tempId,
      postType: finalType,
      sharedPlan: sharedPlan || null,
      cloneCount: 0,
      isClonedByMe: false,
      authorId,
      authorName,
      authorAvatar: authorName.slice(0, 2).toUpperCase(),
      isKol: false,
      caption: trimmed,
      category,
      rating,
      privacy,
      city: city || sharedPlan?.destinationCity || 'Da Nang',
      placeName: placeName || sharedPlan?.title || 'Check-in Spot',
      lat: finalLat,
      lng: finalLng,
      media: (photos || [])
        .map((item) => (typeof item === 'string' ? item : item?.uri || item?.url || null))
        .filter(Boolean)
        .map((uri) => ({ url: uri, exifStripped: true })),
      likeCount: 0,
      isLiked: false,
      bookmarkCount: 0,
      isBookmarked: false,
      comments: [],
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      posts: [newPost, ...state.posts],
      xpEarnedBanner:
        finalType === 'PLAN'
          ? '+150 XP • Travel plan published to Hot Planner!'
          : '+120 XP • Post published to live feed!',
    }));

    (async () => {
      try {
        const cloudMedia = await uploadComposerPhotosToCloud(photos);
        const res = await apiClient.post('/social/posts', {
          postType: newPost.postType,
          sharedPlan: newPost.sharedPlan,
          caption: newPost.caption,
          category: newPost.category,
          privacy: newPost.privacy,
          city: newPost.city,
          placeName: newPost.placeName,
          rating: newPost.rating,
          lat: newPost.lat,
          lng: newPost.lng,
          media: cloudMedia.length > 0 ? cloudMedia : newPost.media,
          authorName: newPost.authorName,
        });
        const saved = res?.data?.data || res;
        if (saved && saved.id) {
          set((state) => ({
            posts: state.posts.map((p) => (p.id === tempId ? { ...p, ...saved } : p)),
          }));
        }
        syncSocialXpReward(saved);
      } catch {
        // Offline optimistic
      }
    })();

    return newPost;
  },

  sharePlanToFeed: ({
    trip,
    caption,
    privacy = 'PUBLIC',
    authorId = 'u1',
    authorName = 'Nomadix Explorer',
  }) => {
    const snapshot = buildSharedPlanSnapshot(trip);
    if (!snapshot) return null;
    const defaultCaption = `Sharing my ${snapshot.durationDays}-day ${snapshot.destinationCity} itinerary (${snapshot.stopsCount} stops). Tap Use This Plan to apply it to your trip!`;
    return get().createPost({
      postType: 'PLAN',
      sharedPlan: snapshot,
      caption: caption?.trim() || defaultCaption,
      category: 'Sights',
      privacy,
      city: snapshot.destinationCity,
      placeName: snapshot.title,
      rating: 5,
      photos: snapshot.coverImage ? [snapshot.coverImage] : [],
      authorId,
      authorName,
    });
  },

  getHotPlannerPosts: ({ durationFilter = 'All' } = {}) => {
    const { posts, blockedUserIds } = get();
    return posts
      .filter((p) => !blockedUserIds.includes(p.authorId))
      .filter((p) => (p.postType === 'PLAN' || Boolean(p.sharedPlan)) && Boolean(p.sharedPlan))
      .filter((p) => {
        if (durationFilter === 'All') return true;
        const d = Number(p.sharedPlan?.durationDays || p.sharedPlan?.days?.length || 1);
        if (durationFilter === 'short') return d <= 2;
        if (durationFilter === 'medium') return d >= 3 && d <= 4;
        if (durationFilter === 'long') return d >= 5;
        return true;
      })
      .map((p) => ({
        ...p,
        hotScore: computeHotPlannerScore(p),
      }))
      .sort((a, b) => b.hotScore - a.hotScore);
  },

  clonePlanPost: async (postId) => {
    const post = get().posts.find((p) => p.id === postId);
    if (!post || !post.sharedPlan) return null;

    const plan = post.sharedPlan;
    const durationDays = Math.max(1, Number(plan.durationDays || plan.days?.length || 1));
    const startObj = new Date(Date.now() + 86400000);
    const endObj = new Date(startObj.getTime() + (durationDays - 1) * 86400000);
    const startDate = startObj.toISOString().split('T')[0];
    const endDate = endObj.toISOString().split('T')[0];

    const clonedDays = (plan.days || []).map((day, idx) => ({
      dayIndex: day.dayIndex || day.dayNumber || idx + 1,
      dayNumber: day.dayNumber || day.dayIndex || idx + 1,
      title: day.title || `Day ${idx + 1}`,
      date: new Date(startObj.getTime() + idx * 86400000).toISOString().split('T')[0],
      items: (day.items || []).map((item, sIdx) => ({
        id: `cloned-${Date.now()}-${idx}-${sIdx}`,
        title: item.title || item.name || 'Travel Stop',
        category: item.category || 'Sights',
        duration: item.duration || '1.5h',
        lat: item.lat,
        lng: item.lng,
        address: item.address || '',
        notes: item.notes || '',
      })),
    }));

    const localClonedTrip = {
      id: `trip-cloned-${Date.now()}`,
      title: plan.title,
      destinationCity: plan.destinationCity || post.city || 'Da Nang',
      destination: plan.destinationCity || post.city || 'Da Nang',
      startDate,
      endDate,
      daysCount: durationDays,
      budget: Number(plan.estimatedBudget || 0),
      coverImage: plan.coverImage || post.media?.[0]?.url || null,
      days: clonedDays,
      status: 'Ready',
      clonedFromPostId: postId,
      clonedFromAuthor: post.authorName,
      createdAt: new Date().toISOString(),
    };

    // Optimistically update post clone count & insert cloned itinerary immediately
    set((state) => ({
      posts: state.posts.map((p) =>
        p.id === postId
          ? {
              ...p,
              cloneCount: Number(p.cloneCount || 0) + 1,
              isClonedByMe: true,
            }
          : p
      ),
      xpEarnedBanner: `Applied "${plan.title}" to your Plans!`,
    }));

    // Insert into itinerary store right away so navigation to Plan shows it immediately
    useItineraryStore.setState((state) => ({
      trips: [localClonedTrip, ...(state.trips || [])],
      currentTrip: localClonedTrip,
    }));

    // Persist to backend asynchronously
    try {
      apiClient
        .post(`/social/posts/${postId}/clone`, { startDate })
        .then((res) => {
          const remoteTrip = res?.data?.data?.itinerary || res?.itinerary;
          if (remoteTrip && (remoteTrip._id || remoteTrip.id)) {
            useItineraryStore.setState((state) => ({
              trips: [
                remoteTrip,
                ...(state.trips || []).filter(
                  (t) =>
                    (t.id || t._id) !== localClonedTrip.id &&
                    (t.id || t._id) !== (remoteTrip.id || remoteTrip._id)
                ),
              ],
              currentTrip: remoteTrip,
            }));
          }
        })
        .catch(() => {});
    } catch {
      // Offline optimistic already applied
    }

    return localClonedTrip;
  },

  toggleLike: (postId) => {
    set((state) => ({
      posts: state.posts.map((p) => {
        if (p.id !== postId) return p;
        const nextLiked = !p.isLiked;
        return {
          ...p,
          isLiked: nextLiked,
          likeCount: Math.max(0, (p.likeCount || 0) + (nextLiked ? 1 : -1)),
        };
      }),
    }));

    try {
      apiClient.post(`/social/posts/${postId}/like`).catch(() => {});
    } catch {
      // Offline optimistic
    }
  },

  addComment: (postId, body, authorName = 'Nomadix Explorer') => {
    const trimmed = String(body || '').trim();
    if (!trimmed) return;

    const newComment = {
      id: `cmt-${Date.now()}`,
      authorName,
      body: trimmed,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      posts: state.posts.map((p) =>
        p.id === postId
          ? { ...p, comments: [...(p.comments || []), newComment] }
          : p
      ),
    }));

    try {
      apiClient
        .post(`/social/posts/${postId}/comments`, { body: trimmed })
        .then((res) => {
          const saved = res?.data?.data || res;
          if (saved?.comment?.id) {
            set((state) => ({
              posts: state.posts.map((p) =>
                p.id === postId
                  ? {
                      ...p,
                      comments: (p.comments || []).map((c) =>
                        c.id === newComment.id ? { ...c, ...saved.comment } : c
                      ),
                    }
                  : p
              ),
            }));
          }
          syncSocialXpReward(saved);
        })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }
  },

  toggleBookmark: (postId) => {
    set((state) => ({
      posts: state.posts.map((p) => {
        if (p.id !== postId) return p;
        const nextSaved = !p.isBookmarked;
        return {
          ...p,
          isBookmarked: nextSaved,
          bookmarkCount: Math.max(0, (p.bookmarkCount || 0) + (nextSaved ? 1 : -1)),
        };
      }),
    }));

    try {
      apiClient.post(`/social/posts/${postId}/bookmark`).catch(() => {});
    } catch {
      // Offline optimistic
    }
  },

  blockUser: (targetUserId) => {
    set((state) => ({
      blockedUserIds: state.blockedUserIds.includes(targetUserId)
        ? state.blockedUserIds
        : [...state.blockedUserIds, targetUserId],
    }));

    try {
      apiClient.post('/social/blocks', { targetUserId }).catch(() => {});
    } catch {
      // Offline optimistic
    }
  },

  submitReport: ({
    targetType = 'POST',
    targetId,
    targetUserId = null,
    reason = 'HARASSMENT',
    details = '',
    alsoBlock = false,
  }) => {
    if (!targetId) return null;
    const record = {
      id: `rpt-local-${Date.now()}`,
      targetType,
      targetId,
      targetUserId,
      reason,
      details,
      alsoBlock,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      submittedReports: [record, ...(state.submittedReports || [])],
      reportedPostIds:
        targetType === 'POST' && !state.reportedPostIds.includes(targetId)
          ? [...state.reportedPostIds, targetId]
          : state.reportedPostIds,
      blockedUserIds:
        alsoBlock && targetUserId && !state.blockedUserIds.includes(targetUserId)
          ? [...state.blockedUserIds, targetUserId]
          : state.blockedUserIds,
      xpEarnedBanner: alsoBlock
        ? 'Report submitted & user blocked.'
        : 'Report submitted. Thank you for keeping Nomadix safe.',
    }));

    try {
      apiClient
        .post('/social/reports', {
          targetType,
          targetId,
          targetUserId: targetUserId || undefined,
          alsoBlockUserId: alsoBlock && targetUserId ? targetUserId : undefined,
          reason,
          details,
        })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }
    return record;
  },

  reportPost: (postId, reason = 'SPAM', details = '', targetUserId = null, alsoBlock = false) =>
    get().submitReport({
      targetType: 'POST',
      targetId: postId,
      targetUserId,
      reason,
      details,
      alsoBlock,
    }),

  getGeoTrendingPosts: ({ radiusKm = 20, category = 'All' }) => {
    const { posts, blockedUserIds, userLocation } = get();
    return posts
      .filter((p) => !blockedUserIds.includes(p.authorId))
      .filter((p) => (category === 'All' ? true : p.category === category))
      .map((p) => ({
        ...p,
        distanceKm: Number(
          haversineKm(userLocation.lat, userLocation.lng, p.lat || 16.0678, p.lng || 108.2208).toFixed(1)
        ),
        trendingScore: computeTrendingScore(p),
      }))
      .filter((p) => p.distanceKm <= radiusKm)
      .sort((a, b) => b.trendingScore - a.trendingScore);
  },

  setActiveConversation: (conversationId) => set({ activeConversationId: conversationId }),

  openChatWithAuthor: ({ authorId, authorName, placeName, city, currentUserId = null }) => {
    // Strictly prevent self-messaging
    if (!authorId || (currentUserId && authorId === currentUserId)) {
      return null;
    }
    // Strictly enforce Friends-Only messaging rule
    if (!get().isFriendWith(authorId)) {
      return null;
    }

    const meId = currentUserId || 'u1';
    const { conversations } = get();
    const existing = conversations.find(
      (c) => !c.isGroup && (c.participantId === authorId || (c.participants || []).includes(authorId))
    );
    if (existing) {
      set({ activeConversationId: existing.id });
      return existing.id;
    }

    const nowIso = new Date().toISOString();
    const tempConvId = `conv-${authorId}-${Date.now()}`;
    const newConv = {
      id: tempConvId,
      title: authorName || 'Traveler',
      participantId: authorId,
      participants: [meId, authorId],
      isGroup: false,
      readBy: [meId],
      lastMessageAt: nowIso,
      createdAt: nowIso,
      messages: placeName
        ? [
            {
              id: `msg-intro-${Date.now()}`,
              senderId: meId,
              senderName: 'You',
              type: 'LOCATION_CARD',
              content: `Hi ${authorName}, I'd love to ask about ${placeName}!`,
              attachment: { placeName, city: city || 'Vietnam' },
              readBy: [meId],
              createdAt: nowIso,
            },
          ]
        : [],
    };

    set((state) => ({
      conversations: [newConv, ...state.conversations],
      activeConversationId: tempConvId,
    }));

    try {
      const createPromise = Promise.resolve(
        apiClient.post('/social/conversations', {
          participantIds: [authorId],
          isGroup: false,
          title: authorName || 'Direct Chat',
        })
      )
        .then((res) => {
          const saved = res?.data?.data || res;
          if (saved && saved.id) {
            resolvedTempIdMap.set(tempConvId, saved.id);
            set((state) => ({
              conversations: state.conversations.map((c) =>
                c.id === tempConvId
                  ? {
                      ...c,
                      ...saved,
                      title: saved.title || c.title,
                      messages: mergeConversationMessages(saved.messages, c.messages),
                    }
                  : c
              ),
              activeConversationId:
                state.activeConversationId === tempConvId ? saved.id : state.activeConversationId,
            }));
            return saved.id;
          }
          return null;
        })
        .catch((err) => {
          set({ chatError: err?.message || 'Could not start conversation.' });
          return null;
        })
        .finally(() => {
          pendingConversationPromises.delete(tempConvId);
        });
      pendingConversationPromises.set(tempConvId, createPromise);
    } catch {
      // Offline optimistic
    }

    return tempConvId;
  },

  createGroupConversation: ({ title, memberIds = [], currentUserId = 'u1' }) => {
    const others = Array.from(
      new Set(memberIds.filter((id) => id && id !== currentUserId && get().isFriendWith(id)))
    );
    if (others.length < 2) return null;

    const cleanTitle = String(title || '').trim() || 'Trip Squad Group';
    const tempId = `grp-${Date.now()}`;
    const newGroup = {
      id: tempId,
      title: cleanTitle,
      isGroup: true,
      participants: [currentUserId, ...others],
      adminIds: [currentUserId],
      readBy: [currentUserId],
      messages: [],
      lastMessageAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      conversations: [newGroup, ...state.conversations],
      activeConversationId: tempId,
    }));

    try {
      const createGroupPromise = Promise.resolve(
        apiClient.post('/social/conversations', {
          participantIds: others,
          isGroup: true,
          title: cleanTitle,
        })
      )
        .then((res) => {
          const saved = res?.data?.data || res;
          if (saved && saved.id) {
            resolvedTempIdMap.set(tempId, saved.id);
            set((state) => ({
              conversations: state.conversations.map((c) =>
                c.id === tempId
                  ? {
                      ...c,
                      ...saved,
                      messages: mergeConversationMessages(saved.messages, c.messages),
                    }
                  : c
              ),
              activeConversationId:
                state.activeConversationId === tempId ? saved.id : state.activeConversationId,
            }));
            return saved.id;
          }
          return null;
        })
        .catch(() => null)
        .finally(() => {
          pendingConversationPromises.delete(tempId);
        });
      pendingConversationPromises.set(tempId, createGroupPromise);
    } catch {}

    return tempId;
  },

  leaveGroupConversation: (conversationId, currentUserId) => {
    set((state) => {
      const remaining = state.conversations.filter((c) => c.id !== conversationId);
      return {
        conversations: remaining,
        activeConversationId:
          state.activeConversationId === conversationId
            ? remaining[0]?.id || null
            : state.activeConversationId,
      };
    });
    try {
      apiClient.delete(`/social/conversations/${conversationId}/participants/me`).catch(() => {});
    } catch {}
  },

  markConversationRead: async (conversationId, currentUserId) => {
    if (!conversationId || !currentUserId) return;
    let targetId = resolvedTempIdMap.get(conversationId) || conversationId;
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId || c.id === targetId
          ? {
              ...c,
              readBy: (c.readBy || []).includes(currentUserId)
                ? c.readBy
                : [...(c.readBy || []), currentUserId],
            }
          : c
      ),
    }));

    if (pendingConversationPromises.has(conversationId)) {
      const resolvedId = await pendingConversationPromises.get(conversationId);
      if (!resolvedId) return;
      targetId = resolvedId;
    }

    try {
      await apiClient.post(`/social/conversations/${targetId}/read`);
    } catch {}
  },

  sendMessage: async (
    conversationId,
    { content, type = 'TEXT', attachment = null, senderId = 'u1', senderName = 'Nomadix Explorer' }
  ) => {
    const trimmed = String(content || '').trim();
    if (!trimmed && !attachment) return null;

    const nowIso = new Date().toISOString();
    const tempMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const msg = {
      id: tempMsgId,
      senderId,
      senderName,
      type,
      content: trimmed,
      ...(attachment ? { attachment } : {}),
      readBy: [senderId],
      deliveryStatus: 'SENDING',
      createdAt: nowIso,
    };

    const knownId = resolvedTempIdMap.get(conversationId) || conversationId;
    set((state) => {
      const updated = state.conversations.map((c) =>
        c.id === conversationId || c.id === knownId
          ? {
              ...c,
              messages: [...(c.messages || []), msg],
              readBy: [senderId],
              lastMessageAt: nowIso,
            }
          : c
      );
      updated.sort(
        (a, b) =>
          new Date(b.lastMessageAt || b.createdAt || 0).getTime() -
          new Date(a.lastMessageAt || a.createdAt || 0).getTime()
      );
      return { conversations: updated, chatError: null };
    });

    // Queue behind in-flight conversation creation so /messages NEVER fires with a tempConvId!
    let targetConvId = resolvedTempIdMap.get(conversationId) || conversationId;
    if (pendingConversationPromises.has(conversationId)) {
      const realId = await pendingConversationPromises.get(conversationId);
      if (realId) {
        targetConvId = realId;
      }
    }

    const payload = {
      type,
      content: trimmed,
      senderName,
      ...(attachment ? { attachment } : {}),
    };

    try {
      const res = await apiClient.post(
        `/social/conversations/${targetConvId}/messages`,
        payload
      );
      const saved = res?.data?.data || res;
      const persistedId = saved?.id || tempMsgId;
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === targetConvId || c.id === conversationId
            ? {
                ...c,
                messages: (c.messages || []).map((m) =>
                  m.id === tempMsgId
                    ? { ...m, ...(saved && typeof saved === 'object' ? saved : {}), id: persistedId, deliveryStatus: 'SENT' }
                    : m
                ),
              }
            : c
        ),
        chatError: null,
      }));
      return saved || msg;
    } catch (err) {
      const errMsg = err?.message || 'Message failed to send. Please check connection.';
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === targetConvId || c.id === conversationId
            ? {
                ...c,
                messages: (c.messages || []).map((m) =>
                  m.id === tempMsgId ? { ...m, deliveryStatus: 'FAILED' } : m
                ),
              }
            : c
        ),
        chatError: errMsg,
      }));
      return null;
    }
  },
}));
