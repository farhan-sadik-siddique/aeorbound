import { useCallback, useEffect, useState } from 'react';
import { Flame, Lock, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useDataSource } from '../../lib/dataSource';
import { useI18n } from '../../i18n';
import { playGameSound } from '../../lib/soundEngine';
import { FlipCard } from '../../ui/FlipCard';
import { Button, Card, Tabs } from '../../ui';
import type { Profile, SpicyDeckLevel } from '../../types';
import {
  findSpicyCardById,
  pickNextSpicyCard,
  SPICY_LEVEL_ORDER,
  type SpicyDeckCard,
} from './spicyDeckData';

interface SpicyDeckViewProps {
  partner: Profile | null;
}

interface SpicyDeckStatePayload {
  my_opted_in: boolean;
  partner_opted_in: boolean;
  mutual_consent: boolean;
  session: {
    level: SpicyDeckLevel;
    current_card_id: string | null;
    drawn_card_ids: string[];
  } | null;
}

export function SpicyDeckView({ partner }: SpicyDeckViewProps) {
  const { t, language } = useI18n();
  const demo = useDataSource() === 'demo';

  const [loading, setLoading] = useState(!demo);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [myOptedIn, setMyOptedIn] = useState(false);
  const [partnerOptedIn, setPartnerOptedIn] = useState(false);
  const [mutual, setMutual] = useState(false);
  const [level, setLevel] = useState<SpicyDeckLevel>('warm');
  const [drawnIds, setDrawnIds] = useState<string[]>([]);
  const [activeCard, setActiveCard] = useState<SpicyDeckCard | null>(null);
  const [flipped, setFlipped] = useState(false);

  const loadState = useCallback(async () => {
    if (demo) {
      setLoading(false);
      return;
    }
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('get_spicy_deck_state');
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
      return;
    }
    const payload = data as unknown as SpicyDeckStatePayload | null;
    if (payload) {
      setMyOptedIn(Boolean(payload.my_opted_in));
      setPartnerOptedIn(Boolean(payload.partner_opted_in));
      setMutual(Boolean(payload.mutual_consent));
      if (payload.mutual_consent && payload.session) {
        const sLevel = SPICY_LEVEL_ORDER.includes(payload.session.level)
          ? payload.session.level
          : 'warm';
        setLevel(sLevel);
        setDrawnIds(Array.isArray(payload.session.drawn_card_ids) ? payload.session.drawn_card_ids : []);
        const found = findSpicyCardById(payload.session.current_card_id);
        setActiveCard(found);
        setFlipped(Boolean(found));
      } else {
        setActiveCard(null);
        setFlipped(false);
        setDrawnIds([]);
      }
    }
    setLoading(false);
  }, [demo]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  async function handleSetConsent(next: boolean) {
    if (demo) {
      setMyOptedIn(next);
      setPartnerOptedIn(next);
      setMutual(next);
      if (!next) {
        setActiveCard(null);
        setFlipped(false);
      }
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('set_spicy_deck_consent', {
      p_opted_in: next,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    const res = data as unknown as {
      my_opted_in?: boolean;
      partner_opted_in?: boolean;
      mutual_consent?: boolean;
    } | null;
    const isNowMutual = Boolean(res?.mutual_consent);
    setMyOptedIn(Boolean(res?.my_opted_in));
    setPartnerOptedIn(Boolean(res?.partner_opted_in));
    setMutual(isNowMutual);
    if (!isNowMutual) {
      setActiveCard(null);
      setFlipped(false);
      setDrawnIds([]);
    } else {
      void loadState();
    }
  }

  async function handleDraw() {
    if (!mutual || busy) return;
    const nextCard = pickNextSpicyCard(level, drawnIds);
    setFlipped(false);
    playGameSound('cardFlip');

    if (demo) {
      setActiveCard(nextCard);
      setDrawnIds((prev) => [...prev.slice(-59), nextCard.id]);
      window.setTimeout(() => setFlipped(true), 60);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    const { data, error } = await supabase.rpc('draw_spicy_deck_card', {
      p_level: level,
      p_card_id: nextCard.id,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      void loadState();
      return;
    }
    setActiveCard(nextCard);
    setDrawnIds(Array.isArray(data?.drawn_card_ids) ? data.drawn_card_ids : [nextCard.id]);
    window.setTimeout(() => setFlipped(true), 60);
  }

  const levelTabs = SPICY_LEVEL_ORDER.map((lvl) => ({
    key: lvl,
    label:
      lvl === 'warm'
        ? t('spicy.levelWarm')
        : lvl === 'bold'
          ? t('spicy.levelBold')
          : t('spicy.levelDeep'),
  }));

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-raised border border-line flex items-center justify-center shrink-0">
              {mutual ? (
                <Flame className="w-5 h-5 text-accent" aria-hidden="true" />
              ) : (
                <Lock className="w-5 h-5 text-muted" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="font-display text-xl font-semibold text-fg break-words">
                {t('spicy.title')}
              </h3>
              <p className="text-xs text-muted break-words">{t('spicy.consentExplanation')}</p>
            </div>
          </div>
          {!demo && (
            <button
              type="button"
              onClick={() => void loadState()}
              aria-label={t('spicy.refreshAria')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-raised border border-line text-muted hover:text-accent flex items-center justify-center cursor-pointer shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Consent status pills */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-raised border border-line px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-muted break-words">{t('spicy.youLabel')}</span>
            <span className={myOptedIn ? 'text-accent font-medium' : 'text-muted'}>
              {myOptedIn ? t('spicy.optedIn') : t('spicy.optedOut')}
            </span>
          </div>
          <div className="rounded-xl bg-raised border border-line px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-muted break-words">
              {partner?.display_name || t('spicy.partnerLabel')}
            </span>
            <span className={partnerOptedIn ? 'text-accent font-medium' : 'text-muted'}>
              {partnerOptedIn ? t('spicy.optedIn') : t('spicy.optedOut')}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-xl bg-raised border border-accent p-3 text-xs text-fg break-words">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-muted">{t('common.loading')}</p>
        ) : !mutual ? (
          <div className="space-y-2.5 pt-1">
            {myOptedIn ? (
              <>
                <p className="text-xs text-accent break-words">{t('spicy.waitingPartner')}</p>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleSetConsent(false)}
                  className="w-full"
                >
                  <ShieldOff className="w-4 h-4" />
                  <span className="break-words">{t('spicy.disableButton')}</span>
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void handleSetConsent(true)}
                className="w-full"
              >
                <ShieldCheck className="w-4 h-4" />
                <span className="break-words">{t('spicy.optInButton')}</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line">
            <p className="text-xs text-accent break-words">{t('spicy.mutualActive')}</p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void handleSetConsent(false)}
            >
              <ShieldOff className="w-4 h-4" />
              <span className="break-words">{t('spicy.disableNow')}</span>
            </Button>
          </div>
        )}
      </Card>

      {mutual && (
        <Card className="space-y-4">
          <Tabs
            items={levelTabs}
            value={level}
            onChange={(next) => {
              setLevel(next);
              setFlipped(false);
              setActiveCard(null);
            }}
            ariaLabel={t('spicy.levelAria')}
          />

          <FlipCard
            flipped={Boolean(activeCard) && flipped}
            back={
              <div className="min-h-[168px] p-5 flex flex-col items-center justify-center text-center gap-2">
                <Flame className="w-6 h-6 text-accent" aria-hidden="true" />
                <p className="font-display text-xl text-fg break-words">{t('spicy.cardBackTitle')}</p>
                <p className="text-xs text-muted break-words">{t('spicy.cardBackHint')}</p>
              </div>
            }
            front={
              <div className="min-h-[168px] rounded-2xl bg-raised border border-accent p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2 text-xs text-accent">
                  <span className="capitalize">
                    {activeCard?.level === 'warm'
                      ? t('spicy.levelWarm')
                      : activeCard?.level === 'bold'
                        ? t('spicy.levelBold')
                        : t('spicy.levelDeep')}
                  </span>
                  <span className="text-muted">{t('spicy.consentReminder')}</span>
                </div>
                <p className="font-display text-2xl text-fg leading-snug break-words">
                  {activeCard ? (language === 'bn' ? activeCard.bn : activeCard.en) : ''}
                </p>
              </div>
            }
          />

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void handleDraw()}
              className="flex-1 min-w-[160px]"
            >
              <Flame className="w-4 h-4" />
              <span className="break-words">
                {activeCard ? t('spicy.nextCard') : t('spicy.drawCard')}
              </span>
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
