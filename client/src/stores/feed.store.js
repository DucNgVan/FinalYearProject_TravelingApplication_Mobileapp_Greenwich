import { create } from 'zustand';
import apiClient from '../api/client';

export const useFeedStore = create((set, get) => ({
  posts: [],
  isLoading: false,
  error: null,

  fetchPosts: async () => {
    set({ isLoading: true, error: null });
    try {
      const res = await apiClient.get('/feed');
      const remote = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      if (remote.length > 0) {
        set((state) => {
          const existingIds = new Set(remote.map((p) => p.id));
          const localOnly = (state.posts || []).filter((p) => !existingIds.has(p.id));
          return { posts: [...localOnly, ...remote], isLoading: false };
        });
      } else {
        set({ isLoading: false });
      }
    } catch (err) {
      set({ isLoading: false, error: err?.message || null });
    }
  },

  createPost: async (payload) => {
    const optimisticPost = {
      id: payload.id || `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: payload.authorId || 'u-me',
      authorName: payload.authorName || 'Nomadix Explorer',
      authorAvatar: payload.authorAvatar || null,
      placeName: payload.placeName || 'Vietnam',
      address: payload.address || '',
      distanceKm: payload.distanceKm ?? null,
      lat: payload.lat ?? null,
      lng: payload.lng ?? null,
      rating: payload.rating ?? 4.8,
      reviewsCount: payload.reviewsCount ?? 1,
      subRatings: payload.subRatings || null,
      caption: String(payload.caption || '').trim(),
      photos: Array.isArray(payload.photos) ? payload.photos.filter(Boolean) : [],
      likedBy: [],
      likesCount: 0,
      comments: [],
      commentsCount: 0,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({ posts: [optimisticPost, ...(state.posts || [])] }));

    apiClient
      .post('/feed', payload)
      .then((res) => {
        const saved = res?.data || res;
        if (saved?.id) {
          set((state) => ({
            posts: state.posts.map((p) => (p.id === optimisticPost.id ? saved : p)),
          }));
        }
      })
      .catch(() => {});

    return optimisticPost;
  },

  toggleLike: async (postId, userId = 'u-me') => {
    const uid = String(userId || 'u-me');
    set((state) => ({
      posts: state.posts.map((p) => {
        if (p.id !== postId) return p;
        const likedBy = Array.isArray(p.likedBy) ? [...p.likedBy] : [];
        const idx = likedBy.indexOf(uid);
        if (idx === -1) likedBy.push(uid);
        else likedBy.splice(idx, 1);
        return {
          ...p,
          likedBy,
          likesCount: likedBy.length,
        };
      }),
    }));

    try {
      await apiClient.post(`/feed/${encodeURIComponent(postId)}/like`, { userId: uid });
    } catch (_) {}
  },

  addComment: async (postId, { authorId, authorName, text }) => {
    const cleanText = String(text || '').trim();
    if (!cleanText) return null;

    const newComment = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      authorId: authorId || 'u-me',
      authorName: authorName || 'Nomadix Explorer',
      text: cleanText,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      posts: state.posts.map((p) => {
        if (p.id !== postId) return p;
        const comments = [...(p.comments || []), newComment];
        return {
          ...p,
          comments,
          commentsCount: comments.length,
        };
      }),
    }));

    try {
      await apiClient.post(`/feed/${encodeURIComponent(postId)}/comments`, {
        authorId: newComment.authorId,
        authorName: newComment.authorName,
        text: cleanText,
      });
    } catch (_) {}

    return newComment;
  },
}));
