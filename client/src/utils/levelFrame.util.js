const FRAME_TIERS = {
  1: {
    level: 1,
    tier: 'SLATE',
    label: 'Explorer Slate Ring',
    borderColor: '#94A3B8',
    outerRingColor: 'rgba(148, 163, 184, 0.28)',
    badgeBg: '#475569',
    badgeText: '#FFFFFF',
    ringWidth: 2,
    hasCrown: false,
  },
  2: {
    level: 2,
    tier: 'EMERALD',
    label: 'Pathfinder Emerald Ring',
    borderColor: '#10B981',
    outerRingColor: 'rgba(16, 185, 129, 0.26)',
    badgeBg: '#059669',
    badgeText: '#FFFFFF',
    ringWidth: 2.5,
    hasCrown: false,
  },
  3: {
    level: 3,
    tier: 'SAPPHIRE',
    label: 'Curator Sapphire Frame',
    borderColor: '#3B82F6',
    outerRingColor: 'rgba(59, 130, 246, 0.28)',
    badgeBg: '#1D4ED8',
    badgeText: '#FFFFFF',
    ringWidth: 3,
    hasCrown: false,
  },
  4: {
    level: 4,
    tier: 'GOLD',
    label: 'Royal Gold Frame',
    borderColor: '#F59E0B',
    outerRingColor: 'rgba(245, 158, 11, 0.30)',
    badgeBg: '#B45309',
    badgeText: '#FFFFFF',
    ringWidth: 3,
    hasCrown: false,
  },
  5: {
    level: 5,
    tier: 'LEGEND',
    label: 'Obsidian Crown Gold Frame',
    borderColor: '#D97706',
    outerRingColor: 'rgba(251, 191, 36, 0.36)',
    badgeBg: '#0E1B2C',
    badgeText: '#FBBF24',
    ringWidth: 3.5,
    hasCrown: true,
  },
};

export function getLevelFrameSpec(level = 1, serverFrame = null) {
  const numericLevel = Math.min(5, Math.max(1, Number(level) || 1));
  const base = FRAME_TIERS[numericLevel] || FRAME_TIERS[1];
  if (serverFrame && typeof serverFrame === 'object') {
    return {
      ...base,
      tier: serverFrame.tier || base.tier,
      label: serverFrame.label || base.label,
      borderColor: serverFrame.borderColor || base.borderColor,
      hasCrown:
        typeof serverFrame.hasCrown === 'boolean' ? serverFrame.hasCrown : base.hasCrown,
    };
  }
  return base;
}

export default FRAME_TIERS;
