import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, fireEvent } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useSocialStore } from '../../src/stores/social.store';

function walkJsFiles(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results = results.concat(walkJsFiles(full));
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) results.push(full);
  }
  return results;
}

describe('TD-85 TDD RED: Zero ImageBackground, Zero Sample Data & Real-Data Travel Social Platform on HomeScreen', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('dark');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyễn Văn Đức', email: 'abc@gmail.com' },
      isAuthenticated: true,
    });
    useSocialStore.setState({
      posts: [],
      conversations: [],
      directoryUsers: [
        { id: 'u-real-2', fullName: 'Trần Minh Khôi', email: 'khoi@nomadix.vn' },
      ],
      activeConversationId: null,
      blockedUserIds: [],
      reportedPostIds: [],
      xpEarnedBanner: null,
    });
  });

  test('RED-NO-IMGBG-01: Zero files in client/src use deprecated ImageBackground and HomeScreen emits zero ImageBackground warnings', () => {
    const srcDir = path.resolve(__dirname, '../../src');
    const files = walkJsFiles(srcDir);
    const offenders = files.filter((f) => fs.readFileSync(f, 'utf8').includes('ImageBackground'));
    expect(offenders).toEqual([]);

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render(<HomeScreen />);
      const imgBgWarnings = warnSpy.mock.calls.filter((args) =>
        String(args[0] || '').includes('ImageBackground is deprecated')
      );
      expect(imgBgWarnings).toHaveLength(0);
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('RED-HOME-ZERO-MOCK-01: social.store.js contains ZERO hardcoded sample posts/conversations and HomeScreen runs full Create -> Like -> Comment -> Save -> Trending -> Real DM flow', () => {
    // 1. Source check: ZERO hardcoded INITIAL_POSTS / INITIAL_CONVERSATIONS sample data
    const storeSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/stores/social.store.js'),
      'utf8'
    );
    expect(storeSrc).not.toMatch(/INITIAL_POSTS|INITIAL_CONVERSATIONS|Linh Hoàng|Mì Quảng Bà Mua/);

    const { getByTestId, queryByTestId, getByText } = render(<HomeScreen />);

    // 2. Clean honest empty state when DB has 0 real posts
    expect(queryByTestId('home-qa-inline-section')).toBeNull();
    expect(getByTestId('home-social-tab-foryou')).toBeTruthy();
    expect(getByTestId('home-social-tab-trending')).toBeTruthy();
    expect(getByTestId('home-social-tab-saved')).toBeTruthy();
    expect(getByTestId('home-open-chat-btn')).toBeTruthy();
    expect(getByTestId('home-open-new-post-btn')).toBeTruthy();
    expect(getByTestId('social-empty-state')).toBeTruthy();

    // 3. User publishes a real post via Multi-Photo Composer (with Privacy selector)
    fireEvent.press(getByTestId('home-open-new-post-btn'));
    expect(getByTestId('composer-privacy-PUBLIC')).toBeTruthy();
    expect(getByTestId('composer-privacy-FRIENDS_ONLY')).toBeTruthy();
    expect(getByTestId('composer-privacy-PRIVATE')).toBeTruthy();
    fireEvent.changeText(getByTestId('composer-caption-input'), 'Check-in Cầu Vàng Bà Nà Hills siêu đẹp!');
    fireEvent.press(getByTestId('composer-submit-btn'));
    expect(getByText(/Check-in Cầu Vàng Bà Nà Hills siêu đẹp/i)).toBeTruthy();

    // 4. Per-post interactions on the real created post: Like, Comment, Save/Bookmark, DM, Report/Block
    expect(getByTestId('social-like-btn-0')).toBeTruthy();
    expect(getByTestId('social-comment-btn-0')).toBeTruthy();
    expect(getByTestId('social-bookmark-btn-0')).toBeTruthy();
    expect(getByTestId('social-dm-author-btn-0')).toBeTruthy();
    expect(getByTestId('social-more-btn-0')).toBeTruthy();

    fireEvent.press(getByTestId('social-like-btn-0'));
    expect(Number(getByTestId('social-like-count-0').props.children)).toBe(1);

    fireEvent.press(getByTestId('social-bookmark-btn-0'));
    fireEvent.press(getByTestId('home-social-tab-saved'));
    expect(getByTestId('home-saved-list')).toBeTruthy();
    expect(getByTestId('social-post-card-0')).toBeTruthy();

    // 5. Geo-Trending tab shows 5km / 20km / 50km & category filters
    fireEvent.press(getByTestId('home-social-tab-trending'));
    expect(getByTestId('geo-radius-5')).toBeTruthy();
    expect(getByTestId('geo-radius-20')).toBeTruthy();
    expect(getByTestId('geo-radius-50')).toBeTruthy();
    expect(getByTestId('geo-cat-Food')).toBeTruthy();
    expect(getByTestId('geo-cat-Sights')).toBeTruthy();
    expect(getByTestId('geo-cat-Stay')).toBeTruthy();
    expect(getByTestId('geo-cat-Adventure')).toBeTruthy();

    // 6. Direct Messaging modal starts a chat with a real registered user and sends a message
    fireEvent.press(getByTestId('home-open-chat-btn'));
    expect(getByTestId('dm-modal-container')).toBeTruthy();
    fireEvent.press(getByTestId('dm-start-user-u-real-2'));
    fireEvent.changeText(getByTestId('dm-message-input'), 'Are we heading to Hoi An this weekend?');
    fireEvent.press(getByTestId('dm-send-btn'));
    expect(getByText(/Are we heading to Hoi An this weekend/i)).toBeTruthy();
  });

  test('RED-HOME-UI-LUXURY-01: Horizontal segmented tabs, real Chat/Plus Lucide icons, bottom-right + FAB, zero Vietnamese UI text, and touch-safe iOS modals', () => {
    // 1. LucideIcon must register real Chat & Plus icons (never fall back to Home house icon)
    const lucideSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/components/common/LucideIcon.js'),
      'utf8'
    );
    expect(lucideSrc).toContain('MessageCircle');
    expect(lucideSrc).toContain("'message-circle'");
    expect(lucideSrc).toContain('Plus');
    expect(lucideSrc).toContain('plus:');
    expect(lucideSrc).toContain('MapPin');
    expect(lucideSrc).toContain("'map-pin'");

    // 2. Zero Vietnamese UI strings in Social, Chat, Auth Store & RegisterScreen
    const vnRegex = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;
    const filesToCheckEnglish = [
      '../../src/screens/home/HomeScreen.js',
      '../../src/components/social/DirectMessageModal.js',
      '../../src/stores/social.store.js',
      '../../src/stores/auth.store.js',
      '../../src/screens/auth/RegisterScreen.js',
    ];
    for (const rel of filesToCheckEnglish) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect({ file: rel, hasVietnamese: vnRegex.test(content) }).toEqual({
        file: rel,
        hasVietnamese: false,
      });
    }

    // 3. Render HomeScreen and assert horizontal tabs, clean header (no refresh clutter), bottom-right + FAB
    const { getByTestId, queryByTestId } = render(<HomeScreen />);

    const tabsBar = getByTestId('home-social-tabs-bar');
    const flatTabsStyle = Array.isArray(tabsBar.props.style)
      ? Object.assign({}, ...tabsBar.props.style.filter(Boolean))
      : tabsBar.props.style;
    expect(flatTabsStyle.flexDirection).toBe('row');

    // No redundant header refresh button
    expect(queryByTestId('home-feed-refresh-btn')).toBeNull();

    // + Create Post button is a bottom-right Floating Action Button (FAB)
    const fab = getByTestId('home-open-new-post-btn');
    const flatFabStyle = Array.isArray(fab.props.style)
      ? Object.assign({}, ...fab.props.style.filter(Boolean))
      : fab.props.style;
    expect(flatFabStyle.position).toBe('absolute');
    expect(typeof flatFabStyle.right).toBe('number');
    expect(typeof flatFabStyle.bottom).toBe('number');
  });
});
