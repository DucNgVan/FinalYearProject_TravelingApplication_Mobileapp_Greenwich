import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, fireEvent } from '@testing-library/react-native';
import HomeScreen from '../../src/screens/home/HomeScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import { useBlueprintStore } from '../../src/stores/blueprint.store';

function walkJsFiles(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results = results.concat(walkJsFiles(full));
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) results.push(full);
  }
  return results;
}

describe('TD-85 / TD-105: Zero ImageBackground, Zero Sample Data, 100% English UI & Privacy-First Blueprint Library on HomeScreen', () => {
  beforeEach(() => {
    useThemeStore.getState().setThemeMode('dark');
    useAuthStore.setState({
      user: { id: 'u1', fullName: 'Nguyễn Văn Đức', email: 'abc@gmail.com' },
      isAuthenticated: true,
    });
    useBlueprintStore.setState({
      blueprints: [],
      savedBlueprintIds: [],
      isLoading: false,
      isForking: false,
      error: null,
      fetchBlueprints: jest.fn().mockResolvedValue([]),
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

  test('RED-HOME-ZERO-MOCK-01: social.store.js contains ZERO hardcoded sample posts and HomeScreen renders Privacy-First Blueprint Library with honest empty state', () => {
    const storeSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/stores/social.store.js'),
      'utf8'
    );
    expect(storeSrc).not.toMatch(/INITIAL_POSTS|INITIAL_CONVERSATIONS|Linh Hoàng|Mì Quảng Bà Mua/);

    const { getByTestId, queryByTestId } = render(<HomeScreen />);

    expect(queryByTestId('home-qa-inline-section')).toBeNull();
    expect(queryByTestId('home-social-feed-list')).toBeNull();
    expect(queryByTestId('home-open-new-post-btn')).toBeNull();

    expect(getByTestId('home-blueprint-library')).toBeTruthy();
    expect(queryByTestId('blueprint-library-header')).toBeNull();
    expect(getByTestId('blueprint-tab-explore')).toBeTruthy();
    expect(getByTestId('blueprint-tab-saved')).toBeTruthy();
    expect(getByTestId('home-bell-btn')).toBeTruthy();
    expect(getByTestId('blueprint-empty-state')).toBeTruthy();

    fireEvent.press(getByTestId('blueprint-tab-saved'));
    expect(getByTestId('blueprint-empty-state')).toBeTruthy();
  });

  test('RED-HOME-UI-LUXURY-01: Horizontal segmented blueprint tabs, real Lucide vector icons, and zero Vietnamese UI text across core screens', () => {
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
    expect(lucideSrc).toContain('ShieldCheck');
    expect(lucideSrc).toContain('Clock');

    const vnRegex = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;
    const filesToCheckEnglish = [
      '../../src/screens/home/HomeScreen.js',
      '../../src/components/social/DirectMessageModal.js',
      '../../src/components/plan/TripSquadChatCard.js',
      '../../src/components/common/ServerStatusBanner.js',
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

    const { getByTestId, queryByTestId } = render(<HomeScreen />);

    const tabsBar = getByTestId('blueprint-tabs-bar');
    const flatTabsStyle = Array.isArray(tabsBar.props.style)
      ? Object.assign({}, ...tabsBar.props.style.filter(Boolean))
      : tabsBar.props.style;
    expect(flatTabsStyle.flexDirection).toBe('row');

    expect(queryByTestId('home-feed-refresh-btn')).toBeNull();
    expect(queryByTestId('home-open-new-post-btn')).toBeNull();
  });
});
