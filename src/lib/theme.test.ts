import { describe, expect, it } from 'vitest';
import {
  ALL_RESOLVED_THEMES,
  ALL_THEME_PREFERENCES,
  normalizeThemePreference,
  resolveTheme,
} from './theme';

describe('theme helpers', () => {
  it('supports all four resolved themes plus system match', () => {
    expect(ALL_RESOLVED_THEMES).toEqual(['nocturne', 'vellum', 'verdigris', 'ember']);
    expect(ALL_THEME_PREFERENCES).toEqual(['nocturne', 'vellum', 'verdigris', 'ember', 'system']);
  });

  it('normalizes unknown theme values safely to nocturne', () => {
    expect(normalizeThemePreference('vellum')).toBe('vellum');
    expect(normalizeThemePreference('system')).toBe('system');
    expect(normalizeThemePreference('neon')).toBe('nocturne');
    expect(normalizeThemePreference(null)).toBe('nocturne');
    expect(normalizeThemePreference(undefined)).toBe('nocturne');
  });

  it('resolves system theme to nocturne in dark mode and vellum in light mode', () => {
    expect(resolveTheme('system', true)).toBe('nocturne');
    expect(resolveTheme('system', false)).toBe('vellum');
    expect(resolveTheme('verdigris', false)).toBe('verdigris');
    expect(resolveTheme('ember', true)).toBe('ember');
  });
});
