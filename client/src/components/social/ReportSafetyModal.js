import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import LucideIcon from '../common/LucideIcon';

const REPORT_REASONS = [
  { id: 'FAKE_LOCATION', label: 'Fake or Non-Existent Location', desc: 'Pinned spot does not exist, wrong coordinates, or fabricated itinerary' },
  { id: 'SENSITIVE_CONTENT', label: 'Offensive or Inappropriate Photo / Content', desc: 'Explicit, graphic, offensive, or policy-violating media or captions' },
  { id: 'MISINFORMATION', label: 'Misleading / Scam Content', desc: 'Deliberately misleading travel information, fake prices, or deceptive tips' },
  { id: 'SPAM', label: 'Spam or Unauthorized Promotion', desc: 'Fraudulent booking links, phishing, or repetitive spam' },
  { id: 'HARASSMENT', label: 'Harassment or Hate Speech', desc: 'Abusive language, defamation, or unwanted harassment' },
  { id: 'THREATS', label: 'Threats or Safety Risk', desc: 'Threatening language, intimidation, or personal safety risks' },
  { id: 'VIOLENCE', label: 'Dangerous or Illegal Activity', desc: 'Promotion of violence, illegal or dangerous activities' },
  { id: 'OTHER', label: 'Other Guideline Violation', desc: 'Another community trust & safety violation' },
];

export default function ReportSafetyModal({
  visible = false,
  targetType = 'POST',
  targetLabel = '',
  canBlockUser = false,
  onClose,
  onSubmit,
}) {
  const { mode } = useThemeStore();
  const defaultReason = targetType === 'BLUEPRINT' ? 'FAKE_LOCATION' : 'HARASSMENT';
  const [selectedReason, setSelectedReason] = useState(defaultReason);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedReason(targetType === 'BLUEPRINT' ? 'FAKE_LOCATION' : 'HARASSMENT');
      setDetails('');
      setAlsoBlock(false);
    }
  }, [visible, targetType, targetLabel]);

  if (!visible) return null;

  const isDark = mode === 'dark';
  const bg = isDark ? '#121316' : '#F8FAFC';
  const cardBg = isDark ? '#1C1D21' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#0E1B2C';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const borderColor = isDark ? '#2A2D35' : '#E2E8F0';
  const accentBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const accentText = isDark ? '#0E1B2C' : '#FFFFFF';

  const typeTitle =
    targetType === 'BLUEPRINT'
      ? 'Report Public Trip'
      : targetType === 'CONVERSATION'
      ? 'Report Conversation'
      : targetType === 'USER'
      ? 'Report User'
      : targetType === 'MESSAGE'
      ? 'Report Message'
      : 'Report Post';

  const handleSubmit = () => {
    if (typeof onSubmit === 'function') {
      onSubmit({
        reason: selectedReason,
        details: details.trim(),
        alsoBlock: canBlockUser ? alsoBlock : false,
      });
    }
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        testID="report-safety-modal"
        style={styles.backdrop}
      >
        <View style={[styles.sheet, { backgroundColor: cardBg, borderColor }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: borderColor }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: textColor }]}>{typeTitle}</Text>
              <Text style={[styles.subtitle, { color: textMuted }]} numberOfLines={1}>
                {targetLabel
                  ? `Regarding ${targetLabel} · Reviewed by Trust & Safety`
                  : 'Help keep the Nomadix community safe'}
              </Text>
            </View>
            <TouchableOpacity
              testID="report-close-btn"
              accessibilityRole="button"
              accessibilityLabel="Close report modal"
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: bg, borderColor }]}
            >
              <LucideIcon name="x" size={16} color={textColor} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            <Text style={[styles.sectionLabel, { color: textMuted }]}>SELECT A REASON</Text>

            {REPORT_REASONS.map((item) => {
              const active = selectedReason === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  testID={`report-reason-${item.id}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.reasonRow,
                    {
                      backgroundColor: active ? (isDark ? '#262932' : '#F1F5F9') : bg,
                      borderColor: active ? accentBg : borderColor,
                    },
                  ]}
                  onPress={() => setSelectedReason(item.id)}
                  activeOpacity={0.75}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.reasonLabel, { color: textColor }]}>{item.label}</Text>
                    <Text style={[styles.reasonDesc, { color: textMuted }]}>{item.desc}</Text>
                  </View>
                  <View
                    style={[
                      styles.radioOuter,
                      { borderColor: active ? accentBg : borderColor },
                    ]}
                  >
                    {active && <View style={[styles.radioInner, { backgroundColor: accentBg }]} />}
                  </View>
                </TouchableOpacity>
              );
            })}

            <Text style={[styles.sectionLabel, { color: textMuted, marginTop: 14 }]}>
              ADDITIONAL DETAILS (OPTIONAL)
            </Text>
            <TextInput
              testID="report-details-input"
              style={[styles.detailsInput, { backgroundColor: bg, borderColor, color: textColor }]}
              placeholder="Describe what happened so our moderation team can take action..."
              placeholderTextColor={textMuted}
              multiline
              value={details}
              onChangeText={setDetails}
            />

            {canBlockUser && (
              <TouchableOpacity
                testID="report-also-block-toggle"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: alsoBlock }}
                style={[styles.blockToggleRow, { backgroundColor: bg, borderColor }]}
                onPress={() => setAlsoBlock((prev) => !prev)}
                activeOpacity={0.75}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.blockToggleTitle, { color: textColor }]}>
                    Also block this user
                  </Text>
                  <Text style={[styles.blockToggleDesc, { color: textMuted }]}>
                    Hide all posts and prevent future messages between you two.
                  </Text>
                </View>
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: alsoBlock ? '#EF4444' : 'transparent',
                      borderColor: alsoBlock ? '#EF4444' : borderColor,
                    },
                  ]}
                >
                  {alsoBlock && <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>✓</Text>}
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Footer Submit */}
          <View style={[styles.footer, { borderTopColor: borderColor }]}>
            <TouchableOpacity
              testID="report-submit-btn"
              accessibilityRole="button"
              accessibilityLabel="Submit Safety Report"
              style={[styles.submitBtn, { backgroundColor: '#EF4444' }]}
              onPress={handleSubmit}
              activeOpacity={0.85}
            >
              <Text style={styles.submitBtnText}>Submit Report</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  reasonLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  reasonDesc: {
    fontSize: 11.5,
    marginTop: 2,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  detailsInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 72,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  blockToggleRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  blockToggleTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  blockToggleDesc: {
    fontSize: 11.5,
    marginTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
  },
  submitBtn: {
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
});
