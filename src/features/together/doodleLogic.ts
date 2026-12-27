export type DoodleColorToken = 'ink' | 'accent' | 'rose' | 'teal' | 'amber' | 'violet';

export type DoodlePoint = [number, number] | [number, number, number];

export interface DoodleStroke {
  color: DoodleColorToken;
  size: number;
  points: DoodlePoint[];
}

export const DOODLE_MAX_STROKES = 250;
export const DOODLE_MAX_POINTS_PER_STROKE = 500;
export const DOODLE_MAX_BYTES = 65536; // 64 KiB server cap
export const DOODLE_VIEWBOX_W = 360;
export const DOODLE_VIEWBOX_H = 300;

export const DOODLE_COLOR_TOKENS: ReadonlyArray<{
  token: DoodleColorToken;
  cssVar: string;
  labelEn: string;
  labelBn: string;
}> = [
  { token: 'ink', cssVar: 'var(--doodle-ink)', labelEn: 'Ink', labelBn: 'কালি' },
  { token: 'accent', cssVar: 'var(--doodle-accent)', labelEn: 'Gold', labelBn: 'সোনালি' },
  { token: 'rose', cssVar: 'var(--doodle-rose)', labelEn: 'Rose', labelBn: 'গোলাপি' },
  { token: 'teal', cssVar: 'var(--doodle-teal)', labelEn: 'Teal', labelBn: 'সবুজাভ' },
  { token: 'amber', cssVar: 'var(--doodle-amber)', labelEn: 'Amber', labelBn: 'অ্যাম্বার' },
  { token: 'violet', cssVar: 'var(--doodle-violet)', labelEn: 'Violet', labelBn: 'বেগুনি' },
];

export const DOODLE_COLOR_VAR_MAP: Readonly<Record<DoodleColorToken, string>> = Object.fromEntries(
  DOODLE_COLOR_TOKENS.map((item) => [item.token, item.cssVar])
) as Record<DoodleColorToken, string>;

export const DOODLE_BRUSH_SIZES: ReadonlyArray<{
  size: number;
  labelEn: string;
  labelBn: string;
}> = [
  { size: 3, labelEn: 'Fine', labelBn: 'সরু' },
  { size: 6, labelEn: 'Medium', labelBn: 'মাঝারি' },
  { size: 12, labelEn: 'Bold', labelBn: 'মোটা' },
];

export function isDoodleColorToken(val: unknown): val is DoodleColorToken {
  return (
    val === 'ink' ||
    val === 'accent' ||
    val === 'rose' ||
    val === 'teal' ||
    val === 'amber' ||
    val === 'violet'
  );
}

/** Round coordinates to 1 decimal place so stroke JSON stays compact inside the 64 KiB cap. */
export function compactPoint(x: number, y: number, pressure = 0.5): DoodlePoint {
  const rx = Math.round(Math.max(0, Math.min(DOODLE_VIEWBOX_W, x)) * 10) / 10;
  const ry = Math.round(Math.max(0, Math.min(DOODLE_VIEWBOX_H, y)) * 10) / 10;
  const rp = Math.round(Math.max(0.1, Math.min(1, pressure)) * 100) / 100;
  return [rx, ry, rp];
}

/** Measure UTF-8 byte size of serialized strokes JSON. */
export function measureDoodleBytes(strokes: ReadonlyArray<DoodleStroke>): number {
  const json = JSON.stringify(strokes);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
}

/** Convert polygon outline points returned by perfect-freehand into a smooth SVG path string. */
export function getSvgPathFromStroke(stroke: ReadonlyArray<number[]>): string {
  if (stroke.length === 0) return '';
  const d: Array<string | number> = [];
  const [firstX, firstY] = stroke[0];
  d.push('M', firstX.toFixed(1), firstY.toFixed(1), 'Q');
  for (let i = 0; i < stroke.length; i += 1) {
    const [x0, y0] = stroke[i];
    const [x1, y1] = stroke[(i + 1) % stroke.length];
    d.push(x0.toFixed(1), y0.toFixed(1), ((x0 + x1) / 2).toFixed(1), ((y0 + y1) / 2).toFixed(1));
  }
  d.push('Z');
  return d.join(' ');
}

/** Defensively parse stroke JSON read from public.couple_doodles. */
export function parseDoodleStrokes(raw: unknown): DoodleStroke[] {
  if (!Array.isArray(raw)) return [];
  const out: DoodleStroke[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isDoodleColorToken(obj.color)) continue;
    if (typeof obj.size !== 'number' || !Number.isFinite(obj.size) || obj.size < 1 || obj.size > 24) {
      continue;
    }
    if (!Array.isArray(obj.points) || obj.points.length === 0) continue;
    const pts: DoodlePoint[] = [];
    for (const pt of obj.points) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = pt[0];
      const y = pt[1];
      const p = typeof pt[2] === 'number' && Number.isFinite(pt[2]) ? pt[2] : 0.5;
      if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
        pts.push([x, y, p]);
      }
    }
    if (pts.length > 0) {
      out.push({ color: obj.color, size: obj.size, points: pts });
    }
    if (out.length >= DOODLE_MAX_STROKES) break;
  }
  return out;
}
