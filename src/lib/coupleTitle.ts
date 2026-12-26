const LEGACY_DEFAULT_TITLE = 'Our Little Vault';
export const DEFAULT_SPACE_TITLE = 'Aeorbound';

/**
 * Displays "Aeorbound" whenever a couple still has the legacy default title
 * stored in the database, without mutating any stored rows.
 */
export function displayCoupleTitle(storedTitle?: string | null): string {
  const trimmed = storedTitle?.trim();
  if (!trimmed || trimmed === LEGACY_DEFAULT_TITLE) {
    return DEFAULT_SPACE_TITLE;
  }
  return trimmed;
}
