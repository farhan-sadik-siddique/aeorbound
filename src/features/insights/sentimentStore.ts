/**
 * Local-only IndexedDB store for own-text Bangla sentiment tone scores.
 *
 * Privacy invariants:
 * - Scores stay strictly on this device in IndexedDB.
 * - Never written to Supabase, never included in shared exports, never shown to partner.
 * - Never used to label a person; displayed only as an aggregate writing-tone trend
 *   with an uncertainty range.
 */

export interface LocalToneScore {
  key: string; // `${ownerId}:${sourceTable}:${sourceId}`
  ownerId: string;
  dateIso: string; // YYYY-MM-DD
  positive: number;
  neutral: number;
  negative: number;
  valence: number; // positive - negative in [-1, 1]
  modelId: string;
  scoredAtIso: string;
}

export interface ToneTrendSummary {
  count: number;
  meanValence: number;
  ciLow: number;
  ciHigh: number;
  sharePositive: number;
  shareNeutral: number;
  shareNegative: number;
  directionLabel: 'more positive lately' | 'steady' | 'heavier lately' | 'unclear';
}

const DB_NAME = 'aeorbound_tone_scores_v1';
const DB_VERSION = 1;
const STORE_NAME = 'scores';

function openToneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local tone store.'));
  });
}

export async function readLocalToneScores(ownerId: string): Promise<LocalToneScore[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openToneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = (req.result as LocalToneScore[]) ?? [];
      resolve(all.filter((r) => r.ownerId === ownerId));
    };
    req.onerror = () => reject(req.error ?? new Error('Could not read local tone scores.'));
  });
}

export async function writeLocalToneScores(
  ownerId: string,
  scores: ReadonlyArray<LocalToneScore>
): Promise<void> {
  if (typeof indexedDB === 'undefined' || scores.length === 0) return;
  const ownOnly = scores.filter((s) => s.ownerId === ownerId);
  if (ownOnly.length === 0) return;
  const db = await openToneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const row of ownOnly) store.put(row);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save local tone scores.'));
  });
}

export async function clearLocalToneScores(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openToneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear local tone scores.'));
  });
}

export function summarizeToneTrend(scores: ReadonlyArray<LocalToneScore>): ToneTrendSummary {
  const n = scores.length;
  if (n === 0) {
    return {
      count: 0,
      meanValence: 0,
      ciLow: 0,
      ciHigh: 0,
      sharePositive: 0,
      shareNeutral: 0,
      shareNegative: 0,
      directionLabel: 'unclear',
    };
  }

  const meanValence = scores.reduce((sum, s) => sum + s.valence, 0) / n;
  const variance =
    n > 1 ? scores.reduce((sum, s) => sum + (s.valence - meanValence) ** 2, 0) / (n - 1) : 0.25;
  const se = Math.sqrt(variance / n);
  const ciLow = Math.max(-1, meanValence - 1.96 * se);
  const ciHigh = Math.min(1, meanValence + 1.96 * se);

  const sharePositive = scores.reduce((sum, s) => sum + s.positive, 0) / n;
  const shareNeutral = scores.reduce((sum, s) => sum + s.neutral, 0) / n;
  const shareNegative = scores.reduce((sum, s) => sum + s.negative, 0) / n;

  let directionLabel: ToneTrendSummary['directionLabel'] = 'steady';
  if (n < 5 || (ciLow < 0 && ciHigh > 0)) {
    directionLabel = n < 5 ? 'unclear' : 'steady';
  } else if (ciLow > 0.1) {
    directionLabel = 'more positive lately';
  } else if (ciHigh < -0.1) {
    directionLabel = 'heavier lately';
  }

  return {
    count: n,
    meanValence,
    ciLow,
    ciHigh,
    sharePositive,
    shareNeutral,
    shareNegative,
    directionLabel,
  };
}
