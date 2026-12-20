import { useEffect, useState } from 'react';
import {
  Heart,
  Ticket,
  Dices,
  Plus,
  Sparkles,
  Check,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { DEFAULT_WHEEL_OPTIONS } from '../../data/prompts';
import type { CouponItem, LoveJarNote, Profile, WheelOption } from '../../types';

interface PlayTabProps {
  coupleId: string;
  me: Profile;
  partner: Profile | null;
}

const WHEEL_FILLS = ['var(--surface)', 'var(--raised)', 'var(--accent-alt)', 'var(--raised)'];

export function PlayTab({ coupleId, me, partner }: PlayTabProps) {
  const [subTab, setSubTab] = useState<'jar' | 'coupons' | 'wheel'>('jar');

  // Love Jar
  const [notes, setNotes] = useState<LoveJarNote[]>([]);
  const [newNote, setNewNote] = useState('');
  const [shaking, setShaking] = useState(false);
  const [pulledNote, setPulledNote] = useState<LoveJarNote | null>(null);

  // Coupons
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [couponTitle, setCouponTitle] = useState('');
  const [couponDesc, setCouponDesc] = useState('');

  // Wheel
  const [wheelOptions, setWheelOptions] = useState<WheelOption[]>([]);
  const [wheelInput, setWheelInput] = useState('');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);

  useEffect(() => {
    void loadPlayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId]);

  async function loadPlayData() {
    const [jarRes, coupRes, wheelRes] = await Promise.all([
      supabase
        .from('love_jar_notes')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false }),
      supabase
        .from('coupons')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: false }),
      supabase
        .from('wheel_options')
        .select('*')
        .eq('couple_id', coupleId)
        .order('created_at', { ascending: true }),
    ]);

    if (jarRes.data) setNotes(jarRes.data as LoveJarNote[]);
    if (coupRes.data) setCoupons(coupRes.data as CouponItem[]);
    if (wheelRes.data) setWheelOptions(wheelRes.data as WheelOption[]);
  }

  async function handleAddJarNote(e: React.FormEvent) {
    e.preventDefault();
    if (!newNote.trim()) return;
    const { data, error } = await supabase
      .from('love_jar_notes')
      .insert({
        couple_id: coupleId,
        author_id: me.id,
        note: newNote.trim(),
      })
      .select()
      .single();
    if (!error && data) {
      setNotes((prev) => [data as LoveJarNote, ...prev]);
      setNewNote('');
    }
  }

  function handleShakeJar() {
    if (notes.length === 0) return;
    setShaking(true);
    window.setTimeout(() => {
      const partnerNotes = notes.filter((n) => n.author_id !== me.id);
      const pool = partnerNotes.length > 0 ? partnerNotes : notes;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      setPulledNote(pick);
      setShaking(false);
    }, 300);
  }

  async function handleMintCoupon(e: React.FormEvent) {
    e.preventDefault();
    if (!couponTitle.trim()) return;
    const { data, error } = await supabase
      .from('coupons')
      .insert({
        couple_id: coupleId,
        created_by: me.id,
        title: couponTitle.trim(),
        description: couponDesc.trim() || null,
      })
      .select()
      .single();
    if (!error && data) {
      setCoupons((prev) => [data as CouponItem, ...prev]);
      setCouponTitle('');
      setCouponDesc('');
    }
  }

  async function handleRedeemCoupon(id: string) {
    const { data, error } = await supabase
      .from('coupons')
      .update({ redeemed_at: new Date().toISOString(), redeemed_by: me.id })
      .eq('id', id)
      .select()
      .single();
    if (!error && data) {
      setCoupons((prev) => prev.map((c) => (c.id === id ? (data as CouponItem) : c)));
    }
  }

  async function handleAddWheelOption(e: React.FormEvent) {
    e.preventDefault();
    if (!wheelInput.trim()) return;
    const { data, error } = await supabase
      .from('wheel_options')
      .insert({
        couple_id: coupleId,
        category: 'date',
        label: wheelInput.trim(),
      })
      .select()
      .single();
    if (!error && data) {
      setWheelOptions((prev) => [...prev, data as WheelOption]);
      setWheelInput('');
    }
  }

  async function handleDeleteWheelOption(id: string) {
    await supabase.from('wheel_options').delete().eq('id', id);
    setWheelOptions((prev) => prev.filter((o) => o.id !== id));
  }

  const activeLabels =
    wheelOptions.length >= 2
      ? wheelOptions.map((o) => o.label)
      : DEFAULT_WHEEL_OPTIONS;

  function handleSpin() {
    if (spinning || activeLabels.length < 2) return;
    setSpinning(true);
    setWinner(null);
    const sliceAngle = 360 / activeLabels.length;
    const chosenIndex = Math.floor(Math.random() * activeLabels.length);
    const extraSpins = 5 * 360;
    const targetSliceCenter = chosenIndex * sliceAngle + sliceAngle / 2;
    const finalAngle =
      rotation + extraSpins + ((360 - (rotation % 360) + (360 - targetSliceCenter)) % 360);

    setRotation(finalAngle);
    window.setTimeout(() => {
      setWinner(activeLabels[chosenIndex]);
      setSpinning(false);
    }, 3400);
  }

  function renderWheelSvg() {
    const count = activeLabels.length;
    const angle = 360 / count;
    const r = 120;
    const cx = 130;
    const cy = 130;

    return (
      <svg viewBox="0 0 260 260" className="w-64 h-64">
        <g
          style={{
            transformOrigin: '130px 130px',
            transform: `rotate(${rotation}deg)`,
            transition: spinning
              ? 'transform 3.3s cubic-bezier(0.16, 0.85, 0.25, 1)'
              : 'none',
          }}
        >
          {activeLabels.map((label, i) => {
            const startRad = ((i * angle - 90) * Math.PI) / 180;
            const endRad = (((i + 1) * angle - 90) * Math.PI) / 180;
            const x1 = cx + r * Math.cos(startRad);
            const y1 = cy + r * Math.sin(startRad);
            const x2 = cx + r * Math.cos(endRad);
            const y2 = cy + r * Math.sin(endRad);
            const largeArc = angle > 180 ? 1 : 0;
            const midAngle = i * angle + angle / 2 - 90;
            const textRad = (midAngle * Math.PI) / 180;
            const tx = cx + r * 0.62 * Math.cos(textRad);
            const ty = cy + r * 0.62 * Math.sin(textRad);
            const shortLabel = label.length > 14 ? `${label.slice(0, 13)}...` : label;

            return (
              <g key={`${label}-${i}`}>
                <path
                  d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                  fill={WHEEL_FILLS[i % WHEEL_FILLS.length]}
                  stroke="var(--accent)"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
                <text
                  x={tx}
                  y={ty}
                  fill="var(--fg)"
                  fontSize="9.5"
                  fontWeight="600"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  transform={`rotate(${midAngle + 90}, ${tx}, ${ty})`}
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r="18" fill="var(--page)" stroke="var(--accent)" strokeWidth="2" />
          <circle cx={cx} cy={cy} r="5" fill="var(--accent)" />
        </g>
      </svg>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <div>
        <h2 className="font-display text-3xl font-semibold text-fg">Play &amp; Spoil</h2>
        <p className="text-xs text-muted">
          Little rituals to keep us laughing, flirting, and choosing together.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-page border border-line">
        <button
          type="button"
          onClick={() => setSubTab('jar')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'jar' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Heart className="w-3.5 h-3.5" /> Love Jar
        </button>
        <button
          type="button"
          onClick={() => setSubTab('coupons')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'coupons' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Ticket className="w-3.5 h-3.5" /> Coupons
        </button>
        <button
          type="button"
          onClick={() => setSubTab('wheel')}
          className={`min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'wheel' ? 'btn-primary' : 'text-muted hover:text-fg'
          }`}
        >
          <Dices className="w-3.5 h-3.5" /> Date Wheel
        </button>
      </div>

      {/* 1. LOVE JAR */}
      {subTab === 'jar' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-6 text-center">
            <div
              className={`mx-auto w-24 h-24 rounded-full emblem-ring flex flex-col items-center justify-center mb-3 transition-opacity duration-[var(--duration-fast)] ease-slow ${
                shaking ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <Heart className="w-7 h-7 text-accent" />
              <span className="text-xs font-semibold text-fg mt-1 tabular-nums">{notes.length}</span>
            </div>
            <p className="font-display text-2xl text-fg">
              Jar of Reasons I Love You
            </p>
            <p className="text-xs text-muted mt-1 mb-4">
              Shake it whenever you need a warm reminder.
            </p>

            <button
              type="button"
              onClick={handleShakeJar}
              disabled={notes.length === 0}
              className="min-h-[44px] btn-primary px-6 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              {shaking ? 'Shaking...' : '✨ Shake the Jar'}
            </button>

            {pulledNote && (
              <div className="mt-5 rounded-xl bg-raised border border-accent p-4 text-left animate-fade-in">
                <p className="text-[11px] uppercase tracking-wider text-accent mb-1">
                  Written by{' '}
                  {pulledNote.author_id === me.id
                    ? 'You'
                    : partner?.display_name || 'Your Partner'}
                </p>
                <p className="font-display text-2xl text-fg leading-snug">
                  &ldquo;{pulledNote.note}&rdquo;
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleAddJarNote} className="surface-card rounded-2xl p-4 space-y-2.5">
            <p className="text-xs uppercase tracking-wider text-accent">
              Drop a New Note Inside
            </p>
            <textarea
              rows={2}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="I love the way you..."
              className="w-full rounded-xl bg-page border border-line p-3 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={!newNote.trim()}
              className="w-full min-h-[44px] py-2.5 rounded-xl btn-secondary text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Drop Into Jar
            </button>
          </form>
        </div>
      )}

      {/* 2. ROYAL COUPON BOOK */}
      {subTab === 'coupons' && (
        <div className="space-y-4">
          <form onSubmit={handleMintCoupon} className="surface-card rounded-2xl p-4 space-y-2.5">
            <p className="text-xs uppercase tracking-wider text-accent">
              Mint a Royal Coupon for {partner?.display_name || 'Your Partner'}
            </p>
            <input
              type="text"
              value={couponTitle}
              onChange={(e) => setCouponTitle(e.target.value)}
              placeholder="e.g., Late-night snack run, no questions asked"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2.5 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <input
              type="text"
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
              placeholder="Optional fine print (e.g., valid any night this month)"
              className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3.5 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={!couponTitle.trim()}
              className="w-full min-h-[44px] btn-primary rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" /> Mint Golden Coupon
            </button>
          </form>

          <div className="space-y-2.5">
            {coupons.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center text-xs text-muted">
                No coupons minted yet — create your first treat above.
              </div>
            ) : (
              coupons.map((c) => {
                const isMine = c.created_by === me.id;
                const redeemed = Boolean(c.redeemed_at);
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
                      redeemed
                        ? 'bg-surface border-line opacity-70'
                        : 'surface-card border-accent'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider text-accent">
                        {isMine
                          ? 'Gift from You'
                          : `Gift from ${partner?.display_name || 'Partner'}`}
                      </p>
                      <p className="font-display text-xl text-fg font-semibold">
                        {c.title}
                      </p>
                      {c.description && (
                        <p className="text-xs text-muted mt-0.5">{c.description}</p>
                      )}
                    </div>

                    {redeemed ? (
                      <span className="text-xs px-2.5 py-1 rounded-full bg-raised border border-line text-muted flex items-center gap-1 shrink-0">
                        <Check className="w-3 h-3 text-accent" /> Redeemed
                      </span>
                    ) : !isMine ? (
                      <button
                        type="button"
                        onClick={() => void handleRedeemCoupon(c.id)}
                        className="min-h-[44px] btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Redeem
                      </button>
                    ) : (
                      <span className="text-xs text-muted shrink-0">Waiting</span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 3. DATE & FOOD WHEEL */}
      {subTab === 'wheel' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-6 flex flex-col items-center">
            {/* Pointer */}
            <div className="w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[16px] border-t-accent mb-1" />
            {renderWheelSvg()}

            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning}
              className="mt-5 min-h-[44px] btn-primary px-8 py-3 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {spinning ? 'Destiny Spinning...' : 'Spin the Royal Wheel'}
            </button>

            {winner && (
              <div className="mt-4 rounded-xl bg-raised border border-accent px-5 py-3 text-center animate-fade-in">
                <p className="text-[11px] uppercase tracking-[0.2em] text-accent">
                  Tonight&apos;s Winner
                </p>
                <p className="font-display text-2xl text-fg font-semibold">{winner}</p>
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-4 space-y-3">
            <p className="text-xs uppercase tracking-wider text-accent">
              Customize Our Wheel Spots
            </p>
            <form onSubmit={handleAddWheelOption} className="flex gap-2">
              <input
                type="text"
                value={wheelInput}
                onChange={(e) => setWheelInput(e.target.value)}
                placeholder="Add café, dish, movie, or date idea..."
                className="flex-1 min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <button
                type="submit"
                className="min-h-[44px] btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Add
              </button>
            </form>

            {wheelOptions.length < 2 && (
              <p className="text-xs text-muted">
                Using starter ideas until you add at least 2 of your own spots.
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {wheelOptions.map((opt) => (
                <span
                  key={opt.id}
                  className="inline-flex items-center gap-1.5 text-xs pl-3 pr-1 min-h-[36px] rounded-full bg-raised border border-line text-fg"
                >
                  {opt.label}
                  <button
                    type="button"
                    onClick={() => void handleDeleteWheelOption(opt.id)}
                    aria-label={`Remove ${opt.label}`}
                    className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-full text-muted hover:text-fg cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
