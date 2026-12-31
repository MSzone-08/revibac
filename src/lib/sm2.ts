import type { CardMasteryStatus, CardRating, Flashcard } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialFlashcard(
  id: string,
  question: string,
  answer: string,
  sourceExcerpt: string,
  excerptVerified: boolean,
  extras?: {
    notion?: string;
    example?: string;
    trap?: string;
    favorite?: boolean;
  },
): Flashcard {
  return {
    id,
    question,
    answer,
    notion: extras?.notion,
    example: extras?.example,
    trap: extras?.trap,
    favorite: extras?.favorite ?? false,
    sourceExcerpt,
    excerptVerified,
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    lapses: 0,
    nextReviewAt: new Date().toISOString(),
    status: 'new',
  };
}

export function previewIntervalDays(card: Flashcard, rating: CardRating): number {
  if (rating === 'je_ne_sais_pas') {
    return 0;
  }
  if (rating === 'a_revoir') {
    if (card.intervalDays <= 1) return 1;
    return Math.max(1, Math.round(card.intervalDays * 0.6));
  }
  // 'je_sais'
  if (card.repetitions === 0) return 1;
  if (card.repetitions === 1) return 3;
  return Math.min(60, Math.max(4, Math.round(card.intervalDays * card.easeFactor)));
}

export function formatIntervalLabel(days: number, rating: CardRating): string {
  if (rating === 'je_ne_sais_pas' || days === 0) {
    return 'Dans cette session';
  }
  if (days === 1) return 'Demain';
  return `Dans ${days} jours`;
}

export function applyCardRating(card: Flashcard, rating: CardRating, now: Date = new Date()): Flashcard {
  const nextDays = previewIntervalDays(card, rating);

  if (rating === 'je_ne_sais_pas') {
    return {
      ...card,
      repetitions: 0,
      intervalDays: 0,
      easeFactor: Math.max(1.3, Number((card.easeFactor - 0.2).toFixed(2))),
      lapses: card.lapses + 1,
      lastRating: rating,
      lastReviewedAt: now.toISOString(),
      nextReviewAt: now.toISOString(),
      status: 'learning',
    };
  }

  if (rating === 'a_revoir') {
    const nextReview = new Date(now.getTime() + nextDays * DAY_MS);
    return {
      ...card,
      repetitions: Math.max(1, card.repetitions),
      intervalDays: nextDays,
      easeFactor: Math.max(1.3, Number((card.easeFactor - 0.08).toFixed(2))),
      lastRating: rating,
      lastReviewedAt: now.toISOString(),
      nextReviewAt: nextReview.toISOString(),
      status: 'review',
    };
  }

  // 'je_sais'
  const newReps = card.repetitions + 1;
  const nextReview = new Date(now.getTime() + nextDays * DAY_MS);
  const newStatus: CardMasteryStatus = nextDays >= 3 || newReps >= 2 ? 'mastered' : 'review';

  return {
    ...card,
    repetitions: newReps,
    intervalDays: nextDays,
    easeFactor: Math.min(3.0, Number((card.easeFactor + 0.1).toFixed(2))),
    lastRating: rating,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: nextReview.toISOString(),
    status: newStatus,
  };
}

export function isCardDue(card: Flashcard, now: Date = new Date()): boolean {
  if (card.status === 'new' || card.status === 'learning') return true;
  const nextTime = new Date(card.nextReviewAt).getTime();
  return nextTime <= now.getTime() + 60 * 1000;
}

export function isCardDifficult(card: Flashcard): boolean {
  return (
    card.lastRating === 'je_ne_sais_pas' ||
    card.lastRating === 'a_revoir' ||
    card.lapses > 0
  ) && card.status !== 'mastered';
}

export function formatShortDateFR(isoString?: string): string {
  if (!isoString) return 'Jamais';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const day = date.getDate();
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(date);
  return `${day === 1 ? '1er' : day} ${month}`;
}
