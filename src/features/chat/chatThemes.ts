export type ChatThemeId =
  | 'midnight'
  | 'rose'
  | 'emerald'
  | 'ocean'
  | 'plum'
  | 'espresso';

export const CHAT_THEME_STORAGE_KEY = 'aeorbound_chat_theme';

export interface ChatThemeMeta {
  id: ChatThemeId;
  className: string;
  labelKey:
    | 'chat.themeMidnight'
    | 'chat.themeRose'
    | 'chat.themeEmerald'
    | 'chat.themeOcean'
    | 'chat.themePlum'
    | 'chat.themeEspresso';
}

export const CHAT_THEMES: ReadonlyArray<ChatThemeMeta> = [
  { id: 'midnight', className: 'chat-theme-midnight', labelKey: 'chat.themeMidnight' },
  { id: 'rose', className: 'chat-theme-rose', labelKey: 'chat.themeRose' },
  { id: 'emerald', className: 'chat-theme-emerald', labelKey: 'chat.themeEmerald' },
  { id: 'ocean', className: 'chat-theme-ocean', labelKey: 'chat.themeOcean' },
  { id: 'plum', className: 'chat-theme-plum', labelKey: 'chat.themePlum' },
  { id: 'espresso', className: 'chat-theme-espresso', labelKey: 'chat.themeEspresso' },
];

export function normalizeChatTheme(value: string | null | undefined): ChatThemeId {
  switch (value) {
    case 'midnight':
    case 'rose':
    case 'emerald':
    case 'ocean':
    case 'plum':
    case 'espresso':
      return value;
    default:
      return 'midnight';
  }
}

export function readStoredChatTheme(): ChatThemeId {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return 'midnight';
    return normalizeChatTheme(storage.getItem(CHAT_THEME_STORAGE_KEY));
  } catch {
    return 'midnight';
  }
}

export function storeChatTheme(theme: ChatThemeId): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    storage.setItem(CHAT_THEME_STORAGE_KEY, theme);
  } catch {
    // Restricted storage mode: keep working in memory.
  }
}

export function getChatThemeClass(theme: ChatThemeId): string {
  const found = CHAT_THEMES.find((item) => item.id === theme);
  return found ? found.className : 'chat-theme-midnight';
}
