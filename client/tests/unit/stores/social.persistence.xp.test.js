import apiClient from '../../../src/api/client';
import { useSocialStore } from '../../../src/stores/social.store';
import { useAuthStore } from '../../../src/stores/auth.store';
import { useGamificationStore } from '../../../src/stores/gamification.store';

jest.mock('../../../src/api/client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
  setAuthToken: jest.fn(),
  clearAuthToken: jest.fn(),
}));

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

describe('TD-94 TDD RED: Social Feed Persistence, Cloudinary Upload, XP Sync & Logout Reset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSocialStore.setState({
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
    });
    useAuthStore.setState({
      user: {
        id: '7c738e8f-8f15-4870-9cd9-1660a23de236',
        fullName: 'Nguyen Van Duc',
        email: 'ducnv1792005@gmail.com',
        xp: 0,
        level: 1,
      },
      accessToken: 'jwt-valid-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
      isGuest: false,
    });
    useGamificationStore.setState({
      xp: 0,
      level: 1,
      levelTitle: 'Novice Explorer',
      nextLevelXp: 300,
    });
  });

  test('RED-FE-SOC-01: fetchFeed hydrates posts from unwrapped apiClient response { items: [...] }', async () => {
    const dbPosts = [
      {
        id: 'post-aec20603-9254-4246-ba38-2d3767c251f8',
        postType: 'MOMENT',
        authorId: '7c738e8f-8f15-4870-9cd9-1660a23de236',
        authorName: 'Nguyen Van Duc',
        caption: 'Ban Co Peak Da Nang',
        city: 'Da Nang',
        placeName: 'Ban Co Peak',
        category: 'Adventure',
        privacy: 'PUBLIC',
        media: [{ url: 'https://res.cloudinary.com/demo/image/upload/v1/banco.jpg', exifStripped: true }],
        likeCount: 0,
        bookmarkCount: 0,
        comments: [],
        createdAt: '2026-12-09T03:28:07.341Z',
      },
    ];

    // apiClient response interceptor already unwraps { success: true, data } -> returns data directly
    apiClient.get.mockResolvedValueOnce({
      items: dbPosts,
      nextCursor: null,
      hasMore: false,
    });

    useSocialStore.getState().fetchFeed();
    await flushPromises();

    expect(apiClient.get).toHaveBeenCalledWith('/social/feed?limit=30');
    expect(useSocialStore.getState().posts).toHaveLength(1);
    expect(useSocialStore.getState().posts[0].id).toBe('post-aec20603-9254-4246-ba38-2d3767c251f8');
    expect(useSocialStore.getState().isLoadingFeed).toBe(false);
  });

  test('RED-FE-SOC-02: createPost uploads local photo to Cloudinary, replaces tempId with MongoDB id, and syncs earned XP to authStore & gamificationStore', async () => {
    apiClient.post.mockImplementation((url, body) => {
      if (url === '/social/media/upload') {
        return Promise.resolve({
          url: 'https://res.cloudinary.com/nomadix/image/upload/v17000/social/banco.webp',
          publicId: 'nomadix/social/banco',
          exifStripped: true,
        });
      }
      if (url === '/social/posts') {
        return Promise.resolve({
          id: 'post-real-mongo-id-999',
          postType: 'MOMENT',
          authorId: '7c738e8f-8f15-4870-9cd9-1660a23de236',
          authorName: 'Nguyen Van Duc',
          caption: body.caption,
          media: body.media,
          xpAwarded: 120,
          newXpTotal: 120,
          currentLevel: { level: 1, title: 'Novice Explorer', nextLevelXp: 300 },
          createdAt: '2026-12-09T04:00:00.000Z',
        });
      }
      return Promise.resolve({});
    });

    useSocialStore.getState().createPost({
      caption: 'Cloud hunting on Ban Co Peak',
      placeName: 'Ban Co Peak',
      city: 'Da Nang',
      category: 'Adventure',
      privacy: 'PUBLIC',
      rating: 5,
      photos: [
        {
          uri: 'file:///tmp/local-picker.jpg',
          dataUri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          fileName: 'banco.jpg',
        },
      ],
      authorId: '7c738e8f-8f15-4870-9cd9-1660a23de236',
      authorName: 'Nguyen Van Duc',
    });

    await flushPromises();
    await flushPromises();

    // 1. Photo must have been uploaded to /social/media/upload first
    expect(apiClient.post).toHaveBeenCalledWith(
      '/social/media/upload',
      expect.objectContaining({
        fileData: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        fileName: 'banco.jpg',
      }),
      expect.any(Object)
    );

    // 2. POST /social/posts must receive the permanent Cloudinary HTTPS URL (not file://)
    const postCall = apiClient.post.mock.calls.find(([url]) => url === '/social/posts');
    expect(postCall).toBeDefined();
    expect(postCall[1].media[0].url).toBe(
      'https://res.cloudinary.com/nomadix/image/upload/v17000/social/banco.webp'
    );

    // 3. Optimistic tempId must be replaced by real MongoDB post ID
    const savedPost = useSocialStore.getState().posts[0];
    expect(savedPost.id).toBe('post-real-mongo-id-999');

    // 4. XP & level must be synced immediately into BOTH authStore and gamificationStore
    expect(useAuthStore.getState().user.xp).toBe(120);
    expect(useAuthStore.getState().user.level).toBe(1);
    expect(useGamificationStore.getState().xp).toBe(120);
    expect(useGamificationStore.getState().level).toBe(1);
  });

  test('RED-FE-SOC-03: authStore.logout clears socialStore posts/conversations and resets gamificationStore', () => {
    useSocialStore.setState({
      posts: [{ id: 'post-old-user', caption: 'Old user post' }],
      conversations: [{ id: 'conv-old', messages: [] }],
      xpEarnedBanner: '+120 XP',
    });
    useGamificationStore.setState({ xp: 600, level: 2 });

    useAuthStore.getState().logout();

    expect(useSocialStore.getState().posts).toEqual([]);
    expect(useSocialStore.getState().conversations).toEqual([]);
    expect(useSocialStore.getState().xpEarnedBanner).toBeNull();
    expect(useGamificationStore.getState().xp).toBe(0);
    expect(useGamificationStore.getState().level).toBe(1);
  });

  test('RED-FE-SOC-04: gamificationStore.fetchProfile and checkInLandmark handle unwrapped apiClient responses and sync user XP', async () => {
    apiClient.get.mockResolvedValueOnce({
      xp: 360,
      level: 2,
      title: 'Trail Scout',
      nextLevelXp: 700,
      checkinsCount: 1,
      unlockedBadgesCount: 1,
    });

    await useGamificationStore.getState().fetchProfile();

    expect(apiClient.get).toHaveBeenCalledWith('/gamification/profile');
    expect(useGamificationStore.getState().xp).toBe(360);
    expect(useGamificationStore.getState().level).toBe(2);
    expect(useAuthStore.getState().user.xp).toBe(360);
    expect(useAuthStore.getState().user.level).toBe(2);
    expect(useAuthStore.getState().user.checkinsCount).toBe(1);

    apiClient.post.mockResolvedValueOnce({
      xpEarned: 150,
      newXpTotal: 510,
      currentLevel: { level: 2, title: 'Trail Scout', nextLevelXp: 700 },
    });

    await useGamificationStore.getState().checkInLandmark('lm-danang-dragon', {
      latitude: 16.0611,
      longitude: 108.2238,
    });

    expect(useGamificationStore.getState().xp).toBe(510);
    expect(useAuthStore.getState().user.xp).toBe(510);
  });
});
