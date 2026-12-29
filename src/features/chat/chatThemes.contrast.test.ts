import fs from 'node:fs';
import path from 'node:path';
import { formatHex, interpolate, wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';

const APP_THEMES = ['nocturne', 'vellum', 'verdigris', 'ember'] as const;
const CHAT_THEMES = ['midnight', 'rose', 'emerald', 'ocean', 'plum', 'espresso'] as const;

type ThemeTokens = {
  page: string;
  surface: string;
  raised: string;
  fg: string;
  muted: string;
  accent: string;
  accentAlt: string;
  line: string;
  onAccent: string;
  statusOnline: string;
  statusDanger: string;
};

function mixSrgb(colorA: string, weightA: number, colorB: string): string {
  const out = formatHex(interpolate([colorB, colorA], 'rgb')(weightA));
  if (!out) {
    throw new Error(`Failed to mix ${colorA} (${weightA}) with ${colorB}`);
  }
  return out;
}

function readAppThemeTokens(css: string, theme: (typeof APP_THEMES)[number]): ThemeTokens {
  const match = css.match(new RegExp(`:root\\[data-theme='${theme}'\\][^{]*\\{([^}]*)\\}`));
  if (!match) {
    throw new Error(`Missing :root[data-theme='${theme}'] block`);
  }
  const block = match[1];
  const grab = (name: string): string => {
    const m = block.match(new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`));
    if (!m) throw new Error(`Missing --${name} in ${theme}`);
    return m[1].toUpperCase();
  };
  return {
    page: grab('page'),
    surface: grab('surface'),
    raised: grab('raised'),
    fg: grab('fg'),
    muted: grab('muted'),
    accent: grab('accent'),
    accentAlt: grab('accent-alt'),
    line: grab('line'),
    onAccent: grab('on-accent'),
    statusOnline: grab('status-online'),
    statusDanger: grab('status-danger'),
  };
}

function resolveChatPalette(t: ThemeTokens, chatTheme: (typeof CHAT_THEMES)[number]) {
  const sentMeta = mixSrgb(t.fg, 0.84, t.muted);
  switch (chatTheme) {
    case 'midnight':
      return {
        canvas: t.page,
        recv: t.surface,
        sent: mixSrgb(t.accent, 0.16, t.raised),
        sentMeta,
      };
    case 'rose':
      return {
        canvas: mixSrgb(t.accentAlt, 0.10, t.page),
        recv: mixSrgb(t.accentAlt, 0.14, t.surface),
        sent: mixSrgb(t.accentAlt, 0.34, t.surface),
        sentMeta,
      };
    case 'emerald':
      return {
        canvas: mixSrgb(t.statusOnline, 0.06, t.page),
        recv: mixSrgb(t.statusOnline, 0.10, t.surface),
        sent: mixSrgb(t.statusOnline, 0.16, t.raised),
        sentMeta,
      };
    case 'ocean':
      return {
        canvas: mixSrgb(t.line, 0.22, t.page),
        recv: mixSrgb(t.line, 0.28, t.surface),
        sent: mixSrgb(t.accent, 0.12, mixSrgb(t.line, 0.38, t.raised)),
        sentMeta,
      };
    case 'plum':
      return {
        canvas: mixSrgb(t.accentAlt, 0.07, mixSrgb(t.line, 0.18, t.page)),
        recv: mixSrgb(t.accentAlt, 0.10, mixSrgb(t.line, 0.22, t.surface)),
        sent: mixSrgb(t.accentAlt, 0.26, t.raised),
        sentMeta,
      };
    case 'espresso':
      return {
        canvas: mixSrgb(t.accent, 0.05, t.page),
        recv: mixSrgb(t.accent, 0.09, t.surface),
        sent: mixSrgb(t.accent, 0.22, t.raised),
        sentMeta,
      };
  }
}

describe('Unified chat theme contrast audit (culori dev-only)', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('keeps all 6 chat themes mapped to semantic tokens with zero raw hex literals', () => {
    for (const chatTheme of CHAT_THEMES) {
      const m = css.match(new RegExp(`:root \\.chat-theme-${chatTheme}\\s*\\{([^}]*)\\}`));
      expect(m, `Missing .chat-theme-${chatTheme} block`).not.toBeNull();
      expect(m![1]).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    }
  });

  it('meets WCAG 2.1 AA (4.5:1) across all 24 app x chat theme combinations', () => {
    const failures: string[] = [];
    for (const appTheme of APP_THEMES) {
      const base = readAppThemeTokens(css, appTheme);
      for (const chatTheme of CHAT_THEMES) {
        const pal = resolveChatPalette(base, chatTheme);
        const checks: Array<[string, string, string]> = [
          ['fg/canvas', base.fg, pal.canvas],
          ['fg/recv', base.fg, pal.recv],
          ['fg/sent', base.fg, pal.sent],
          ['muted/canvas', base.muted, pal.canvas],
          ['muted/recv', base.muted, pal.recv],
          ['accent/canvas', base.accent, pal.canvas],
          ['on-accent/accent', base.onAccent, base.accent],
          ['sent-meta/sent', pal.sentMeta, pal.sent],
        ];
        for (const [label, fg, bg] of checks) {
          const ratio = wcagContrast(fg, bg);
          if (ratio < 4.5) {
            failures.push(`${appTheme}/${chatTheme} ${label}: ${ratio.toFixed(2)}:1`);
          }
        }
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
