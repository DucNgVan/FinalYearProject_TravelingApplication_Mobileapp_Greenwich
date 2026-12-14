export const EXACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeSearchText(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0110\u0111]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatVND(amount: number | string | null | undefined): string {
  const num = Math.round(Number(amount || 0));
  if (!Number.isFinite(num)) return '0 ₫';
  return `${num.toLocaleString('en-US')} ₫`;
}

export function getInitials(name = 'U'): string {
  const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_PALETTE = ['#0E1B2C', '#0284C7', '#059669', '#7C3AED', '#D97706', '#DC2626'];

export function colorForUser(seed = ''): string {
  let hash = 0;
  const s = String(seed || 'u');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export interface LevelFrameSpec {
  tier: string;
  label: string;
  color: string;
  ringBg: string;
}

export function getLevelFrameSpec(level = 1, override?: Partial<LevelFrameSpec> | null): LevelFrameSpec {
  const lv = Number(level) || 1;
  let base: LevelFrameSpec;
  if (lv >= 5) {
    base = { tier: 'DIAMOND', label: 'Master Nomad', color: '#8B5CF6', ringBg: 'rgba(139,92,246,0.16)' };
  } else if (lv === 4) {
    base = { tier: 'GOLD', label: 'Trailblazer', color: '#F59E0B', ringBg: 'rgba(245,158,11,0.16)' };
  } else if (lv === 3) {
    base = { tier: 'EMERALD', label: 'Pathfinder', color: '#10B981', ringBg: 'rgba(16,185,129,0.16)' };
  } else if (lv === 2) {
    base = { tier: 'SKY', label: 'Wayfarer', color: '#0284C7', ringBg: 'rgba(2,132,199,0.16)' };
  } else {
    base = { tier: 'SLATE', label: 'Explorer', color: '#64748B', ringBg: 'rgba(100,116,139,0.16)' };
  }
  return { ...base, ...(override || {}) };
}
