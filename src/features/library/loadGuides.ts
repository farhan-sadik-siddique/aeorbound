import type { Language } from '../../i18n';
import type { GlossaryEntry, GuideDocument } from './types';

/**
 * Lazily loads language-specific guides via dynamic import() so neither the
 * 12 English guides nor the 12 Bengali guides enter the main index.js chunk.
 */
export async function loadGuidesForLanguage(language: Language): Promise<GuideDocument[]> {
  if (language === 'bn') {
    const mod = await import('../../content/guides/bn');
    return [...mod.BN_GUIDES];
  }
  const mod = await import('../../content/guides/en');
  return [...mod.EN_GUIDES];
}

export async function loadBengaliGlossary(): Promise<GlossaryEntry[]> {
  const mod = await import('../../content/glossary.bn.json');
  return [...(mod.default as GlossaryEntry[])];
}
