import { useEffect, useState } from 'react';
import {
  Crown,
  Mail,
  Sparkles,
  Moon,
  Heart,
  X,
  AlertCircle,
} from 'lucide-react';
import { hasSupabaseConfig, supabase } from './lib/supabase';
import { AuthScreen, PairingScreen } from './features/auth/AuthPair';
import { HomeTab } from './features/home/HomeTab';
import { LettersTab } from './features/letters/LettersTab';
import { PlayTab } from './features/play/PlayTab';
import { CareTab } from './features/care/CareTab';
import { UsTab } from './features/us/UsTab';
import { SPARK_PRESETS } from './data/prompts';
import { useCoupleTimezone } from './features/couple/useCoupleTimezone';
import type {
  CoupleSettings,
  PartnerManualSection,
  Profile,
  SparkEvent,
} from './types';

type TabKey = 'home' | 'letters' | 'play' | 'care' | 'us';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [partner, setPartner] = useState<Profile | null>(null);
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CoupleSettings | null>(null);
  const [recentSparks, setRecentSparks] = useState<SparkEvent[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const {
    timezone: coupleTimezone,
    todayIso,
    refreshClock,
    updateTimezone,
  } = useCoupleTimezone(coupleId);

  // Full-screen incoming Spark Takeover
  const [takeoverSpark, setTakeoverSpark] = useState<SparkEvent | null>(null);
  const [takeoverCareTips, setTakeoverCareTips] = useState<string[]>([]);

  useEffect(() => {
    if (!hasSupabaseConfig) {
      setLoading(false);
      return;
    }

    void bootstrapSession();

    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      if (session?.user) {
        setUserId(session.user.id);
        void loadWorkspace(session.user.id);
      } else {
        setUserId(null);
        setMe(null);
        setPartner(null);
        setCoupleId(null);
        setLoading(false);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function bootstrapSession() {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      setUserId(data.session.user.id);
      await loadWorkspace(data.session.user.id);
    } else {
      setLoading(false);
    }
  }

  async function loadWorkspace(uid: string) {
    setLoading(true);
    try {
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .single();

      if (profileData) setMe(profileData as Profile);

      const { data: membership } = await supabase
        .from('couple_members')
        .select('couple_id')
        .eq('user_id', uid)
        .maybeSingle();

      const cid = membership?.couple_id ?? null;
      setCoupleId(cid);

      if (cid) {
        const [membersRes, settingsRes, sparksRes] = await Promise.all([
          supabase.from('couple_members').select('user_id').eq('couple_id', cid),
          supabase.from('couple_settings').select('*').eq('couple_id', cid).maybeSingle(),
          supabase
            .from('sparks')
            .select('*')
            .eq('couple_id', cid)
            .order('created_at', { ascending: false })
            .limit(10),
        ]);

        const otherMember = (membersRes.data || []).find((m) => m.user_id !== uid);
        if (otherMember) {
          const { data: partnerProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', otherMember.user_id)
            .maybeSingle();
          setPartner((partnerProfile as Profile) ?? null);
        } else {
          setPartner(null);
        }

        setSettings((settingsRes.data as CoupleSettings) ?? null);
        setRecentSparks((sparksRes.data as SparkEvent[]) ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  // Realtime subscription for live full-screen Spark Takeover
  useEffect(() => {
    if (!coupleId || !userId) return;

    const channel = supabase
      .channel(`royal-sparks-${coupleId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sparks',
          filter: `couple_id=eq.${coupleId}`,
        },
        async (payload) => {
          const incoming = payload.new as SparkEvent;
          setRecentSparks((prev) =>
            prev.some((s) => s.id === incoming.id) ? prev : [incoming, ...prev]
          );

          if (incoming.sender_id !== userId) {
            setTakeoverSpark(incoming);
            const preset = SPARK_PRESETS.find((p) => p.key === incoming.spark_key);
            if (preset?.showCareManual) {
              const { data } = await supabase
                .from('partner_manuals')
                .select('*')
                .eq('owner_id', incoming.sender_id)
                .in('section_key', ['what_helps', 'when_low']);
              const tips = ((data || []) as PartnerManualSection[]).flatMap((s) => s.items);
              setTakeoverCareTips(tips);
            } else {
              setTakeoverCareTips([]);
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [coupleId, userId]);

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  async function handleLeaveSpace() {
    await supabase.rpc('leave_couple_space');
    if (userId) await loadWorkspace(userId);
  }

  if (!hasSupabaseConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md royal-card rounded-3xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-[#e6c27a] mx-auto" />
          <h1 className="font-royal text-2xl gold-text">Missing .env.local Keys</h1>
          <p className="text-xs text-[#cfc5dc]/80 leading-relaxed">
            Create <code className="text-[#f3d79b]">.env.local</code> in your project folder with{' '}
            <code className="text-[#f3d79b]">VITE_SUPABASE_URL</code> and{' '}
            <code className="text-[#f3d79b]">VITE_SUPABASE_ANON_KEY</code>, then restart{' '}
            <code className="text-[#f3d79b]">npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <div className="w-16 h-16 rounded-full royal-seal flex items-center justify-center animate-pulse">
          <Crown className="w-7 h-7 text-[#f3d79b]" />
        </div>
        <p className="font-royal text-xl text-[#f3d79b]/85 tracking-wider">
          Opening Our Little Vault...
        </p>
      </div>
    );
  }

  if (!userId || !me) {
    return <AuthScreen onAuthed={() => void bootstrapSession()} />;
  }

  if (!coupleId || !partner) {
    return (
      <PairingScreen
        profile={me}
        onPaired={() => void loadWorkspace(userId)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Crown }> = [
    { key: 'home', label: 'Vault', icon: Crown },
    { key: 'letters', label: 'Letters', icon: Mail },
    { key: 'play', label: 'Play', icon: Sparkles },
    { key: 'care', label: 'Care', icon: Moon },
    { key: 'us', label: 'Us', icon: Heart },
  ];

  const takeoverPreset = takeoverSpark
    ? SPARK_PRESETS.find((p) => p.key === takeoverSpark.spark_key)
    : null;

  return (
    <div className="min-h-screen flex flex-col items-center">
      {/* Main Content Container */}
      <main className="w-full max-w-lg px-4 pt-5 pb-24 flex-1">
        {activeTab === 'home' && (
          <HomeTab
            coupleId={coupleId}
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            onDateRefresh={refreshClock}
            me={me}
            partner={partner}
            settings={settings}
            onSettingsUpdated={setSettings}
            recentSparks={recentSparks}
            onSparkSent={(sp) =>
              setRecentSparks((prev) =>
                prev.some((s) => s.id === sp.id) ? prev : [sp, ...prev]
              )
            }
          />
        )}

        {activeTab === 'letters' && (
          <LettersTab
            coupleId={coupleId}
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            me={me}
            partner={partner}
          />
        )}

        {activeTab === 'play' && (
          <PlayTab coupleId={coupleId} me={me} partner={partner} />
        )}

        {activeTab === 'care' && (
          <CareTab
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            me={me}
            partner={partner}
            onProfileUpdated={setMe}
          />
        )}

        {activeTab === 'us' && (
          <UsTab
            coupleId={coupleId}
            coupleTimezone={coupleTimezone}
            todayIso={todayIso}
            onUpdateTimezone={updateTimezone}
            me={me}
            partner={partner}
            onProfileUpdated={setMe}
            onLeaveSpace={() => void handleLeaveSpace()}
            onSignOut={() => void handleSignOut()}
          />
        )}
      </main>

      {/* Floating Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 px-3 pb-3 pt-1 pointer-events-none">
        <div className="max-w-lg mx-auto royal-card rounded-2xl p-1.5 grid grid-cols-5 gap-1 pointer-events-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#e6c27a]/18 text-[#f6e2b3] border border-[#e6c27a]/35'
                    : 'text-[#cfc5dc]/65 hover:text-[#f6efe2]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* LIVE FULL-SCREEN SPARK TAKEOVER OVERLAY */}
      {takeoverSpark && (
        <div className="fixed inset-0 z-50 bg-[#090512]/95 backdrop-blur-xl flex items-center justify-center p-6 animate-fade-in">
          <div className="w-full max-w-md royal-card rounded-3xl p-7 text-center relative border-[#e6c27a]/55">
            <button
              type="button"
              onClick={() => setTakeoverSpark(null)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="mx-auto w-24 h-24 rounded-full royal-seal flex items-center justify-center text-4xl mb-4 animate-pulse-ring">
              {takeoverPreset?.emoji || '✨'}
            </div>

            <p className="text-[11px] uppercase tracking-[0.26em] text-[#e6c27a] mb-1">
              Spark from {partner.display_name}
            </p>
            <h2 className="font-royal text-4xl gold-text font-semibold">
              {takeoverSpark.title}
            </h2>

            {takeoverSpark.message && (
              <p className="mt-3 text-sm text-[#fdf8ee] bg-black/35 rounded-2xl p-3.5 italic">
                &ldquo;{takeoverSpark.message}&rdquo;
              </p>
            )}

            {takeoverCareTips.length > 0 && (
              <div className="mt-5 text-left rounded-2xl bg-[#221542]/80 border border-[#e6c27a]/30 p-4 space-y-1.5">
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#f3d79b]">
                  From {partner.display_name}&apos;s Care Manual
                </p>
                {takeoverCareTips.slice(0, 4).map((tip, i) => (
                  <p key={i} className="text-xs text-[#f6efe2]">
                    • {tip}
                  </p>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setTakeoverSpark(null)}
              className="mt-6 w-full gold-btn rounded-xl py-3 text-sm font-semibold cursor-pointer"
            >
              I&apos;m Here 🤍
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
