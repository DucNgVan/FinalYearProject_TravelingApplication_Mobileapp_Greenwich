import { create } from 'zustand';
import apiClient from '../api/client';

export const useForumStore = create((set, get) => ({
  questions: [],
  selectedCity: 'All',
  isLoading: false,
  reportedIds: [],

  setSelectedCity: (city) => set({ selectedCity: city || 'All' }),

  fetchQuestions: async (city = get().selectedCity) => {
    set({ isLoading: true });
    try {
      const query = city && city !== 'All' ? `?city=${encodeURIComponent(city)}` : '';
      const res = await apiClient.get(`/forum/questions${query}`);
      if (Array.isArray(res?.questions)) {
        set((state) => {
          if (res.questions.length === 0 && state.questions.length > 0) {
            return { isLoading: false };
          }
          return { questions: res.questions, isLoading: false };
        });
        return res.questions;
      }
      set({ isLoading: false });
      return get().questions;
    } catch (_) {
      set({ isLoading: false });
      return get().questions;
    }
  },

  askQuestion: async ({ city, title, content, authorName = 'Traveler' }) => {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle) return null;

    const optimistic = {
      id: `q-local-${Date.now()}`,
      city: city && city !== 'All' ? city : 'Da Nang',
      title: cleanTitle,
      content: (content || '').trim(),
      authorName,
      tags: ['Community'],
      answers: [],
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      questions: [optimistic, ...state.questions],
    }));

    try {
      const res = await apiClient.post('/forum/questions', {
        city: optimistic.city,
        title: optimistic.title,
        content: optimistic.content,
        authorName,
      });
      if (res?.question) {
        const syncedQuestion = {
          ...res.question,
          authorName: res.question.authorName || authorName,
        };
        set((state) => ({
          questions: state.questions.map((q) => (q.id === optimistic.id ? syncedQuestion : q)),
        }));
        return syncedQuestion;
      }
    } catch (_) {
      // Keep optimistic question offline
    }
    return optimistic;
  },

  addAnswer: async (questionId, { content, authorName = 'Traveler', isVerifiedLocalGuide = false }) => {
    const clean = (content || '').trim();
    if (!clean) return null;

    const newAns = {
      id: `ans-local-${Date.now()}`,
      authorName,
      content: clean,
      isVerifiedLocalGuide,
      upvotes: 0,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      questions: state.questions.map((q) =>
        q.id === questionId ? { ...q, answers: [...(q.answers || []), newAns] } : q
      ),
    }));

    try {
      await apiClient.post(`/forum/questions/${questionId}/answers`, {
        content: clean,
        authorName,
        isVerifiedLocalGuide,
      });
    } catch (_) {}

    return newAns;
  },

  upvoteAnswer: async (questionId, answerId) => {
    set((state) => ({
      questions: state.questions.map((q) =>
        q.id === questionId
          ? {
              ...q,
              answers: (q.answers || []).map((a) =>
                a.id === answerId ? { ...a, upvotes: (a.upvotes || 0) + 1 } : a
              ),
            }
          : q
      ),
    }));

    try {
      await apiClient.post(`/forum/questions/${questionId}/answers/${answerId}/upvote`);
    } catch (_) {}
  },

  reportContent: async ({ targetType = 'QUESTION', targetId, reason = 'Inappropriate or spam content' }) => {
    set((state) => ({
      reportedIds: [...state.reportedIds, targetId],
    }));
    try {
      await apiClient.post('/forum/reports', { targetType, targetId, reason });
    } catch (_) {}
  },
}));
