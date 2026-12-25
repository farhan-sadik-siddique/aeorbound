import type { TranslationStatus } from '../../i18n';

export interface GuideSource {
  label: string;
  url: string;
  publisher: string;
}

export interface GuideFrontmatter {
  id: string;
  title: string;
  summary: string;
  last_reviewed: string;
  reviewed_by_clinician: false;
  translation_status: TranslationStatus;
  sources: ReadonlyArray<GuideSource>;
}

export interface GuideDocument extends GuideFrontmatter {
  what_this_is_not: string;
  body: string;
}

export interface GlossaryEntry {
  en: string;
  bn: string;
  note: string;
}
