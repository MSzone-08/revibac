import type { PlanConfig, PlanSession, SessionKind, StudySheet, Subject } from '../types';
import { isCardDifficult, isCardDue } from './sm2';
import { parseISODateKey, toISODateKey } from './storage';

interface SubjectWeight {
  subject: Subject;
  sheetCount: number;
  difficultCards: number;
  dueCards: number;
  totalCards: number;
  masteredCards: number;
  targetSheetId?: string;
  weight: number;
}

export function buildRevisionPlan(config: PlanConfig, sheets: StudySheet[]): PlanSession[] {
  if (!config.examDate || config.subjects.length === 0) return [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const examDate = parseISODateKey(config.examDate);
  examDate.setHours(0, 0, 0, 0);

  const totalDays = Math.ceil((examDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  if (totalDays <= 0) return [];

  // Limit plan rendering to a crisp max of 90 days ahead
  const plannedDays = Math.min(90, totalDays);

  // Compute priority weight per subject based on real difficult/due flashcards
  const weights: SubjectWeight[] = config.subjects.map((subject) => {
    const subjectSheets = sheets.filter((s) => s.subject === subject);
    let totalCards = 0;
    let masteredCards = 0;
    let difficultCards = 0;
    let dueCards = 0;
    let hardestSheet: StudySheet | undefined;
    let hardestCount = -1;

    for (const sheet of subjectSheets) {
      let sheetDifficult = 0;
      for (const card of sheet.flashcards) {
        totalCards += 1;
        if (card.status === 'mastered') masteredCards += 1;
        if (isCardDifficult(card)) {
          difficultCards += 1;
          sheetDifficult += 1;
        }
        if (isCardDue(card)) dueCards += 1;
      }
      if (sheetDifficult > hardestCount) {
        hardestCount = sheetDifficult;
        hardestSheet = sheet;
      }
    }

    // Subjects with difficult cards get scheduled noticeably more often
    const weight = 1 + difficultCards * 0.45 + dueCards * 0.15 + (subjectSheets.length > 0 ? 0.25 : 0);
    return {
      subject,
      sheetCount: subjectSheets.length,
      difficultCards,
      dueCards,
      totalCards,
      masteredCards,
      targetSheetId: hardestSheet?.id ?? subjectSheets[0]?.id,
      weight,
    };
  });

  // Track cumulative scheduled slots so weighted round-robin spreads subjects evenly
  const scheduledCount = new Map<Subject, number>();
  for (const w of weights) scheduledCount.set(w.subject, 0);

  const dailyMinutes = Number(config.dailyMinutes);
  if (!Number.isFinite(dailyMinutes) || dailyMinutes <= 0) return [];

  const sessionsPerDay = dailyMinutes >= 75 ? 2 : 1;
  const durationPerSession =
    sessionsPerDay === 2 ? Math.round(dailyMinutes / 2) : dailyMinutes;

  const sessions: PlanSession[] = [];
  const kindCycle: SessionKind[] = ['fiche', 'flashcards', 'quiz'];
  const subjectRotationCursor = new Map<Subject, number>();

  for (let dayIdx = 0; dayIdx < plannedDays; dayIdx += 1) {
    const currentDate = new Date(today);
    currentDate.setDate(today.getDate() + dayIdx);
    const dateKey = toISODateKey(currentDate);
    const isFinalDay = dayIdx === plannedDays - 1;
    const isLastThreeDays = dayIdx >= plannedDays - 3 && plannedDays >= 4;

    if (isFinalDay) {
      // Gentle recap day before the exam
      const topSubjects = [...weights].sort((a, b) => b.difficultCards - a.difficultCards).slice(0, 2);
      const label =
        topSubjects.length > 0
          ? `Relecture calme : ${topSubjects.map((s) => s.subject).join(' et ')}`
          : 'Relecture calme des essentiels';
      sessions.push({
        id: `${dateKey}-bilan`,
        date: dateKey,
        subject: topSubjects[0]?.subject ?? config.subjects[0],
        kind: 'bilan',
        durationMinutes: Math.min(45, dailyMinutes),
        label,
        detail: 'Parcours rapide de tes définitions et dates clés, puis repos avant le jour J.',
        sheetId: topSubjects[0]?.targetSheetId,
        priority: 'normal',
      });
      continue;
    }

    const usedToday = new Set<Subject>();

    for (let slot = 0; slot < sessionsPerDay; slot += 1) {
      // Pick the subject most behind its ideal weighted share
      let best: SubjectWeight = weights[0];
      let bestScore = -Infinity;

      for (const w of weights) {
        if (usedToday.has(w.subject) && weights.length > 1) continue;
        const count = scheduledCount.get(w.subject) ?? 0;
        const score = w.weight / (count + 0.5);
        if (score > bestScore) {
          bestScore = score;
          best = w;
        }
      }

      usedToday.add(best.subject);
      const prevCount = scheduledCount.get(best.subject) ?? 0;
      scheduledCount.set(best.subject, prevCount + 1);

      const cursor = subjectRotationCursor.get(best.subject) ?? 0;
      subjectRotationCursor.set(best.subject, cursor + 1);

      let kind: SessionKind = kindCycle[cursor % kindCycle.length];
      let label = '';
      let detail = '';
      let priority: 'normal' | 'high' = 'normal';

      if (best.difficultCards > 0 && (cursor % 2 === 0 || isLastThreeDays)) {
        kind = 'difficile';
        priority = 'high';
        label = `Cartes difficiles · ${best.subject}`;
        detail =
          best.difficultCards === 1
            ? '1 carte à consolider en priorité pour éviter de l’oublier.'
            : `${best.difficultCards} cartes à consolider en priorité pour éviter de les oublier.`;
      } else if (best.sheetCount === 0) {
        kind = 'fiche';
        label = `Créer et lire ta fiche · ${best.subject}`;
        detail = 'Colle un chapitre de cours pour générer ta fiche, tes flashcards et ton quiz.';
      } else if (kind === 'flashcards') {
        label = `Flashcards · ${best.subject}`;
        detail =
          best.dueCards > 0
            ? `${best.dueCards} carte${best.dueCards > 1 ? 's' : ''} programmée${best.dueCards > 1 ? 's' : ''} en répétition espacée.`
            : 'Session rapide de consolidation sur les notions essentielles.';
      } else if (kind === 'quiz') {
        label = `Quiz d’entraînement · ${best.subject}`;
        detail = 'Vérifie tes acquis avec correction immédiate et extraits de cours.';
      } else {
        label = `Relecture de fiche · ${best.subject}`;
        detail = 'Revois les définitions, repères et idées clés du chapitre.';
      }

      sessions.push({
        id: `${dateKey}-${slot}-${best.subject}`,
        date: dateKey,
        subject: best.subject,
        kind,
        durationMinutes: durationPerSession,
        label,
        detail,
        sheetId: best.targetSheetId,
        priority,
      });
    }
  }

  return sessions;
}

export function formatDayHeadingFR(dateKey: string): string {
  const date = parseISODateKey(dateKey);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((date.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));

  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(date);
  const day = date.getDate();
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(date);
  const dayLabel = day === 1 ? '1er' : String(day);
  const formatted = `${weekday} ${dayLabel} ${month}`;

  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  if (diff === 0) return `Aujourd’hui · ${capitalized}`;
  if (diff === 1) return `Demain · ${capitalized}`;
  return capitalized;
}
