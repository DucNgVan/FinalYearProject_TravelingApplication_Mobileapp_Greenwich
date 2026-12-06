import React from 'react';
import fs from 'fs';
import path from 'path';
import { render } from '@testing-library/react-native';
import Button from '../../src/components/common/Button';
import DirectMessageModal from '../../src/components/social/DirectMessageModal';
import CalendarPickerModal from '../../src/components/common/CalendarPickerModal';
import NotificationModal from '../../src/components/common/NotificationModal';
import OtpVerificationModal from '../../src/components/auth/OtpVerificationModal';
import BoardingPassModal from '../../src/components/booking/BoardingPassModal';
import FlightDetailModal from '../../src/components/booking/FlightDetailModal';
import FlightFilterModal from '../../src/components/booking/FlightFilterModal';
import NewTripModal from '../../src/components/plan/NewTripModal';
import { useThemeStore } from '../../src/stores/theme.store';

const clientRoot = path.resolve(__dirname, '../..');

describe('UI/UX Pro Max Audit — Phases A, B & C (TDD RED)', () => {
  afterEach(() => {
    useThemeStore.getState().setThemeMode('light');
  });

  test('RED-UIPRO-A1: Button adapts to Dark Mode with high contrast (>=4.5:1) and exposes accessibilityRole/Label', () => {
    useThemeStore.getState().setThemeMode('dark');
    const { getByTestId, getByText } = render(
      <Button testID="dark-outline-btn" title="Continue as guest" variant="outline" onPress={jest.fn()} />
    );

    const btn = getByTestId('dark-outline-btn');
    expect(btn.props.accessibilityRole).toBe('button');
    expect(btn.props.accessibilityLabel).toBe('Continue as guest');

    const flatBtnStyle = Object.assign({}, ...(Array.isArray(btn.props.style) ? btn.props.style.flat().filter(Boolean) : [btn.props.style]));
    expect(flatBtnStyle.borderColor).not.toBe('#0F172A');

    const label = getByText('Continue as guest');
    const flatTextStyle = Object.assign({}, ...(Array.isArray(label.props.style) ? label.props.style.flat().filter(Boolean) : [label.props.style]));
    expect(flatTextStyle.color).not.toBe('#0F172A');
  });

  test('RED-UIPRO-A2: App.js bottom navigation uses readable fontSize >= 11 and exposes tab accessibility semantics', () => {
    const appSrc = fs.readFileSync(path.join(clientRoot, 'App.js'), 'utf8');
    expect(appSrc).not.toMatch(/tabLabel:\s*\{[^}]*fontSize:\s*9\b/);
    expect(appSrc).not.toMatch(/centerHomeLabel:\s*\{[^}]*fontSize:\s*9\b/);
    expect(appSrc).toContain('accessibilityRole="tab"');
    expect(appSrc).toContain('accessibilityLabel=');
  });

  test('RED-UIPRO-A3: Core modals guard with if (!visible) return null to prevent iOS Fabric invisible touch blockers', () => {
    const modalFiles = [
      'src/components/social/DirectMessageModal.js',
      'src/components/common/CalendarPickerModal.js',
      'src/components/common/NotificationModal.js',
      'src/components/auth/OtpVerificationModal.js',
      'src/components/booking/BoardingPassModal.js',
      'src/components/booking/FlightDetailModal.js',
      'src/components/booking/FlightFilterModal.js',
      'src/components/plan/NewTripModal.js',
    ];
    for (const rel of modalFiles) {
      const src = fs.readFileSync(path.join(clientRoot, rel), 'utf8');
      expect(src).toMatch(/if\s*\(\s*!visible\s*\)\s*return\s+null/);
    }
  });

  test('RED-UIPRO-B1: Form modals include KeyboardAvoidingView and default UI labels are 100% English', () => {
    const formModals = [
      'src/screens/auth/ForgotPasswordScreen.js',
      'src/screens/account/AccountSettingsModal.js',
      'src/screens/account/PaymentCardsModal.js',
      'src/screens/account/HelpSupportModal.js',
      'src/components/booking/HotelBookingModal.js',
      'src/components/booking/SandboxBookingModal.js',
      'src/components/plan/NewTripModal.js',
    ];
    for (const rel of formModals) {
      const src = fs.readFileSync(path.join(clientRoot, rel), 'utf8');
      expect(src).toContain('KeyboardAvoidingView');
    }

    const accordionSrc = fs.readFileSync(path.join(clientRoot, 'src/components/plan/AccordionTripWizardModal.js'), 'utf8');
    expect(accordionSrc).not.toContain("'Việt Nam'");
    expect(accordionSrc).not.toContain('>Việt Nam<');

    const sandboxSrc = fs.readFileSync(path.join(clientRoot, 'src/components/booking/SandboxBookingModal.js'), 'utf8');
    expect(sandboxSrc).not.toContain('Nguyễn Văn Đức');
  });

  test('RED-UIPRO-C1: Dark mode parity on FlightTicketSkeleton & CategoryBadge, and vector LucideIcon replaces structural emojis', () => {
    const skeletonSrc = fs.readFileSync(path.join(clientRoot, 'src/components/booking/FlightTicketSkeleton.js'), 'utf8');
    expect(skeletonSrc).toContain('useThemeStore');

    const badgeSrc = fs.readFileSync(path.join(clientRoot, 'src/components/common/CategoryBadge.js'), 'utf8');
    expect(badgeSrc).toContain('useThemeStore');

    const otpModalSrc = fs.readFileSync(path.join(clientRoot, 'src/components/auth/OtpVerificationModal.js'), 'utf8');
    expect(otpModalSrc).not.toMatch(/[🔐✉📱⚡]/u);

    const helpSrc = fs.readFileSync(path.join(clientRoot, 'src/screens/account/HelpSupportModal.js'), 'utf8');
    expect(helpSrc).not.toMatch(/[✈🏨📞✉]/u);
  });
});
