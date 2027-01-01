import { useCallback, useEffect, useState } from 'react';
import { hasSupabaseConfig, supabase } from '../lib/supabase';
import { syncRealtimeAuthToken } from '../lib/realtimeAuth';
import { clearDeviceData } from '../lib/auth/clearDeviceData';
import { getPendingOutboxCount } from '../lib/offline';
import {
  createDefaultConsentMap,
  fetchMyModelConsent,
  type ConsentMap,
} from '../lib/events';
import type { CoupleSettings, EventRow, Profile, SparkEvent } from '../types';

interface UseWorkspaceSessionOptions {
  setLoading: (value: boolean) => void;
  userId: string | null;
  setUserId: (value: string | null) => void;
  setMe: React.Dispatch<React.SetStateAction<Profile | null>>;
  onSignedOutReset: () => void;
  confirmUnsyncedSignOut: (count: number) => boolean;
  insightsRefreshKey: string;
}

export function useWorkspaceSession({
  setLoading,
  userId,
  setUserId,
  setMe,
  onSignedOutReset,
  confirmUnsyncedSignOut,
  insightsRefreshKey,
}: UseWorkspaceSessionOptions) {
  const [partner, setPartner] = useState<Profile | null>(null);
  const [coupleId, setCoupleId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CoupleSettings | null>(null);
  const [recentSparks, setRecentSparks] = useState<SparkEvent[]>([]);
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true)
  );
  const [pendingOutbox, setPendingOutbox] = useState(0);
  const [myConsent, setMyConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [partnerConsent, setPartnerConsent] = useState<ConsentMap>(createDefaultConsentMap);
  const [insightEvents, setInsightEvents] = useState<
    Array<Pick<EventRow, 'event_type' | 'local_date' | 'payload'>>
  >([]);
  const [ownCycleStarts, setOwnCycleStarts] = useState<string[]>([]);

  const loadWorkspace = useCallback(
    async (uid: string) => {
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
    },
    [setLoading, setMe]
  );

  const bootstrapSession = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      setUserId(data.session.user.id);
      await loadWorkspace(data.session.user.id);
    } else {
      setLoading(false);
    }
  }, [loadWorkspace, setLoading, setUserId]);

  useEffect(() => {
    const syncOnline = () => {
      setIsOnline(navigator.onLine);
      void getPendingOutboxCount().then(setPendingOutbox);
    };
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    void getPendingOutboxCount().then(setPendingOutbox);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!hasSupabaseConfig) {
      queueMicrotask(() => setLoading(false));
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session?.user) {
        syncRealtimeAuthToken(data.session.access_token);
        setUserId(data.session.user.id);
        void loadWorkspace(data.session.user.id);
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (evt === 'SIGNED_OUT') {
        void clearDeviceData();
      }
      if (evt === 'SIGNED_IN' || evt === 'TOKEN_REFRESHED') {
        syncRealtimeAuthToken(session?.access_token);
      }
      if (session?.user) {
        setUserId(session.user.id);
        void loadWorkspace(session.user.id);
      } else {
        setUserId(null);
        setMe(null);
        setPartner(null);
        setCoupleId(null);
        onSignedOutReset();
        setLoading(false);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!coupleId || !userId) return;
    let active = true;

    async function loadLiveInsightsContext() {
      const [myConsentRes, evRes, cycRes, cardPartnerRes] = await Promise.all([
        fetchMyModelConsent(userId!),
        supabase
          .from('events')
          .select('event_type, local_date, payload')
          .eq('couple_id', coupleId!)
          .in('event_type', ['pulse_logged', 'recommendation_shown', 'recommendation_chosen'])
          .order('occurred_at', { ascending: true })
          .limit(3000),
        supabase
          .from('cycle_events')
          .select('start_date')
          .eq('owner_id', userId!)
          .order('start_date', { ascending: true }),
        partner
          ? supabase.rpc('has_model_consent', { p_user: partner.id, p_key: 'card_picker' })
          : Promise.resolve({ data: false, error: null }),
      ]);

      if (!active) return;
      if (!myConsentRes.error) setMyConsent(myConsentRes.consent);
      if (evRes.data) {
        setInsightEvents(
          evRes.data as Array<Pick<EventRow, 'event_type' | 'local_date' | 'payload'>>
        );
      }
      if (cycRes.data) {
        setOwnCycleStarts(cycRes.data.map((r) => r.start_date));
      }
      if (partner) {
        setPartnerConsent((prev) => ({
          ...prev,
          card_picker: !cardPartnerRes.error && Boolean(cardPartnerRes.data),
        }));
      }
    }

    void loadLiveInsightsContext();
    return () => {
      active = false;
    };
  }, [coupleId, userId, partner, insightsRefreshKey]);

  const addSpark = useCallback((incoming: SparkEvent) => {
    setRecentSparks((prev) =>
      prev.some((s) => s.id === incoming.id) ? prev : [incoming, ...prev]
    );
  }, []);

  async function handleSignOut() {
    const pending = await getPendingOutboxCount();
    if (pending > 0 && !confirmUnsyncedSignOut(pending)) {
      return;
    }
    await clearDeviceData();
    await supabase.auth.signOut();
  }

  async function handleLeaveSpace() {
    await supabase.rpc('leave_couple_space');
    if (userId) await loadWorkspace(userId);
  }

  return {
    partner,
    coupleId,
    settings,
    setSettings,
    recentSparks,
    addSpark,
    isOnline,
    pendingOutbox,
    myConsent,
    partnerConsent,
    insightEvents,
    ownCycleStarts,
    bootstrapSession,
    loadWorkspace,
    handleSignOut,
    handleLeaveSpace,
  };
}
