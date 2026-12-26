import { supabase } from './supabase';

export type ResolvedTheme = 'nocturne' | 'vellum' | 'verdigris' | 'ember';
export type ThemePreference = ResolvedTheme | 'system';

export const THEME_STORAGE_KEY = 'aeorbound_theme';
export const GRAIN_STORAGE_KEY = 'aeorbound_paper_grain';

export const ALL_RESOLVED_THEMES: ReadonlyArray<ResolvedTheme> = [
  'nocturne',
  'vellum',
  'verdigris',
  'ember',
];

export const ALL_THEME_PREFERENCES: ReadonlyArray<ThemePreference> = [
  'nocturne',
  'vellum',
  'verdigris',
  'ember',
  'system',
];

export function normalizeThemePreference(value: string | null | undefined): ThemePreference {
  if (
    value === 'nocturne' ||
    value === 'vellum' ||
    value === 'verdigris' ||
    value === 'ember' ||
    value === 'system'
  ) {
    return value;
  }
  return 'nocturne';
}

export function prefersDarkScheme(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function resolveTheme(pref: ThemePreference, osPrefersDark: boolean): ResolvedTheme {
  if (pref === 'system') {
    return osPrefersDark ? 'nocturne' : 'vellum';
  }
  return pref;
}

export function readStoredThemePrefs(): { theme: ThemePreference; paperGrain: boolean } {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return { theme: 'nocturne', paperGrain: false };
    return {
      theme: normalizeThemePreference(storage.getItem(THEME_STORAGE_KEY)),
      paperGrain: storage.getItem(GRAIN_STORAGE_KEY) === 'on',
    };
  } catch {
    return { theme: 'nocturne', paperGrain: false };
  }
}

export function storeThemePrefsLocally(theme: ThemePreference, paperGrain: boolean): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    storage.setItem(THEME_STORAGE_KEY, theme);
    storage.setItem(GRAIN_STORAGE_KEY, paperGrain ? 'on' : 'off');
  } catch {
    // Restricted storage mode: keep working in memory.
  }
}

/**
 * Applies the resolved theme and optional paper grain on the root element,
 * then syncs <meta name="theme-color"> from the computed --page token so no
 * raw hex values are duplicated in TypeScript.
 */
export function applyThemeToDocument(pref: ThemePreference, paperGrain: boolean): ResolvedTheme {
  const resolved = resolveTheme(pref, prefersDarkScheme());
  if (typeof document === 'undefined') return resolved;

  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-grain', paperGrain ? 'on' : 'off');

  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && typeof getComputedStyle === 'function') {
      const pageColor = getComputedStyle(root).getPropertyValue('--page').trim();
      if (pageColor) {
        meta.setAttribute('content', pageColor);
      }
    }
  } catch {
    // Ignore environments without computed style support.
  }

  return resolved;
}

export function watchSystemTheme(onChange: () => void): () => void {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => {};
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  } catch {
    return () => {};
  }
}

export async function saveThemePreferences(
  userId: string,
  prefs: { theme: ThemePreference; paper_grain: boolean }
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('profiles')
    .update({
      theme: prefs.theme,
      paper_grain: prefs.paper_grain,
    })
    .eq('id', userId);

  return { error: error?.message ?? null };
}
