import { create } from 'zustand';
import apiClient from '../api/client';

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

export const useSocialStore = create((set, get) => ({
  // Strictly ZERO hardcoded sample posts or conversations — 100% Real DB Data
  posts: [],
  conversations: [],
  directoryUsers: [],
  blockedUserIds: [],
  friendUserIds: [],
  reportedPostIds: [],
  activeConversationId: null,
  userLocation: { lat: 16.0678, lng: 108.2208 },
  isLoadingFeed: false,
  isLoadingChat: false,
  xpEarnedBanner: null,

  fetchFeed: () => {
    set({ isLoadingFeed: true });
    try {
      apiClient
        .get('/social/feed?limit=30')
        .then((res) => {
          const remote = res?.data?.data?.items;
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
          const users = res?.data?.data;
          if (Array.isArray(users)) {
            set({ directoryUsers: users });
          }
        })
        .catch(() => {});
    } catch {
      // Offline resilient
    }
  },

  fetchConversations: () => {
    set({ isLoadingChat: true });
    try {
      apiClient
        .get('/social/conversations')
        .then((res) => {
          const list = res?.data?.data;
          if (Array.isArray(list)) {
            set((state) => ({
              conversations: list,
              activeConversationId: state.activeConversationId || list[0]?.id || null,
              isLoadingChat: false,
            }));
          } else {
            set({ isLoadingChat: false });
          }
        })
        .catch(() => set({ isLoadingChat: false }));
    } catch {
      set({ isLoadingChat: false });
    }
  },

  setUserLocation: (coords) => {
    if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
      set({ userLocation: coords });
    }
  },

  createPost: ({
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

    const tempId = `soc-post-${Date.now()}`;
    const newPost = {
      id: tempId,
      authorId,
      authorName,
      authorAvatar: authorName.slice(0, 2).toUpperCase(),
      isKol: false,
      caption: trimmed,
      category,
      rating,
      privacy,
      city: city || 'Da Nang',
      placeName: placeName || 'Check-in Spot',
      lat: finalLat,
      lng: finalLng,
      media: (photos || []).filter(Boolean).map((uri) => ({ url: uri, exifStripped: true })),
      likeCount: 0,
      isLiked: false,
      bookmarkCount: 0,
      isBookmarked: false,
      comments: [],
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      posts: [newPost, ...state.posts],
      xpEarnedBanner: '+120 XP • Post published to live feed!',
    }));

    try {
      apiClient
        .post('/social/posts', {
          caption: newPost.caption,
          category: newPost.category,
          privacy: newPost.privacy,
          city: newPost.city,
          placeName: newPost.placeName,
          rating: newPost.rating,
          lat: newPost.lat,
          lng: newPost.lng,
          media: newPost.media,
          authorName: newPost.authorName,
        })
        .then((res) => {
          const saved = res?.data?.data;
          if (saved && saved.id) {
            set((state) => ({
              posts: state.posts.map((p) => (p.id === tempId ? { ...p, ...saved } : p)),
            }));
          }
        })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }

    return newPost;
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
      apiClient.post(`/social/posts/${postId}/comments`, { body: trimmed }).catch(() => {});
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

  reportPost: (postId, reason = 'SPAM') => {
    set((state) => ({
      reportedPostIds: state.reportedPostIds.includes(postId)
        ? state.reportedPostIds
        : [...state.reportedPostIds, postId],
    }));

    try {
      apiClient
        .post('/social/reports', { targetType: 'POST', targetId: postId, reason })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }
  },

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

  openChatWithAuthor: ({ authorId, authorName, placeName, city }) => {
    const { conversations } = get();
    const existing = conversations.find(
      (c) => !c.isGroup && (c.participantId === authorId || (c.participants || []).includes(authorId))
    );
    if (existing) {
      set({ activeConversationId: existing.id });
      return existing.id;
    }

    const tempConvId = `conv-${authorId}-${Date.now()}`;
    const newConv = {
      id: tempConvId,
      title: authorName || 'Traveler',
      participantId: authorId,
      participants: ['u1', authorId],
      isGroup: false,
      readBy: ['u1'],
      messages: placeName
        ? [
            {
              id: `msg-intro-${Date.now()}`,
              senderId: 'u1',
              senderName: 'You',
              type: 'LOCATION_CARD',
              content: `Hi ${authorName}, I'd love to ask about ${placeName}!`,
              attachment: { placeName, city: city || 'Vietnam' },
              readBy: ['u1'],
              createdAt: new Date().toISOString(),
            },
          ]
        : [],
    };

    set((state) => ({
      conversations: [newConv, ...state.conversations],
      activeConversationId: tempConvId,
    }));

    try {
      apiClient
        .post('/social/conversations', {
          participantIds: [authorId],
          isGroup: false,
          title: authorName || 'Direct Chat',
        })
        .then((res) => {
          const saved = res?.data?.data;
          if (saved && saved.id) {
            set((state) => ({
              conversations: state.conversations.map((c) =>
                c.id === tempConvId ? { ...c, ...saved, title: c.title } : c
              ),
              activeConversationId:
                state.activeConversationId === tempConvId ? saved.id : state.activeConversationId,
            }));
          }
        })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }

    return tempConvId;
  },

  sendMessage: (
    conversationId,
    { content, type = 'TEXT', attachment = null, senderId = 'u1', senderName = 'Nomadix Explorer' }
  ) => {
    const trimmed = String(content || '').trim();
    if (!trimmed && !attachment) return;

    const msg = {
      id: `msg-${Date.now()}`,
      senderId,
      senderName,
      type,
      content: trimmed,
      attachment,
      readBy: [senderId],
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId
          ? { ...c, messages: [...(c.messages || []), msg], readBy: [senderId] }
          : c
      ),
    }));

    try {
      apiClient
        .post(`/social/conversations/${conversationId}/messages`, {
          type,
          content: trimmed,
          senderName,
          attachment,
        })
        .catch(() => {});
    } catch {
      // Offline optimistic
    }
  },
}));
