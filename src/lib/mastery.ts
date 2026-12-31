import type {
  MindMapBranch,
  MindMapData,
  NotionMastery,
  QuizQuestion,
  StudySheet,
} from '../types';

export function normalizeTextForCompare(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`"«»“”.,;:!?()[\]{}\-–—_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'd', 'l',
  'et', 'ou', 'est', 'sont', 'a', 'au', 'aux', 'en', 'dans',
  'pour', 'par', 'sur', 'avec', 'sans', 'plus', 'moins', 'tres',
  'qui', 'que', 'quoi', 'dont', 'ce', 'cette', 'ces', 'se', 'sa',
  'son', 'ses', 'il', 'elle', 'ils', 'elles', 'nous', 'vous', 'on',
  'ne', 'pas', 'car', 'donc', 'mais', 'comme', 'tout', 'tous', 'etre',
  'avoir', 'faire', 'c', 'qu', 'n', 's', 'y',
]);

function extractContentTokens(text: string): string[] {
  return normalizeTextForCompare(text)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export function evaluateShortAnswer(
  userInput: string,
  expectedAnswer?: string,
  acceptedAnswers?: string[],
): boolean {
  const normalizedUser = normalizeTextForCompare(userInput);
  if (!normalizedUser) return false;

  const candidates = [expectedAnswer, ...(acceptedAnswers || [])]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => normalizeTextForCompare(s));

  if (candidates.length === 0) return false;

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (normalizedUser === candidate) return true;
    // Allow minor article / wrapper words around exact answer
    if (
      candidate.length >= 4 &&
      (normalizedUser.includes(candidate) ||
        (normalizedUser.length >= Math.max(4, Math.floor(candidate.length * 0.78)) &&
          candidate.includes(normalizedUser)))
    ) {
      return true;
    }

    const expectedTokens = extractContentTokens(candidate);
    if (expectedTokens.length > 0) {
      const userTokens = new Set(extractContentTokens(normalizedUser));
      let matched = 0;
      for (const token of expectedTokens) {
        if (userTokens.has(token)) {
          matched += 1;
        } else {
          // Simple prefix match for singular/plural or slight verb variation
          for (const u of userTokens) {
            if (token.length >= 5 && u.length >= 5 && (u.startsWith(token.slice(0, 5)) || token.startsWith(u.slice(0, 5)))) {
              matched += 1;
              break;
            }
          }
        }
      }
      if (matched / expectedTokens.length >= 0.7) {
        return true;
      }
    }
  }

  return false;
}

export interface ExplainEvaluation {
  coveredIdeas: string[];
  missedIdeas: string[];
  ratio: number; // 0..1
  suggestedCorrect: boolean;
}

export function evaluateExplainAnswer(
  userInput: string,
  expectedAnswer?: string,
  keyIdeas?: string[],
): ExplainEvaluation {
  const ideas =
    keyIdeas && keyIdeas.length > 0
      ? keyIdeas
      : expectedAnswer
        ? [expectedAnswer]
        : [];

  const normalizedUser = normalizeTextForCompare(userInput);
  const userTokens = new Set(extractContentTokens(normalizedUser));

  if (ideas.length === 0 || normalizedUser.length < 6) {
    return {
      coveredIdeas: [],
      missedIdeas: ideas,
      ratio: 0,
      suggestedCorrect: false,
    };
  }

  const coveredIdeas: string[] = [];
  const missedIdeas: string[] = [];

  for (const idea of ideas) {
    const tokens = extractContentTokens(idea);
    if (tokens.length === 0) {
      coveredIdeas.push(idea);
      continue;
    }
    let hits = 0;
    for (const token of tokens) {
      if (userTokens.has(token)) {
        hits += 1;
      } else if (token.length >= 5) {
        const stem = token.slice(0, 5);
        for (const u of userTokens) {
          if (u.startsWith(stem)) {
            hits += 1;
            break;
          }
        }
      }
    }
    const threshold = tokens.length <= 2 ? 0.5 : 0.45;
    if (hits / tokens.length >= threshold) {
      coveredIdeas.push(idea);
    } else {
      missedIdeas.push(idea);
    }
  }

  const ratio = ideas.length > 0 ? coveredIdeas.length / ideas.length : 0;
  return {
    coveredIdeas,
    missedIdeas,
    ratio,
    suggestedCorrect: ratio >= 0.5,
  };
}

export function getQuestionTypeLabel(q: QuizQuestion): string {
  switch (q.type) {
    case 'vrai_faux':
      return 'Vrai / Faux';
    case 'ouverte':
      return 'Question ouverte';
    case 'trous':
      return 'Texte à trous';
    case 'explique':
      return 'Explique avec tes mots';
    case 'qcm':
    default:
      return 'QCM';
  }
}

export function getDifficultyLabel(difficulty?: QuizQuestion['difficulty']): string {
  switch (difficulty) {
    case 'facile':
      return 'Facile';
    case 'difficile':
      return 'Difficile';
    case 'moyen':
    default:
      return 'Moyen';
  }
}

export function updateNotionMastery(
  currentMap: Record<string, NotionMastery> | undefined,
  rawNotion: string | undefined,
  isCorrect: boolean,
): Record<string, NotionMastery> {
  const notion = (rawNotion || 'Général').trim() || 'Général';
  const nextMap: Record<string, NotionMastery> = { ...(currentMap || {}) };
  const prev = nextMap[notion];

  const correct = (prev?.correct ?? 0) + (isCorrect ? 1 : 0);
  const total = (prev?.total ?? 0) + 1;
  // Blend accuracy with smooth movement so mastery rises clearly on right answers
  const prevScore = prev?.score ?? (isCorrect ? 40 : 0);
  const rawPct = Math.round((correct / total) * 100);
  const nextScore = prev
    ? isCorrect
      ? Math.min(100, Math.max(rawPct, prevScore + 12))
      : Math.max(0, Math.min(rawPct, prevScore - 6))
    : isCorrect
      ? 60
      : 15;

  nextMap[notion] = {
    correct,
    total,
    score: Math.max(0, Math.min(100, Math.round(nextScore))),
    updatedAt: new Date().toISOString(),
  };

  return nextMap;
}

export function getSortedNotionMasteryEntries(
  map: Record<string, NotionMastery> | undefined,
): Array<[string, NotionMastery]> {
  if (!map) return [];
  return Object.entries(map).sort((a, b) => a[1].score - b[1].score);
}

export function getAverageNotionMastery(
  map: Record<string, NotionMastery> | undefined,
): number | null {
  if (!map) return null;
  const entries = Object.values(map);
  if (entries.length === 0) return null;
  const sum = entries.reduce((acc, item) => acc + item.score, 0);
  return Math.round(sum / entries.length);
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Derive a clean fallback mind map strictly from a legacy sheet's own saved content
export function buildFallbackMindMap(sheet: StudySheet): MindMapData {
  if (sheet.mindMap && sheet.mindMap.branches.length > 0) {
    return sheet.mindMap;
  }

  const branches: MindMapBranch[] = sheet.sections.map((section, idx) => ({
    id: `fallback-branch-${idx}`,
    label: section.heading,
    colorIndex: idx % 7,
    definition: section.keyPoints[0] || section.heading,
    sourceExcerpt: '',
    excerptVerified: false,
    children: section.keyPoints.slice(0, 5).map((pt, cIdx) => ({
      id: `fallback-sub-${idx}-${cIdx}`,
      label: pt.length > 48 ? `${pt.slice(0, 45).trim()}…` : pt,
      detail: pt,
    })),
  }));

  if (sheet.definitions.length > 0) {
    branches.push({
      id: 'fallback-defs',
      label: 'Définitions clés',
      colorIndex: branches.length % 7,
      definition: `${sheet.definitions.length} notion${sheet.definitions.length > 1 ? 's' : ''} définie${sheet.definitions.length > 1 ? 's' : ''} dans le cours.`,
      sourceExcerpt: sheet.definitions[0].sourceExcerpt || '',
      excerptVerified: sheet.definitions[0].excerptVerified,
      children: sheet.definitions.slice(0, 6).map((def, idx) => ({
        id: `fallback-def-${idx}`,
        label: def.term,
        detail: def.definition,
        sourceExcerpt: def.sourceExcerpt,
        excerptVerified: def.excerptVerified,
      })),
    });
  }

  if (sheet.datesAndFormulas.length > 0) {
    branches.push({
      id: 'fallback-dates',
      label: 'Repères & formules',
      colorIndex: branches.length % 7,
      definition: `${sheet.datesAndFormulas.length} repère${sheet.datesAndFormulas.length > 1 ? 's' : ''} issu${sheet.datesAndFormulas.length > 1 ? 's' : ''} du cours.`,
      sourceExcerpt: sheet.datesAndFormulas[0].sourceExcerpt || '',
      excerptVerified: sheet.datesAndFormulas[0].excerptVerified,
      children: sheet.datesAndFormulas.slice(0, 6).map((item, idx) => ({
        id: `fallback-date-${idx}`,
        label: `${item.label} : ${item.value}`,
        detail: `${item.label} — ${item.value}`,
        sourceExcerpt: item.sourceExcerpt,
        excerptVerified: item.excerptVerified,
      })),
    });
  }

  return {
    centralTopic: sheet.title,
    branches,
  };
}
