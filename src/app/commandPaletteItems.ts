import type { EnDictionary } from '../i18n/en';

type TranslationKey = keyof EnDictionary;

export type PaletteGroupId = 'tabs' | 'actions' | 'features' | 'us';

export type PaletteDestination =
  | { kind: 'tab'; tab: 'home' | 'chat' | 'play' | 'story' | 'us' }
  | { kind: 'story_subtab'; subTab: 'letters' | 'timeline' | 'reflections' | 'reviews' | 'agreements' }
  | { kind: 'quick_action'; action: 'check_in' | 'add_memory' | 'goodnight' | 'start_call' | 'start_game' | 'watch_together' }
  | { kind: 'screen'; screen: 'games' | 'search' | 'insights' | 'library' | 'care' };

export interface CommandPaletteItemDef {
  id: string;
  group: PaletteGroupId;
  labelKey: TranslationKey;
  /** Static bilingual EN and BN keywords so search works in either script. */
  keywords: ReadonlyArray<string>;
  destination: PaletteDestination;
}

/**
 * Static navigation index for the top-bar search palette.
 * Privacy rule: NEVER queries Supabase, Repair entries, or private drawer content.
 */
export const COMMAND_PALETTE_ITEMS: ReadonlyArray<CommandPaletteItemDef> = [
  // Primary tabs
  {
    id: 'tab-home',
    group: 'tabs',
    labelKey: 'nav.home',
    keywords: ['home', 'today', 'pulse', 'check in', 'anniversary', 'হোম', 'আজ', 'পালস'],
    destination: { kind: 'tab', tab: 'home' },
  },
  {
    id: 'tab-chat',
    group: 'tabs',
    labelKey: 'nav.chat',
    keywords: ['chat', 'messages', 'call', 'calls', 'voice', 'video', 'theme', 'চ্যাট', 'বার্তা', 'কল'],
    destination: { kind: 'tab', tab: 'chat' },
  },
  {
    id: 'tab-play',
    group: 'tabs',
    labelKey: 'nav.play',
    keywords: ['play', 'together', 'cards', 'doodle', 'wheel', 'compass', 'খেলুন', 'একসাথে', 'কার্ড', 'ডুডল'],
    destination: { kind: 'tab', tab: 'play' },
  },
  {
    id: 'tab-story',
    group: 'tabs',
    labelKey: 'nav.story',
    keywords: ['story', 'history', 'letters', 'timeline', 'rituals', 'গল্প', 'চিঠি', 'টাইমলাইন'],
    destination: { kind: 'tab', tab: 'story' },
  },
  {
    id: 'tab-us',
    group: 'tabs',
    labelKey: 'nav.us',
    keywords: ['us', 'settings', 'dates', 'profile', 'preferences', 'আমরা', 'সেটিংস', 'তারিখ'],
    destination: { kind: 'tab', tab: 'us' },
  },

  // Quick actions
  {
    id: 'action-check-in',
    group: 'actions',
    labelKey: 'quickActions.checkIn',
    keywords: ['check in', 'mood', 'energy', 'pulse', 'চেক ইন', 'মন', 'শক্তি'],
    destination: { kind: 'quick_action', action: 'check_in' },
  },
  {
    id: 'action-add-memory',
    group: 'actions',
    labelKey: 'quickActions.addMemory',
    keywords: ['add memory', 'memory', 'timeline', 'photo', 'স্মৃতি', 'যোগ করুন', 'টাইমলাইন'],
    destination: { kind: 'quick_action', action: 'add_memory' },
  },
  {
    id: 'action-goodnight',
    group: 'actions',
    labelKey: 'quickActions.goodnight',
    keywords: ['goodnight', 'night', 'note', 'sleep', 'শুভ রাত্রি', 'রাত', 'নোট'],
    destination: { kind: 'quick_action', action: 'goodnight' },
  },
  {
    id: 'action-start-call',
    group: 'actions',
    labelKey: 'quickActions.startCall',
    keywords: ['start call', 'voice call', 'video call', 'phone', 'কল শুরু', 'ভয়েস কল', 'ভিডিও কল'],
    destination: { kind: 'quick_action', action: 'start_call' },
  },
  {
    id: 'action-start-game',
    group: 'actions',
    labelKey: 'quickActions.startGame',
    keywords: ['start game', 'games', 'ludo', 'mind sync', 'গেম শুরু', 'গেম', 'লুডো'],
    destination: { kind: 'quick_action', action: 'start_game' },
  },
  {
    id: 'action-watch-together',
    group: 'actions',
    labelKey: 'quickActions.watchTogether',
    keywords: ['watch together', 'watch', 'youtube', 'video', 'movie', 'sync', 'একসাথে দেখুন', 'ভিডিও', 'ইউটিউব'],
    destination: { kind: 'quick_action', action: 'watch_together' },
  },

  // Features and sub-screens
  {
    id: 'feature-games',
    group: 'features',
    labelKey: 'palette.games',
    keywords: ['games', 'buried find', 'ransom ludo', 'our little empire', 'mind sync', 'গেম', 'খেলা'],
    destination: { kind: 'screen', screen: 'games' },
  },
  {
    id: 'feature-letters',
    group: 'features',
    labelKey: 'story.tab.letters',
    keywords: ['letters', 'time locked', 'future', 'চিঠি'],
    destination: { kind: 'story_subtab', subTab: 'letters' },
  },
  {
    id: 'feature-timeline',
    group: 'features',
    labelKey: 'story.tab.timeline',
    keywords: ['timeline', 'memories', 'moments', 'টাইমলাইন', 'স্মৃতি'],
    destination: { kind: 'story_subtab', subTab: 'timeline' },
  },
  {
    id: 'feature-reflections',
    group: 'features',
    labelKey: 'story.tab.reflections',
    keywords: ['reflections', 'weekly', 'rituals', 'প্রতিফলন', 'সাপ্তাহিক'],
    destination: { kind: 'story_subtab', subTab: 'reflections' },
  },
  {
    id: 'feature-reviews',
    group: 'features',
    labelKey: 'story.tab.reviews',
    keywords: ['reviews', 'monthly', 'পর্যালোচনা', 'মাসিক'],
    destination: { kind: 'story_subtab', subTab: 'reviews' },
  },
  {
    id: 'feature-agreements',
    group: 'features',
    labelKey: 'story.tab.agreements',
    keywords: ['agreements', 'promises', 'চুক্তি'],
    destination: { kind: 'story_subtab', subTab: 'agreements' },
  },

  // Us destinations (static navigation labels only)
  {
    id: 'us-care',
    group: 'us',
    labelKey: 'nav.care',
    keywords: ['care', 'cycle', 'phases', 'calendar', 'symptoms', 'যত্ন', 'চক্র', 'ক্যালেন্ডার'],
    destination: { kind: 'screen', screen: 'care' },
  },
  {
    id: 'us-archive-search',
    group: 'us',
    labelKey: 'palette.archiveSearch',
    keywords: ['search archive', 'search', 'find', 'ask archive', 'আর্কাইভ খুঁজুন', 'খুঁজুন'],
    destination: { kind: 'screen', screen: 'search' },
  },
  {
    id: 'us-insights',
    group: 'us',
    labelKey: 'palette.insights',
    keywords: ['insights', 'models', 'privacy', 'consent', 'ইনসাইটস', 'মডেল'],
    destination: { kind: 'screen', screen: 'insights' },
  },
  {
    id: 'us-library',
    group: 'us',
    labelKey: 'palette.library',
    keywords: ['library', 'guides', 'reading', 'help', 'লাইব্রেরি', 'গাইড'],
    destination: { kind: 'screen', screen: 'library' },
  },
  {
    id: 'us-security',
    group: 'us',
    labelKey: 'palette.security',
    keywords: ['security', 'keys', 'passphrase', 'encryption', 'private drawer', 'backup', 'নিরাপত্তা', 'ড্রয়ার', 'ব্যাকআপ', 'সেটিংস'],
    destination: { kind: 'tab', tab: 'us' },
  },
  {
    id: 'us-settings',
    group: 'us',
    labelKey: 'palette.settings',
    keywords: ['settings', 'theme', 'language', 'timezone', 'notifications', 'backup', 'সেটিংস', 'থিম', 'ভাষা', 'ব্যাকআপ'],
    destination: { kind: 'tab', tab: 'us' },
  },
];

export const PALETTE_GROUP_ORDER: ReadonlyArray<{
  id: PaletteGroupId;
  labelKey: TranslationKey;
}> = [
  { id: 'tabs', labelKey: 'palette.group.tabs' },
  { id: 'actions', labelKey: 'palette.group.actions' },
  { id: 'features', labelKey: 'palette.group.features' },
  { id: 'us', labelKey: 'palette.group.us' },
];
