import { create } from 'zustand';

type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'nomadix_web_theme_v1';

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

function applyDomTheme(mode: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore
  }
}

interface ThemeState {
  mode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const initialMode = readInitialTheme();
applyDomTheme(initialMode);

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: initialMode,
  setThemeMode: (mode) => {
    applyDomTheme(mode);
    set({ mode });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    applyDomTheme(next);
    set({ mode: next });
  },
}));
