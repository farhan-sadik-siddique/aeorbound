import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import { Check, Eraser, PenTool, RefreshCw, Send, Undo2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n';
import type { Json } from '../../types/database';
import type { Profile } from '../../types';
import {
  compactPoint,
  DOODLE_BRUSH_SIZES,
  DOODLE_COLOR_TOKENS,
  DOODLE_COLOR_VAR_MAP,
  DOODLE_MAX_BYTES,
  DOODLE_MAX_POINTS_PER_STROKE,
  DOODLE_MAX_STROKES,
  DOODLE_VIEWBOX_H,
  DOODLE_VIEWBOX_W,
  getSvgPathFromStroke,
  measureDoodleBytes,
  parseDoodleStrokes,
  type DoodleColorToken,
  type DoodlePoint,
  type DoodleStroke,
} from './doodleLogic';
import './doodle.css';

interface DoodleCanvasViewProps {
  coupleId: string;
  me: Profile;
  partner: Profile | null;
}

const DOODLE_COPY = {
  title: { en: 'Shared Doodle Pad', bn: 'যৌথ ডুডল প্যাড' },
  subtitle: {
    en: 'Sketch a small note with smooth ink and send it to your partner.',
    bn: 'মসৃণ কালিতে একটি ছোট্ট ছবি এঁকে সঙ্গীর কাছে পাঠিয়ে দিন।',
  },
  needPartner: { en: 'Pair with a partner to share doodles together.', bn: 'ডুডল ভাগ করতে সঙ্গীর সাথে যুক্ত হোন।' },
  undo: { en: 'Undo', bn: 'আগের ধাপ' },
  clear: { en: 'Clear', bn: 'মুছুন' },
  save: { en: 'Send doodle', bn: 'ডুডল পাঠান' },
  saving: { en: 'Saving...', bn: 'সংরক্ষণ হচ্ছে...' },
  saved: { en: 'Sent', bn: 'পাঠানো হয়েছে' },
  refreshAria: { en: 'Refresh shared doodle', bn: 'ডুডল রিফ্রেশ করুন' },
  canvasAria: { en: 'Shared freehand drawing canvas', bn: 'যৌথ আঁকার ক্যানভাস' },
  brushLabel: { en: 'Brush', bn: 'কলম' },
  colorLabel: { en: 'Ink', bn: 'কালি' },
  lastUpdated: { en: 'Last updated by {name}', bn: 'সর্বশেষ আপডেট: {name}' },
  youLabel: { en: 'you', bn: 'আপনি' },
  emptyHint: { en: 'Draw anywhere on the dotted pad.', bn: 'ডট দেওয়া প্যাডে যেকোনো জায়গায় আঁকুন।' },
  limitReached: {
    en: 'Canvas storage limit reached. Undo a stroke or clear to draw more.',
    bn: 'ক্যানভাসের ধারণক্ষমতা পূর্ণ হয়েছে। আরও আঁকতে একটি স্ট্রোক মুছুন বা ক্লিয়ার করুন।',
  },
  dirtyNotice: { en: 'Unsaved changes', bn: 'অসংরক্ষিত পরিবর্তন' },
} as const;

function strokeToPath(stroke: DoodleStroke): string {
  const outline = getStroke(stroke.points as number[][], {
    size: stroke.size,
    thinning: 0.45,
    smoothing: 0.55,
    streamline: 0.5,
  });
  return getSvgPathFromStroke(outline);
}

export function DoodleCanvasView({ coupleId, me, partner }: DoodleCanvasViewProps) {
  const { language } = useI18n();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drawingRef = useRef(false);

  const [strokes, setStrokes] = useState<DoodleStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<DoodleStroke | null>(null);
  const [color, setColor] = useState<DoodleColorToken>('accent');
  const [brushSize, setBrushSize] = useState<number>(6);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const copy = (entry: { en: string; bn: string }, params?: Record<string, string | number>) => {
    let text = entry[language] ?? entry.en;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  };

  const loadDoodle = useCallback(async () => {
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('couple_doodles')
      .select('strokes, updated_by, updated_at')
      .eq('couple_id', coupleId)
      .maybeSingle();
    setLoading(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    if (data) {
      setStrokes(parseDoodleStrokes(data.strokes));
      setUpdatedBy(data.updated_by);
      setUpdatedAt(data.updated_at);
    } else {
      setStrokes([]);
      setUpdatedBy(null);
      setUpdatedAt(null);
    }
    setDirty(false);
  }, [coupleId]);

  useEffect(() => {
    void loadDoodle();
  }, [loadDoodle]);

  const byteCount = useMemo(
    () => measureDoodleBytes(activeStroke ? [...strokes, activeStroke] : strokes),
    [activeStroke, strokes]
  );
  const bytePct = Math.min(100, Math.round((byteCount / DOODLE_MAX_BYTES) * 100));
  const atLimit = strokes.length >= DOODLE_MAX_STROKES || byteCount >= DOODLE_MAX_BYTES - 256;

  function toSvgPoint(clientX: number, clientY: number, pressure: number): DoodlePoint | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * DOODLE_VIEWBOX_W;
    const y = ((clientY - rect.top) / rect.height) * DOODLE_VIEWBOX_H;
    return compactPoint(x, y, pressure || 0.5);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!partner) return;
    if (atLimit) {
      setErrorMsg(copy(DOODLE_COPY.limitReached));
      return;
    }
    const pt = toSvgPoint(e.clientX, e.clientY, e.pressure);
    if (!pt) return;
    setErrorMsg(null);
    drawingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setActiveStroke({ color, size: brushSize, points: [pt] });
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!drawingRef.current) return;
    const pt = toSvgPoint(e.clientX, e.clientY, e.pressure);
    if (!pt) return;
    setActiveStroke((prev) => {
      if (!prev) return prev;
      if (prev.points.length >= DOODLE_MAX_POINTS_PER_STROKE) return prev;
      const last = prev.points[prev.points.length - 1];
      const dist = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
      if (dist < 1.6) return prev;
      return { ...prev, points: [...prev.points, pt] };
    });
  }

  function commitActiveStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setActiveStroke((prev) => {
      if (prev && prev.points.length > 0) {
        const nextList = [...strokes, prev];
        if (nextList.length <= DOODLE_MAX_STROKES && measureDoodleBytes(nextList) <= DOODLE_MAX_BYTES) {
          setStrokes(nextList);
          setDirty(true);
        } else {
          setErrorMsg(copy(DOODLE_COPY.limitReached));
        }
      }
      return null;
    });
  }

  function handleUndo() {
    if (strokes.length === 0) return;
    setStrokes((prev) => prev.slice(0, -1));
    setDirty(true);
    setErrorMsg(null);
  }

  async function handleSave() {
    if (!partner || saving) return;
    setSaving(true);
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('save_couple_doodle', {
      p_strokes: strokes as unknown as Json,
    });
    setSaving(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    if (data) {
      setStrokes(parseDoodleStrokes(data.strokes));
      setUpdatedBy(data.updated_by);
      setUpdatedAt(data.updated_at);
      setDirty(false);
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1800);
    }
  }

  async function handleClear() {
    if (!partner || saving) return;
    setSaving(true);
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('clear_couple_doodle');
    setSaving(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setStrokes([]);
    setActiveStroke(null);
    if (data) {
      setUpdatedBy(data.updated_by);
      setUpdatedAt(data.updated_at);
    }
    setDirty(false);
  }

  const authorLabel =
    updatedBy === me.id
      ? copy(DOODLE_COPY.youLabel)
      : partner?.display_name || '';

  return (
    <div className="doodle-theme space-y-4">
      <div className="surface-card rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h3 className="font-display text-2xl font-semibold text-fg flex items-center gap-2 break-words">
              <PenTool className="w-5 h-5 text-accent shrink-0" />
              <span>{copy(DOODLE_COPY.title)}</span>
            </h3>
            <p className="text-xs text-muted break-words">{copy(DOODLE_COPY.subtitle)}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadDoodle()}
            aria-label={copy(DOODLE_COPY.refreshAria)}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-muted hover:text-accent hover:border-accent flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-xl bg-raised border border-accent px-3 py-2 text-xs text-fg break-words">
            {errorMsg}
          </div>
        )}

        {!partner ? (
          <p className="text-xs text-muted py-4 break-words">{copy(DOODLE_COPY.needPartner)}</p>
        ) : (
          <>
            {/* Palette & Brush Controls */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted">{copy(DOODLE_COPY.colorLabel)}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DOODLE_COLOR_TOKENS.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      onClick={() => setColor(item.token)}
                      aria-label={language === 'bn' ? item.labelBn : item.labelEn}
                      aria-pressed={color === item.token}
                      className={`doodle-swatch p-1 cursor-pointer flex items-center justify-center ${
                        color === item.token ? 'is-active' : ''
                      }`}
                    >
                      <span className={`doodle-swatch-dot doodle-swatch-${item.token}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted">{copy(DOODLE_COPY.brushLabel)}</span>
                <div className="flex items-center gap-1.5">
                  {DOODLE_BRUSH_SIZES.map((b) => (
                    <button
                      key={b.size}
                      type="button"
                      onClick={() => setBrushSize(b.size)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs border cursor-pointer ${
                        brushSize === b.size
                          ? 'bg-raised border-accent text-accent font-semibold'
                          : 'bg-page border-line text-muted hover:text-fg'
                      }`}
                    >
                      {language === 'bn' ? b.labelBn : b.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Smooth-Ink SVG Surface */}
            <div className="doodle-surface relative">
              {loading && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted pointer-events-none">
                  ...
                </div>
              )}
              {!loading && strokes.length === 0 && !activeStroke && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted pointer-events-none px-4 text-center">
                  {copy(DOODLE_COPY.emptyHint)}
                </div>
              )}
              <svg
                ref={svgRef}
                viewBox={`0 0 ${DOODLE_VIEWBOX_W} ${DOODLE_VIEWBOX_H}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label={copy(DOODLE_COPY.canvasAria)}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={commitActiveStroke}
                onPointerCancel={commitActiveStroke}
                onPointerLeave={commitActiveStroke}
              >
                {strokes.map((st, idx) => (
                  <path
                    key={idx}
                    d={strokeToPath(st)}
                    fill={DOODLE_COLOR_VAR_MAP[st.color]}
                  />
                ))}
                {activeStroke && (
                  <path
                    d={strokeToPath(activeStroke)}
                    fill={DOODLE_COLOR_VAR_MAP[activeStroke.color]}
                  />
                )}
              </svg>
            </div>

            {/* Byte budget meter */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                <span>
                  {dirty
                    ? copy(DOODLE_COPY.dirtyNotice)
                    : updatedBy && updatedAt
                      ? copy(DOODLE_COPY.lastUpdated, { name: authorLabel })
                      : ''}
                </span>
                <span>
                  {(byteCount / 1024).toFixed(1)} / 64 KB
                </span>
              </div>
              <div className="doodle-meter-track">
                <div
                  className={`doodle-meter-fill ${bytePct >= 90 ? 'is-full' : ''}`}
                  style={{ width: `${bytePct}%` }}
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleUndo}
                disabled={strokes.length === 0 || saving}
                className="min-h-[44px] px-3.5 py-2 rounded-xl btn-secondary text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Undo2 className="w-4 h-4 shrink-0" />
                <span>{copy(DOODLE_COPY.undo)}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={(strokes.length === 0 && !updatedAt) || saving}
                className="min-h-[44px] px-3.5 py-2 rounded-xl btn-secondary text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Eraser className="w-4 h-4 shrink-0" />
                <span>{copy(DOODLE_COPY.clear)}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {savedFlash ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{copy(DOODLE_COPY.saved)}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 shrink-0" />
                    <span>
                      {saving ? copy(DOODLE_COPY.saving) : copy(DOODLE_COPY.save)}
                    </span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
