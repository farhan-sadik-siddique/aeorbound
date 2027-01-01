import { useEffect, useState } from 'react';
import { Layers, MessageSquare, RefreshCw, AlertCircle, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { recordEvent } from '../../lib/events';
import {
  CARD_DECK_META,
  CONVERSATION_CARDS,
  type CardDeck,
  type ConversationCard,
} from '../../data/cards';
import { Button, Card, EmptyState, Tabs } from '../../ui';
import { FlipCard } from '../../ui/FlipCard';
import { playGameSound } from '../../lib/soundEngine';
import {
  CARD_NO_REPEAT_DAYS,
  filterEligibleCards,
  pickRandomCard,
  type CardDrawHistoryItem,
} from './cardsLogic';

interface CardPickResult {
  card: ConversationCard;
  policy: 'thompson_v1' | 'random';
  reasons: string[];
}

interface CardsViewProps {
  coupleId: string;
  todayIso: string;
  pickCard?: (
    pool: ReadonlyArray<ConversationCard>,
    allCardsById?: ReadonlyMap<string, ConversationCard>
  ) => CardPickResult | null;
}

const DECK_TABS: ReadonlyArray<{ key: CardDeck; label: string }> = [
  { key: 'depth', label: 'Depth' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'play', label: 'Play' },
];

const CARD_BY_ID = new Map(CONVERSATION_CARDS.map((card) => [card.id, card]));

export function CardsView({ coupleId, todayIso, pickCard }: CardsViewProps) {
  const [deck, setDeck] = useState<CardDeck>('depth');
  const [history, setHistory] = useState<CardDrawHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentCard, setCurrentCard] = useState<ConversationCard | null>(null);
  const [currentPolicy, setCurrentPolicy] = useState<'thompson_v1' | 'random'>('random');
  const [currentReasons, setCurrentReasons] = useState<string[]>([]);
  const [showWhy, setShowWhy] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      setLoading(true);
      setError(null);
      const { data, error: fetchErr } = await supabase
        .from('events')
        .select('payload, local_date, occurred_at')
        .eq('couple_id', coupleId)
        .eq('event_type', 'card_drawn')
        .order('occurred_at', { ascending: false })
        .limit(300);

      if (!active) return;
      if (fetchErr) {
        setError(fetchErr.message);
        setLoading(false);
        return;
      }

      const items: CardDrawHistoryItem[] = [];
      for (const row of data ?? []) {
        const payload = row.payload as Record<string, unknown> | null;
        const cardId = typeof payload?.card_id === 'string' ? payload.card_id : '';
        const cardDeck = typeof payload?.deck === 'string' ? payload.deck : '';
        if (cardId && cardDeck) {
          items.push({
            card_id: cardId,
            deck: cardDeck,
            local_date: row.local_date,
            occurred_at: row.occurred_at,
          });
        }
      }
      setHistory(items);
      setLoading(false);
    }

    void loadHistory();
    return () => {
      active = false;
    };
  }, [coupleId]);

  const eligible = filterEligibleCards(CONVERSATION_CARDS, deck, history, todayIso);

  function handleDraw(overrideAllowRepeat = false, forceRandom = false) {
    const deckCards = CONVERSATION_CARDS.filter((c) => c.deck === deck);
    const pool = eligible.length > 0 ? eligible : overrideAllowRepeat ? deckCards : [];
    const picked = !forceRandom && pickCard ? pickCard(pool, CARD_BY_ID) : null;
    const next = picked ? picked.card : pickRandomCard(pool);
    if (!next) return;

    const policy: 'thompson_v1' | 'random' = picked ? picked.policy : 'random';
    const reasons = picked ? picked.reasons.slice(0, 2) : [];

    setCurrentCard(next);
    setCurrentPolicy(policy);
    setCurrentReasons(reasons);
    setShowWhy(false);
    setChosenId(null);

    const nowIso = new Date().toISOString();
    setHistory((prev) => [
      { card_id: next.id, deck: next.deck, local_date: todayIso, occurred_at: nowIso },
      ...prev,
    ]);

    void recordEvent('card_drawn', { card_id: next.id, deck: next.deck });
    void recordEvent('recommendation_shown', {
      surface: 'cards',
      item_id: next.id,
      policy,
    });
  }

  function handleTalkAboutThis() {
    if (!currentCard) return;
    setChosenId(currentCard.id);
    void recordEvent('recommendation_chosen', {
      surface: 'cards',
      item_id: currentCard.id,
    });
  }

  const deckHistory = history.slice(0, 20);

  return (
    <div className="space-y-4">
      <Tabs
        items={DECK_TABS}
        value={deck}
        onChange={(nextDeck) => {
          setDeck(nextDeck);
          setCurrentCard(null);
          setCurrentReasons([]);
          setShowWhy(false);
          setChosenId(null);
        }}
        ariaLabel="Conversation card decks"
      />

      {error && (
        <Card className="border-accent-alt flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-xs text-fg">{error}</p>
        </Card>
      )}

      {loading ? (
        <Card className="text-center py-8">
          <p className="text-xs text-muted">Loading card history...</p>
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-2xl text-fg">{CARD_DECK_META[deck].label}</p>
              <p className="text-xs text-muted mt-0.5">{CARD_DECK_META[deck].description}</p>
            </div>
            <span className="text-xs text-muted tabular-nums shrink-0 pt-1">
              {eligible.length} ready
            </span>
          </div>

          {currentCard ? (
            <FlipCard
              key={currentCard.id}
              flipped
              back={
                <div className="min-h-[160px] p-5 flex items-center justify-center">
                  <Layers className="w-6 h-6 text-accent" aria-hidden="true" />
                </div>
              }
              front={
                <div className="rounded-xl bg-raised border border-accent p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>Intensity {currentCard.intensity} of 3</span>
                    <span className="capitalize">{currentCard.tags.join(', ')}</span>
                  </div>
                  <p className="font-display text-2xl text-fg leading-snug">{currentCard.text}</p>
                  {currentPolicy === 'thompson_v1' && currentReasons.length > 0 && (
                    <div className="space-y-1.5 border-t border-line pt-2">
                      <button
                        type="button"
                        aria-expanded={showWhy}
                        onClick={() => setShowWhy((v) => !v)}
                        className="min-h-[44px] text-xs text-accent hover:text-fg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        Why this card?
                      </button>
                      {showWhy && (
                        <ul className="space-y-1 text-xs text-muted">
                          {currentReasons.map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="primary"
                      onClick={handleTalkAboutThis}
                      className="flex-1 min-w-[140px]"
                    >
                      {chosenId === currentCard.id ? (
                        <>
                          <Check className="w-4 h-4" /> Saved to talk about
                        </>
                      ) : (
                        <>
                          <MessageSquare className="w-4 h-4" /> Talk about this
                        </>
                      )}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        playGameSound('cardFlip');
                        handleDraw(eligible.length === 0, false);
                      }}
                      className="flex-1 min-w-[120px]"
                    >
                      <RefreshCw className="w-4 h-4" /> Another
                    </Button>
                  </div>
                  {pickCard && (
                    <div className="pt-1">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          playGameSound('cardFlip');
                          handleDraw(eligible.length === 0, true);
                        }}
                        className="w-full"
                      >
                        Draw random card
                      </Button>
                    </div>
                  )}
                </div>
              }
            />
          ) : eligible.length === 0 ? (
            <EmptyState
              icon={<Layers className="w-6 h-6" />}
              title="Every card in this deck was drawn recently"
              description={`Cards rest for ${CARD_NO_REPEAT_DAYS} days before repeating. Switch decks or draw a repeat.`}
              action={
                <Button variant="secondary" onClick={() => handleDraw(true, false)}>
                  Draw a repeat
                </Button>
              }
            />
          ) : (
            <div className="py-3 text-center space-y-3">
              <p className="text-xs text-muted">
                No card repeats within {CARD_NO_REPEAT_DAYS} days.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <Button variant="primary" onClick={() => handleDraw(false, false)}>
                  <Layers className="w-4 h-4" /> Draw a card
                </Button>
                {pickCard && (
                  <Button variant="secondary" onClick={() => handleDraw(false, true)}>
                    Draw random card
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      <Card className="space-y-3">
        <p className="text-xs text-accent">Recent draws</p>
        {deckHistory.length === 0 ? (
          <p className="text-xs text-muted">No cards drawn yet.</p>
        ) : (
          <ul className="space-y-2">
            {deckHistory.map((item, idx) => {
              const card = CARD_BY_ID.get(item.card_id);
              return (
                <li
                  key={`${item.card_id}-${item.occurred_at}-${idx}`}
                  className="rounded-xl bg-raised border border-line px-3.5 py-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="capitalize">{item.deck}</span>
                    <span className="tabular-nums">{item.local_date}</span>
                  </div>
                  <p className="text-xs text-fg">{card?.text ?? item.card_id}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
