import type { Language } from '../../i18n';

export type SpinnerPackId = 'dinner' | 'movie' | 'weekend' | 'dares';

export interface LocalizedLabel {
  en: string;
  bn: string;
}

export interface SpinnerPresetPack {
  id: SpinnerPackId;
  label: LocalizedLabel;
  items: ReadonlyArray<LocalizedLabel>;
}

/**
 * Lazy-loaded bilingual preset packs for the SVG Date-Night / Tie-Breaker Wheel.
 * Kept outside en.ts/bn.ts so the main entry bundle stays safely below 200 KiB.
 */
export const SPINNER_PRESET_PACKS: ReadonlyArray<SpinnerPresetPack> = [
  {
    id: 'dinner',
    label: { en: 'Dinner Ideas', bn: 'রাতের খাবার' },
    items: [
      { en: 'Homemade pasta', bn: 'ঘরের পাস্তা' },
      { en: 'Street food walk', bn: 'স্ট্রিট ফুড হাঁটা' },
      { en: 'Thai curry night', bn: 'থাই কারি রাত' },
      { en: 'Wood-fired pizza', bn: 'পিৎজা নাইট' },
      { en: 'Cozy soup & toast', bn: 'স্যুপ ও টোস্ট' },
      { en: 'Try a new cafe', bn: 'নতুন ক্যাফে' },
    ],
  },
  {
    id: 'movie',
    label: { en: 'Movie Night', bn: 'সিনেমার রাত' },
    items: [
      { en: 'Classic rom-com', bn: 'ক্লাসিক রোম-কম' },
      { en: 'Mystery thriller', bn: 'রহস্য থ্রিলার' },
      { en: 'Animated favorite', bn: 'অ্যানিমেশন ছবি' },
      { en: 'Feel-good indie', bn: 'হালকা ইন্ডি ছবি' },
      { en: 'Documentary pick', bn: 'ডকুমেন্টারি' },
      { en: 'Rewatch our fave', bn: 'প্রিয় ছবি আবার' },
    ],
  },
  {
    id: 'weekend',
    label: { en: 'Weekend Plan', bn: 'সপ্তাহান্তের প্ল্যান' },
    items: [
      { en: 'Morning bookshop', bn: 'সকালের বইঘর' },
      { en: 'Sunset rooftop tea', bn: 'ছাদে সন্ধ্যার চা' },
      { en: 'Lazy brunch date', bn: 'আরামের ব্রাঞ্চ' },
      { en: 'Botanical walk', bn: 'বাগানে হাঁটা' },
      { en: 'Bake together', bn: 'একসাথে বেকিং' },
      { en: 'Photo stroll', bn: 'ছবি তোলার হাঁটা' },
    ],
  },
  {
    id: 'dares',
    label: { en: 'Sweet Dares', bn: 'মিষ্টি ডেয়ার' },
    items: [
      { en: 'Make tea tonight', bn: 'আজ চা বানানো' },
      { en: 'Three-word praise', bn: 'তিন শব্দের প্রশংসা' },
      { en: 'Pick our next song', bn: 'পরের গান বাছাই' },
      { en: 'Phone-free walk', bn: 'ফোন ছাড়া হাঁটা' },
      { en: 'Five-min massage', bn: 'পাঁচ মিনিট মালিশ' },
      { en: 'Slow dance break', bn: 'একটি গানের নাচ' },
    ],
  },
];

export const SPINNER_COPY = {
  title: { en: 'Date-Night Wheel', bn: 'ডেট-নাইট হুইল' },
  subtitle: {
    en: 'Pick a pack or edit your own slices, then spin to break the tie.',
    bn: 'একটি প্যাক বাছুন বা নিজের অপশন যোগ করে চাকা ঘোরান।',
  },
  closeAria: { en: 'Close wheel', bn: 'চাকা বন্ধ করুন' },
  spinButton: { en: 'Spin the wheel', bn: 'চাকা ঘোরান' },
  spinning: { en: 'Spinning...', bn: 'ঘুরছে...' },
  resultLabel: { en: 'Selected pick', bn: 'নির্বাচিত ফলাফল' },
  spinAgain: { en: 'Spin again', bn: 'আবার ঘোরান' },
  removeWinner: { en: 'Remove & respin', bn: 'বাদ দিয়ে ঘোরান' },
  done: { en: 'Done', bn: 'হয়েছে' },
  addPlaceholder: { en: 'Add a custom slice', bn: 'নতুন অপশন লিখুন' },
  addButton: { en: 'Add', bn: 'যোগ' },
  sliceCountHint: {
    en: '{count}/{max} slices',
    bn: '{count}/{max} টি অপশন',
  },
  minSlicesHint: {
    en: 'Keep at least 2 slices to spin.',
    bn: 'ঘোরানোর জন্য কমপক্ষে ২টি অপশন রাখুন।',
  },
  removeSliceAria: {
    en: 'Remove {label}',
    bn: '{label} বাদ দিন',
  },
  soundMuteAria: { en: 'Mute wheel sound', bn: 'চাকার শব্দ বন্ধ করুন' },
  soundUnmuteAria: { en: 'Unmute wheel sound', bn: 'চাকার শব্দ চালু করুন' },
} as const satisfies Record<string, LocalizedLabel>;

export function pickSpinnerText(
  entry: LocalizedLabel,
  language: Language,
  params?: Record<string, string | number>
): string {
  const raw = language === 'bn' ? entry.bn : entry.en;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match
  );
}
