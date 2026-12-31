import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Lightbulb,
  RotateCcw,
  Shuffle,
  Star,
  X,
} from 'lucide-react';
import { shuffleArray } from '../lib/mastery';
import {
  applyCardRating,
  formatIntervalLabel,
  formatShortDateFR,
  isCardDue,
  previewIntervalDays,
} from '../lib/sm2';
import type { CardRating, Flashcard } from '../types';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface FlashcardsSessionProps {
  cards: Flashcard[];
  onRateCard: (updatedCard: Flashcard) => void;
  onToggleFavorite: (cardId: string) => void;
  onJumpToSource: (excerpt: string) => void;
}

type SessionMode = 'due' | 'favorites' | 'bachotage';

export function FlashcardsSession({
  cards,
  onRateCard,
  onToggleFavorite,
  onJumpToSource,
}: FlashcardsSessionProps) {
  const [selectedNotion, setSelectedNotion] = useState<string>('all');
  const [mode, setMode] = useState<SessionMode>(() =>
    cards.some((c) => isCardDue(c)) ? 'due' : 'bachotage',
  );
  const [isShuffled, setIsShuffled] = useState(false);

  const notions = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const c of cards) {
      const n = (c.notion || '').trim();
      if (n && !seen.has(n)) {
        seen.add(n);
        ordered.push(n);
      }
    }
    return ordered;
  }, [cards]);

  const notionFilteredCards = useMemo(() => {
    if (selectedNotion === 'all') return cards;
    return cards.filter((c) => (c.notion || 'Général') === selectedNotion);
  }, [cards, selectedNotion]);

  const getPoolForMode = useCallback(
    (nextMode: SessionMode, pool: Flashcard[]) => {
      if (nextMode === 'favorites') return pool.filter((c) => !!c.favorite);
      if (nextMode === 'due') return pool.filter((c) => isCardDue(c));
      return pool; // 'bachotage': all cards back to back
    },
    [],
  );

  const [initialDeckIds, setInitialDeckIds] = useState<string[]>(() => {
    const due = cards.filter((c) => isCardDue(c));
    return (due.length > 0 ? due : cards).map((c) => c.id);
  });
  const [queueIds, setQueueIds] = useState<string[]>(() => {
    const due = cards.filter((c) => isCardDue(c));
    return (due.length > 0 ? due : cards).map((c) => c.id);
  });
  const [requeuedIds, setRequeuedIds] = useState<string[]>([]);
  const [isFlipped, setIsFlipped] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<{
    rating: CardRating;
    message: string;
  } | null>(null);
  const [sessionStats, setSessionStats] = useState({
    je_sais: 0,
    a_revoir: 0,
    je_ne_sais_pas: 0,
  });
  const [completedCount, setCompletedCount] = useState(0);
  const [initialTotal, setInitialTotal] = useState(() => {
    const due = cards.filter((c) => isCardDue(c));
    return (due.length > 0 ? due : cards).length;
  });

  const dueCount = useMemo(
    () => notionFilteredCards.filter((c) => isCardDue(c)).length,
    [notionFilteredCards],
  );
  const favoriteCount = useMemo(
    () => notionFilteredCards.filter((c) => !!c.favorite).length,
    [notionFilteredCards],
  );
  const masteredCount = useMemo(
    () => cards.filter((c) => c.status === 'mastered').length,
    [cards],
  );

  const cardMap = useMemo(() => {
    const map = new Map<string, Flashcard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const cardNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    initialDeckIds.forEach((id, idx) => map.set(id, idx + 1));
    return map;
  }, [initialDeckIds]);

  const startSession = useCallback(
    (nextMode: SessionMode, nextNotion: string = selectedNotion, shuffleDeck = isShuffled) => {
      const pool =
        nextNotion === 'all'
          ? cards
          : cards.filter((c) => (c.notion || 'Général') === nextNotion);
      let nextIds = getPoolForMode(nextMode, pool).map((c) => c.id);
      if (shuffleDeck && nextIds.length > 1) {
        nextIds = shuffleArray(nextIds);
      }
      setMode(nextMode);
      setSelectedNotion(nextNotion);
      setIsShuffled(shuffleDeck);
      setInitialDeckIds(nextIds);
      setQueueIds(nextIds);
      setRequeuedIds([]);
      setInitialTotal(nextIds.length);
      setCompletedCount(0);
      setIsFlipped(false);
      setLastFeedback(null);
      setSessionStats({ je_sais: 0, a_revoir: 0, je_ne_sais_pas: 0 });
    },
    [cards, getPoolForMode, isShuffled, selectedNotion],
  );

  const handleShuffleNow = () => {
    if (queueIds.length <= 1) {
      startSession(mode, selectedNotion, !isShuffled);
      return;
    }
    const shuffled = shuffleArray(queueIds);
    setIsShuffled(true);
    setQueueIds(shuffled);
    setIsFlipped(false);
  };

  const currentCardId = queueIds[0];
  const currentCard = currentCardId ? cardMap.get(currentCardId) : undefined;
  const displayedCardNumber = currentCard
    ? cardNumberMap.get(currentCard.id) ?? 1
    : 0;
  const isCurrentCardReprise = currentCard
    ? requeuedIds.includes(currentCard.id)
    : false;

  const handleRate = useCallback(
    (rating: CardRating) => {
      if (!currentCard) return;
      const updated = applyCardRating(currentCard, rating);
      onRateCard(updated);

      if (rating === 'je_sais') {
        if (updated.status === 'mastered') {
          setLastFeedback({
            rating,
            message:
              currentCard.status === 'mastered'
                ? `Parfait ! Cette carte reste maîtrisée jusqu’au ${formatShortDateFR(updated.nextReviewAt)}.`
                : 'Bravo ! Cette carte est maintenant maîtrisée.',
          });
        } else {
          const remaining = Math.max(1, 2 - updated.repetitions);
          setLastFeedback({
            rating,
            message: `Bien joué ! Réussis-la encore ${remaining} fois (prochaine révision : ${updated.intervalDays === 1 ? 'demain' : `dans ${updated.intervalDays} jours`}) pour qu’elle devienne maîtrisée.`,
          });
        }
      } else if (rating === 'a_revoir') {
        const remaining = Math.max(1, 2 - updated.repetitions);
        setLastFeedback({
          rating,
          message: `Noté ! Elle reviendra ${updated.intervalDays === 1 ? 'demain' : `dans ${updated.intervalDays} jours`}. Il faudra encore ${remaining} « Je sais » pour la maîtriser.`,
        });
      } else {
        setLastFeedback({
          rating,
          message:
            'Pas de souci ! Elle reviendra dans cette session. Réussis-la ensuite 2 fois en « Je sais » pour la maîtriser.',
        });
      }

      setSessionStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
      setIsFlipped(false);

      setQueueIds((prev) => {
        const rest = prev.slice(1);
        if (rating === 'je_ne_sais_pas') {
          const insertAt = Math.min(rest.length, 2);
          rest.splice(insertAt, 0, currentCard.id);
          return rest;
        }
        setCompletedCount((c) => c + 1);
        return rest;
      });

      if (rating === 'je_ne_sais_pas') {
        setRequeuedIds((prev) =>
          prev.includes(currentCard.id) ? prev : [...prev, currentCard.id],
        );
      } else {
        setRequeuedIds((prev) => prev.filter((id) => id !== currentCard.id));
      }
    },
    [currentCard, onRateCard],
  );

  // Keyboard shortcuts: Space to flip, 1/2/3 to rate
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!currentCard) return;

      if (event.code === 'Space') {
        event.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (isFlipped && event.key === '1') {
        event.preventDefault();
        handleRate('je_ne_sais_pas');
      } else if (isFlipped && event.key === '2') {
        event.preventDefault();
        handleRate('a_revoir');
      } else if (isFlipped && event.key === '3') {
        event.preventDefault();
        handleRate('je_sais');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, isFlipped, handleRate]);

  // Group all cards by notion for the overview list below
  const groupedCards = useMemo(() => {
    const map = new Map<string, Flashcard[]>();
    for (const card of notionFilteredCards) {
      const key = (card.notion || '').trim() || 'Notions du cours';
      const list = map.get(key) ?? [];
      list.push(card);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [notionFilteredCards]);

  const progressPct =
    initialTotal > 0 ? Math.min(100, Math.round((completedCount / initialTotal) * 100)) : 100;

  return (
    <div className="space-y-6">
      {/* Mode bar & progress summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg w-fit overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => startSession('due')}
              className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'due'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              À revoir ({dueCount})
            </button>
            <button
              type="button"
              onClick={() => startSession('favorites')}
              className={`min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'favorites'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <Star className="w-3.5 h-3.5" aria-hidden="true" />
              Favoris ({favoriteCount})
            </button>
            <button
              type="button"
              onClick={() => startSession('bachotage')}
              className={`min-h-[38px] px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'bachotage'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              Bachotage ({notionFilteredCards.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleShuffleNow}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            Mélanger
          </button>
        </div>

        <div className="text-sm text-[#6B7280] tabular-nums lg:text-right">
          <div>
            <strong className="text-[#111827]">
              {masteredCount} / {cards.length}
            </strong>{' '}
            {cards.length > 1 ? 'maîtrisées' : 'maîtrisée'}
          </div>
          <p className="text-xs text-[#6B7280]/80 mt-0.5">
            Maîtrisée après 2 « Je sais »
          </p>
        </div>
      </div>

      {/* Notion filter bar when notions are present */}
      {notions.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs text-[#6B7280] shrink-0">Notion :</span>
          <button
            type="button"
            onClick={() => startSession(mode, 'all')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
              selectedNotion === 'all'
                ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#9CA3AF]'
            }`}
          >
            Toutes ({cards.length})
          </button>
          {notions.map((notion) => {
            const count = cards.filter((c) => c.notion === notion).length;
            const active = selectedNotion === notion;
            return (
              <button
                key={notion}
                type="button"
                onClick={() => startSession(mode, notion)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                    : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#9CA3AF]'
                }`}
              >
                {notion} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Progress bar */}
      {initialTotal > 0 && (
        <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#1D4ED8] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Active Flashcard or Completion Screen */}
      {currentCard ? (
        <div className="max-w-2xl mx-auto">
          {lastFeedback && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-4 px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center gap-2 animate-fade-in ${
                lastFeedback.rating === 'je_sais'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                  : lastFeedback.rating === 'a_revoir'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              {lastFeedback.rating === 'je_sais' ? (
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : lastFeedback.rating === 'a_revoir' ? (
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{lastFeedback.message}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 text-xs text-[#6B7280] mb-3 tabular-nums">
            <span>
              Carte {displayedCardNumber} sur {initialTotal}
              {mode === 'bachotage' ? ' · Bachotage' : ''}
              {isCurrentCardReprise ? ' · Reprise' : ''}
            </span>
            <span>
              {currentCard.status === 'mastered'
                ? 'Maîtrisée'
                : currentCard.status === 'learning'
                  ? 'À réviser maintenant'
                  : currentCard.status === 'review'
                    ? `Prochaine révision : ${formatShortDateFR(currentCard.nextReviewAt)}`
                    : 'Nouvelle carte'}
            </span>
          </div>

          {/* Flip Card — CSS Grid stacked faces so detailed back never clips on mobile */}
          <div className="flashcard-scene">
            <div
              onClick={() => setIsFlipped((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && e.key === 'Enter') {
                  e.preventDefault();
                  setIsFlipped((prev) => !prev);
                }
              }}
              tabIndex={0}
              aria-label={
                isFlipped
                  ? 'Réponse affichée. Touche pour revenir à la question.'
                  : 'Touche pour retourner la carte et voir la réponse.'
              }
              className={`flashcard-inner grid cursor-pointer ${
                isFlipped ? 'is-flipped' : ''
              }`}
            >
              {/* Front Face (Question) */}
              <div className="flashcard-face col-start-1 row-start-1 min-h-[300px] sm:min-h-[340px] bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#6B7280] truncate">
                    {currentCard.notion ? `${currentCard.notion} · Question` : 'Question'}
                  </span>
                  <button
                    type="button"
                    aria-label={
                      currentCard.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(currentCard.id);
                    }}
                    className={`p-2 -mr-2 rounded-lg transition-colors cursor-pointer ${
                      currentCard.favorite
                        ? 'text-[#D97706]'
                        : 'text-[#9CA3AF] hover:text-[#D97706]'
                    }`}
                  >
                    <Star
                      className="w-5 h-5"
                      fill={currentCard.favorite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>

                <p className="font-display text-xl sm:text-2xl font-semibold text-[#111827] leading-snug text-center my-8">
                  {currentCard.question}
                </p>

                <div className="text-center text-xs text-[#6B7280]">
                  Touche la carte ou appuie sur Espace pour retourner
                </div>
              </div>

              {/* Back Face (Detailed Answer + Example + Trap + Verbatim Course Excerpt) */}
              <div className="flashcard-face flashcard-back col-start-1 row-start-1 min-h-[300px] sm:min-h-[340px] bg-white border border-[#BFDBFE] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#1D4ED8] truncate">
                    {currentCard.notion ? `${currentCard.notion} · Réponse` : 'Réponse'}
                  </span>
                  <button
                    type="button"
                    aria-label={
                      currentCard.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(currentCard.id);
                    }}
                    className={`p-2 -mr-2 rounded-lg transition-colors cursor-pointer ${
                      currentCard.favorite
                        ? 'text-[#D97706]'
                        : 'text-[#9CA3AF] hover:text-[#D97706]'
                    }`}
                  >
                    <Star
                      className="w-5 h-5"
                      fill={currentCard.favorite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>

                <div className="my-5 space-y-4">
                  <p className="text-base sm:text-lg font-medium text-[#111827] leading-relaxed">
                    {currentCard.answer}
                  </p>

                  {currentCard.example && (
                    <div className="rounded-xl bg-[#EFF6FF]/70 border border-[#DBEAFE] px-4 py-3 text-sm text-[#1E3A8A] flex items-start gap-2.5">
                      <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-[#1D4ED8]" aria-hidden="true" />
                      <div>
                        <span className="font-semibold">Exemple du cours : </span>
                        {currentCard.example}
                      </div>
                    </div>
                  )}

                  {currentCard.trap && (
                    <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-sm text-[#92400E] flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" aria-hidden="true" />
                      <div>
                        <span className="font-semibold">Piège fréquent : </span>
                        {currentCard.trap}
                      </div>
                    </div>
                  )}

                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="cursor-default"
                  >
                    <SourceExcerptBlock
                      excerpt={currentCard.sourceExcerpt}
                      verified={currentCard.excerptVerified}
                      onJumpToSource={onJumpToSource}
                      compact
                    />
                  </div>
                </div>

                <div className="text-center text-xs text-[#6B7280]">
                  Comment évalues-tu ta maîtrise ?
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          {!isFlipped ? (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setIsFlipped(true)}
                className="w-full sm:w-auto min-h-[50px] px-7 py-3 text-sm sm:text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                Voir la réponse
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 animate-fade-in">
              <button
                type="button"
                onClick={() => handleRate('je_ne_sais_pas')}
                className="min-h-[60px] flex flex-col items-center justify-center p-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <X className="w-4 h-4" />
                  Je ne sais pas
                </span>
                <span className="mt-1 text-xs text-[#991B1B]/80 tabular-nums">
                  {formatIntervalLabel(
                    previewIntervalDays(currentCard, 'je_ne_sais_pas'),
                    'je_ne_sais_pas',
                  )}{' '}
                  · [1]
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleRate('a_revoir')}
                className="min-h-[60px] flex flex-col items-center justify-center p-3.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#92400E] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <Clock className="w-4 h-4" />
                  À revoir
                </span>
                <span className="mt-1 text-xs text-[#92400E]/80 tabular-nums">
                  {formatIntervalLabel(
                    previewIntervalDays(currentCard, 'a_revoir'),
                    'a_revoir',
                  )}{' '}
                  · [2]
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleRate('je_sais')}
                className="min-h-[60px] flex flex-col items-center justify-center p-3.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <Check className="w-4 h-4" />
                  Je sais
                </span>
                <span className="mt-1 text-xs text-[#065F46]/80 tabular-nums">
                  {formatIntervalLabel(
                    previewIntervalDays(currentCard, 'je_sais'),
                    'je_sais',
                  )}{' '}
                  · [3]
                </span>
              </button>
            </div>
          )}

          {/* Full deck grouped by notion */}
          <div className="mt-10 pt-6 border-t border-[#E5E7EB] space-y-5">
            <h3 className="text-sm font-semibold text-[#111827]">
              Toutes les cartes ({notionFilteredCards.length}) regroupées par notion
            </h3>
            {groupedCards.map(([notionName, list]) => (
              <div key={notionName} className="space-y-2">
                <p className="text-xs font-semibold text-[#1D4ED8]">
                  {notionName} ({list.length})
                </p>
                <div className="divide-y divide-[#F1F3F6] bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
                  {list.map((card) => (
                    <div
                      key={card.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                    >
                      <p className="text-[#111827] font-medium truncate flex-1">
                        {card.question}
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-label={
                            card.favorite
                              ? `Retirer « ${card.question} » des favoris`
                              : `Mettre « ${card.question} » en favori`
                          }
                          onClick={() => onToggleFavorite(card.id)}
                          className={`p-1.5 rounded-md cursor-pointer ${
                            card.favorite
                              ? 'text-[#D97706]'
                              : 'text-[#9CA3AF] hover:text-[#D97706]'
                          }`}
                        >
                          <Star
                            className="w-4 h-4"
                            fill={card.favorite ? 'currentColor' : 'none'}
                          />
                        </button>
                        <div className="hidden sm:flex text-xs text-[#6B7280] items-center gap-2 tabular-nums">
                          <span
                            className={
                              card.status === 'mastered'
                                ? 'text-[#047857] font-medium'
                                : card.status === 'learning'
                                  ? 'text-[#B91C1C] font-medium'
                                  : card.status === 'review'
                                    ? 'text-[#B45309] font-medium'
                                    : 'text-[#6B7280]'
                            }
                          >
                            {card.status === 'mastered'
                              ? 'Maîtrisée'
                              : card.status === 'learning'
                                ? 'Difficile'
                                : card.status === 'review'
                                  ? 'À revoir'
                                  : 'Nouvelle'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isCardDue(card)
                              ? 'Aujourd’hui'
                              : `Le ${formatShortDateFR(card.nextReviewAt)}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Empty / Completed screen */
        <div className="max-w-xl mx-auto bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center animate-fade-in">
          <div className="w-12 h-12 rounded-full bg-[#ECFDF5] text-[#047857] flex items-center justify-center mx-auto mb-4">
            {mode === 'favorites' && favoriteCount === 0 ? (
              <Star className="w-6 h-6" />
            ) : (
              <Check className="w-6 h-6" />
            )}
          </div>
          <h3 className="font-display text-2xl font-bold text-[#111827]">
            {mode === 'favorites' && favoriteCount === 0
              ? 'Aucune carte en favori'
              : completedCount > 0
                ? 'Bravo, session terminée !'
                : 'Toutes tes cartes sont à jour'}
          </h3>
          <p className="mt-2 text-sm text-[#4B5563] leading-relaxed">
            {mode === 'favorites' && favoriteCount === 0
              ? 'Touche l’étoile sur une carte pour la garder dans tes favoris et la retrouver ici rapidement.'
              : completedCount > 0
                ? completedCount === 1
                  ? 'Tu viens de réviser 1 carte. Elle reviendra automatiquement au bon moment.'
                  : `Tu viens de réviser ${completedCount} cartes. Elles reviendront automatiquement au bon moment.`
                : 'Aucune carte n’est prévue pour aujourd’hui dans ce filtre. Tu peux lancer le mode Bachotage pour tout revoir d’affilée.'}
          </p>

          {completedCount > 0 && (
            <div className="mt-6 grid grid-cols-3 gap-3 text-center pt-5 border-t border-[#F1F3F6] tabular-nums">
              <div>
                <p className="font-display text-2xl font-bold text-[#047857]">
                  {sessionStats.je_sais}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">Je sais</p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold text-[#B45309]">
                  {sessionStats.a_revoir}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">À revoir</p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold text-[#B91C1C]">
                  {sessionStats.je_ne_sais_pas}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">Reprises</p>
              </div>
            </div>
          )}

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => startSession('bachotage', selectedNotion, false)}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Lancer le mode Bachotage
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
