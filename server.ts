import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import mammoth from 'mammoth';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { extractText } from 'unpdf';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SUBJECTS = new Set([
  'Histoire-Géographie',
  'Français',
  'Philosophie',
  'Mathématiques',
  'Physique-Chimie',
  'SVT',
  'SES',
  'Langues',
]);

const ALLOWED_GRADES = new Set(['Seconde', 'Première', 'Terminale']);

const FICHE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Titre court et clair du chapitre, basé uniquement sur le cours fourni.',
    },
    summary: {
      type: 'string',
      description: 'Synthèse encourageante en 2 à 3 phrases fidèles au cours.',
    },
    sections: {
      type: 'array',
      description: '3 à 5 parties structurées de la fiche de révision.',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'Titre clair de la partie.' },
          keyPoints: {
            type: 'array',
            items: { type: 'string' },
            description: '2 à 5 idées essentielles concises tirées du texte.',
          },
        },
        required: ['heading', 'keyPoints'],
      },
    },
    definitions: {
      type: 'array',
      description: 'Notions et définitions explicitement présentes dans le texte (0 à 8).',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          definition: { type: 'string' },
          sourceExcerpt: {
            type: 'string',
            description: 'Citation exacte et mot pour mot du cours justifiant cette définition.',
          },
        },
        required: ['term', 'definition', 'sourceExcerpt'],
      },
    },
    datesAndFormulas: {
      type: 'array',
      description: 'Dates, repères, chiffres clés ou formules présents dans le texte (0 à 8).',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Événement, grandeur ou notion.' },
          value: { type: 'string', description: 'Date, valeur ou formule exacte tirée du cours.' },
          kind: {
            type: 'string',
            enum: ['date', 'formule', 'repere'],
          },
          sourceExcerpt: {
            type: 'string',
            description: 'Citation exacte et mot pour mot du cours contenant ce repère.',
          },
        },
        required: ['label', 'value', 'kind', 'sourceExcerpt'],
      },
    },
  },
  required: ['title', 'summary', 'sections', 'definitions', 'datesAndFormulas'],
};

const MINDMAP_SCHEMA = {
  type: 'object',
  properties: {
    centralTopic: {
      type: 'string',
      description: 'Thème central court du chapitre (2 à 6 mots).',
    },
    branches: {
      type: 'array',
      description: '4 à 7 grandes notions / branches principales issues uniquement du cours.',
      items: {
        type: 'object',
        properties: {
          label: {
            type: 'string',
            description: 'Nom court de la grande notion (2 à 5 mots).',
          },
          definition: {
            type: 'string',
            description: 'Explication ou définition claire et fidèle au cours (1 à 3 phrases).',
          },
          example: {
            type: 'string',
            description: 'Exemple concret tiré du cours (ou chaîne vide si absent).',
          },
          sourceExcerpt: {
            type: 'string',
            description: 'Extrait exact mot pour mot copié du cours (6 à 35 mots).',
          },
          children: {
            type: 'array',
            description: '2 à 5 sous-branches / idées importantes rattachées à cette notion.',
            items: {
              type: 'object',
              properties: {
                label: {
                  type: 'string',
                  description: 'Mots-clés courts (2 à 6 mots).',
                },
                detail: {
                  type: 'string',
                  description: 'Précision ou définition fidèle au cours (1 à 2 phrases).',
                },
                example: {
                  type: 'string',
                  description: 'Exemple issu du cours si présent (sinon chaîne vide).',
                },
                sourceExcerpt: {
                  type: 'string',
                  description: 'Extrait exact mot pour mot copié du cours si disponible (sinon chaîne vide).',
                },
              },
              required: ['label', 'detail', 'example', 'sourceExcerpt'],
            },
          },
        },
        required: ['label', 'definition', 'example', 'sourceExcerpt', 'children'],
      },
    },
  },
  required: ['centralTopic', 'branches'],
};

const FLASHCARDS_SCHEMA = {
  type: 'object',
  properties: {
    flashcards: {
      type: 'array',
      description: 'Au moins 20 flashcards détaillées quand le cours le permet (entre 20 et 24 sur un cours complet, moins uniquement si le texte est très court).',
      items: {
        type: 'object',
        properties: {
          notion: {
            type: 'string',
            description: 'Grande notion ou partie du chapitre à laquelle cette carte appartient (2 à 4 mots cohérents entre cartes).',
          },
          question: {
            type: 'string',
            description: 'Question précise et claire pour le recto.',
          },
          answer: {
            type: 'string',
            description: 'Réponse détaillée, rigoureuse et pédagogique issue uniquement du cours.',
          },
          example: {
            type: 'string',
            description: 'Exemple concret tiré du cours pour illustrer la réponse (ou chaîne vide si aucun exemple pertinent).',
          },
          trap: {
            type: 'string',
            description: 'Piège fréquent ou confusion à éviter lié à cette notion du cours (sans inventer de faits extérieurs).',
          },
          sourceExcerpt: {
            type: 'string',
            description: 'Extrait exact mot pour mot copié du cours (6 à 35 mots) qui prouve la réponse.',
          },
        },
        required: ['notion', 'question', 'answer', 'example', 'trap', 'sourceExcerpt'],
      },
    },
  },
  required: ['flashcards'],
};

const QUIZ_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      enum: ['qcm', 'vrai_faux', 'ouverte', 'trous', 'explique'],
      description: 'Type varié de question.',
    },
    notion: {
      type: 'string',
      description: 'Notion précise du cours (2 à 4 mots cohérents entre questions).',
    },
    difficulty: {
      type: 'string',
      enum: ['facile', 'moyen', 'difficile'],
    },
    question: {
      type: 'string',
      description: 'Énoncé clair. Pour "trous", utilise exactement "______" à la place du mot ou groupe de mots à retrouver.',
    },
    options: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactement 4 propositions pour "qcm", exactement ["Vrai", "Faux"] pour "vrai_faux", tableau vide [] pour "ouverte", "trous" et "explique".',
    },
    correctIndex: {
      type: 'integer',
      description: 'Pour "qcm" (0 à 3) ou "vrai_faux" (0 = Vrai, 1 = Faux). Mets 0 pour les questions ouvertes.',
    },
    expectedAnswer: {
      type: 'string',
      description: 'Réponse attendue exacte et courte pour "ouverte" et "trous", ou réponse modèle complète pour "explique". Chaîne vide possible pour qcm/vrai_faux.',
    },
    acceptedAnswers: {
      type: 'array',
      items: { type: 'string' },
      description: 'Variantes acceptées (synonymes, singulier/pluriel) pour "ouverte" et "trous". Tableau vide sinon.',
    },
    keyIdeas: {
      type: 'array',
      items: { type: 'string' },
      description: '2 à 4 idées essentielles attendues pour "explique". Tableau vide sinon.',
    },
    explanation: {
      type: 'string',
      description: 'Explication pédagogique courte et claire justifiant la réponse avec le cours.',
    },
    sourceExcerpt: {
      type: 'string',
      description: 'Extrait exact mot pour mot copié du cours (6 à 35 mots) qui prouve la réponse.',
    },
  },
  required: [
    'type',
    'notion',
    'difficulty',
    'question',
    'options',
    'correctIndex',
    'expectedAnswer',
    'acceptedAnswers',
    'keyIdeas',
    'explanation',
    'sourceExcerpt',
  ],
};

const QUIZ_SCHEMA = {
  type: 'object',
  properties: {
    quiz: {
      type: 'array',
      description: 'Au moins 20 questions variées quand le cours le permet (20 à 24 sur un cours complet), en mélangeant qcm, vrai_faux, ouverte, trous et explique.',
      items: QUIZ_ITEM_SCHEMA,
    },
  },
  required: ['quiz'],
};

const SINGLE_QUESTION_SCHEMA = {
  type: 'object',
  properties: {
    question: QUIZ_ITEM_SCHEMA,
  },
  required: ['question'],
};

const PRESENTATION_SCHEMA = {
  type: 'object',
  properties: {
    deckTitle: {
      type: 'string',
      description: 'Titre clair et accrocheur de la présentation du chapitre.',
    },
    slides: {
      type: 'array',
      description:
        'Entre 9 et 15 diapositives claires et progressives (une idée principale par diapo). Inclut obligatoirement : 1 diapo "titre", 1 diapo "plan", plusieurs diapos "idee", au moins 1 diapo "exemple" si le cours en contient, 1 à 2 diapos "schema" (schéma/carte simplifiée), 1 diapo "resume" et 1 diapo "questions" (3 à 4 questions pour s’entraîner).',
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['titre', 'plan', 'idee', 'exemple', 'schema', 'resume', 'questions'],
          },
          kicker: {
            type: 'string',
            description: 'Courte étiquette au-dessus du titre (ex. "Plan du cours", "Idée 2", "Exemple du cours", "Schéma simplifié", "En résumé", "Pour t’entraîner").',
          },
          title: {
            type: 'string',
            description: 'Titre court, clair et percutant de la diapositive (3 à 10 mots).',
          },
          subtitle: {
            type: 'string',
            description: 'Sous-titre bref pour la diapo "titre" (ou chaîne vide sinon).',
          },
          keyIdea: {
            type: 'string',
            description: 'Une seule idée essentielle en 1 à 2 phrases simples et très lisibles (surtout pour "idee"). Chaîne vide si non pertinent.',
          },
          bullets: {
            type: 'array',
            items: { type: 'string' },
            description: 'Points courts et clairs (max 4 à 5 points, jamais de pavé de texte). Utilisé pour "plan", "idee", "exemple" et "resume". Tableau vide si non pertinent.',
          },
          exampleText: {
            type: 'string',
            description: 'Exemple concret ou cas pratique tiré du cours pour "exemple" (ou chaîne vide sinon).',
          },
          diagram: {
            type: 'object',
            description: 'Uniquement pour les diapos "schema" : schéma simplifié à 2 à 6 éléments.',
            properties: {
              type: {
                type: 'string',
                enum: ['etapes', 'comparaison', 'cycles', 'bloc_central'],
              },
              caption: {
                type: 'string',
                description: 'Titre court ou sujet central du schéma.',
              },
              nodes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string', description: 'Mots-clés courts (2 à 5 mots).' },
                    detail: { type: 'string', description: 'Courte explication (1 phrase max).' },
                  },
                  required: ['label', 'detail'],
                },
              },
            },
            required: ['type', 'caption', 'nodes'],
          },
          questions: {
            type: 'array',
            description: 'Uniquement pour la diapo "questions" : 3 à 4 questions simples pour s’entraîner avec indice optionnel et réponse courte.',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                hint: { type: 'string' },
                answer: { type: 'string' },
              },
              required: ['question', 'hint', 'answer'],
            },
          },
          sourceExcerpt: {
            type: 'string',
            description: 'Extrait exact mot pour mot copié du cours (6 à 35 mots) justifiant cette diapositive. Chaîne vide uniquement pour "titre" ou "plan".',
          },
        },
        required: [
          'kind',
          'kicker',
          'title',
          'subtitle',
          'keyIdea',
          'bullets',
          'exampleText',
          'questions',
          'sourceExcerpt',
        ],
      },
    },
  },
  required: ['deckTitle', 'slides'],
};

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function findVerifiedExcerpt(rawExcerpt: string, courseText: string): { text: string; verified: boolean } {
  const cleaned = normalizeWhitespace(rawExcerpt || '').replace(/^["«»“”'‘’]+|["«»“”'‘’]+$/g, '');
  if (!cleaned) {
    return { text: '', verified: false };
  }
  const normalizedCourse = normalizeWhitespace(courseText);
  const lowerCourse = normalizedCourse.toLowerCase();
  const lowerExcerpt = cleaned.toLowerCase();

  const exactIdx = lowerCourse.indexOf(lowerExcerpt);
  if (exactIdx !== -1) {
    return { text: normalizedCourse.slice(exactIdx, exactIdx + cleaned.length), verified: true };
  }

  // Fallback: check if a long inner slice (ignoring trailing ellipsis) matches
  const stripped = cleaned.replace(/\.{3}$|…$/, '').trim();
  if (stripped.length >= 16) {
    const subIdx = lowerCourse.indexOf(stripped.toLowerCase());
    if (subIdx !== -1) {
      return { text: normalizedCourse.slice(subIdx, subIdx + stripped.length), verified: true };
    }
  }

  // Fallback: find the best matching sentence in the original course by token overlap
  const tokens = lowerExcerpt
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w.length >= 4);

  if (tokens.length >= 2) {
    const sentences = courseText
      .split(/(?<=[.!?;\n])\s+/)
      .map((s) => normalizeWhitespace(s))
      .filter((s) => s.length >= 12);

    let bestSentence = '';
    let bestScore = 0;
    for (const sentence of sentences) {
      const sLower = sentence.toLowerCase();
      let hits = 0;
      for (const token of tokens) {
        if (sLower.includes(token)) hits += 1;
      }
      const ratio = hits / tokens.length;
      if (ratio > bestScore && ratio >= 0.45) {
        bestScore = ratio;
        bestSentence = sentence;
      }
    }
    if (bestSentence) {
      return { text: bestSentence, verified: true };
    }
  }

  return { text: cleaned, verified: false };
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function callGeminiWithRetry(ai: GoogleGenAI, params: Record<string, unknown>, maxAttempts = 3) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await ai.interactions.create(params as Parameters<typeof ai.interactions.create>[0]);
    } catch (err: unknown) {
      lastError = err;
      const status =
        (err as { status?: number; code?: number; response?: { status?: number } })?.status ??
        (err as { status?: number; code?: number; response?: { status?: number } })?.code ??
        (err as { response?: { status?: number } })?.response?.status;
      const message = err instanceof Error ? err.message : String(err);
      const isTransient =
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        /temporarily|timeout|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(message);

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;
const parsedDailyLimit = Number(process.env.DAILY_GENERATION_LIMIT);
const DAILY_GENERATION_LIMIT =
  Number.isFinite(parsedDailyLimit) && parsedDailyLimit > 0
    ? Math.floor(parsedDailyLimit)
    : 5;
const DAILY_FEEDBACK_LIMIT = 3;

const DAILY_MICRO_QUIZ_LIMIT = 40;

const GENERATION_ROUTE_PATHS = [
  '/api/generate',
  '/api/quiz/more',
  '/api/analyze-course',
  '/api/generate-quiz',
  '/api/explain',
  '/api/tutor-chat',
];

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_COURSE_CHARS = 40000;
const CONDENSE_THRESHOLD_CHARS = 18000;
const MIN_LOCAL_PDF_NON_WS_CHARS = 60;
const JOB_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_STORED_JOBS = 200;

type JobStepStatus = 'pending' | 'running' | 'done' | 'error';

interface ServerGenerationJob {
  jobId: string;
  status: 'queued' | 'running' | 'done' | 'error';
  progress: number;
  stepLabel: string;
  steps: {
    preparing: JobStepStatus;
    fiche: JobStepStatus;
    presentation: JobStepStatus;
    mindmap: JobStepStatus;
    flashcards: JobStepStatus;
    quiz: JobStepStatus;
  };
  result?: Record<string, unknown>;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

const generationJobs = new Map<string, ServerGenerationJob>();

function pruneJobs(now: number): void {
  const cutoff = now - JOB_TTL_MS;
  for (const [id, job] of generationJobs.entries()) {
    if (job.status !== 'running' && job.status !== 'queued' && job.updatedAt < cutoff) {
      generationJobs.delete(id);
    }
  }
  if (generationJobs.size > MAX_STORED_JOBS) {
    const removable = [...generationJobs.entries()]
      .filter(([, job]) => job.status !== 'running' && job.status !== 'queued')
      .sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    while (generationJobs.size > MAX_STORED_JOBS && removable.length > 0) {
      const [oldestId] = removable.shift()!;
      generationJobs.delete(oldestId);
    }
  }
}

function getDailyLimitMessage(): string {
  const unit = DAILY_GENERATION_LIMIT > 1 ? 'générations' : 'génération';
  return `Tu as atteint ta limite gratuite du jour (${DAILY_GENERATION_LIMIT} ${unit}). Reviens demain, ou passe en illimité bientôt.`;
}

function getFriendlyGeminiErrorMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : 'Erreur inconnue';
  const status =
    (err as { status?: number; code?: number; response?: { status?: number } })?.status ??
    (err as { status?: number; code?: number; response?: { status?: number } })?.code ??
    (err as { response?: { status?: number } })?.response?.status;

  if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
    return 'La clé API Gemini est invalide ou inaccessible. Vérifie-la dans Settings > Secrets.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(message)) {
    return 'Le service est temporairement saturé. Patiente quelques secondes puis clique sur « Réessayer ».';
  }
  return fallback;
}

function parseJsonResponse(interaction: unknown): Record<string, unknown> | null {
  const text = (interaction as { output_text?: string })?.output_text?.trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function computeJobStepLabel(steps: ServerGenerationJob['steps']): string {
  if (steps.preparing === 'running') return 'Lecture et synthèse du cours…';
  if (steps.fiche === 'running') return 'Création de ta fiche…';
  if (steps.presentation === 'running') return 'Présentation…';
  if (steps.mindmap === 'running') return 'Carte mentale…';
  if (steps.flashcards === 'running') return 'Flashcards…';
  if (steps.quiz === 'running') return 'Quiz…';
  return 'Finalisation…';
}

function computeJobProgress(steps: ServerGenerationJob['steps']): number {
  let score = 0;
  if (steps.preparing === 'done') score += 8;
  else if (steps.preparing === 'running') score += 4;
  if (steps.fiche === 'done') score += 18;
  else if (steps.fiche === 'running') score += 6;
  if (steps.presentation === 'done') score += 18;
  else if (steps.presentation === 'running') score += 6;
  if (steps.mindmap === 'done') score += 18;
  else if (steps.mindmap === 'running') score += 6;
  if (steps.flashcards === 'done') score += 19;
  else if (steps.flashcards === 'running') score += 7;
  if (steps.quiz === 'done') score += 19;
  else if (steps.quiz === 'running') score += 7;
  return Math.min(99, score);
}

function refreshJobProgress(job: ServerGenerationJob): void {
  job.progress = computeJobProgress(job.steps);
  job.stepLabel = computeJobStepLabel(job.steps);
  job.updatedAt = Date.now();
}

function normalizeQuizType(rawType: unknown): 'qcm' | 'vrai_faux' | 'ouverte' | 'trous' | 'explique' {
  if (
    rawType === 'qcm' ||
    rawType === 'vrai_faux' ||
    rawType === 'ouverte' ||
    rawType === 'trous' ||
    rawType === 'explique'
  ) {
    return rawType;
  }
  return 'qcm';
}

function normalizeDifficulty(rawDiff: unknown): 'facile' | 'moyen' | 'difficile' {
  if (rawDiff === 'facile' || rawDiff === 'difficile') {
    return rawDiff;
  }
  return 'moyen';
}

function normalizeQuizItems(rawQuiz: unknown[], rawCourseText: string) {
  return rawQuiz
    .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
    .map((q) => {
      const type = normalizeQuizType(q.type);
      const difficulty = normalizeDifficulty(q.difficulty);
      const notion = typeof q.notion === 'string' && q.notion.trim() ? q.notion.trim() : 'Notion clé';
      const question = typeof q.question === 'string' ? q.question.trim() : '';
      const explanation = typeof q.explanation === 'string' ? q.explanation.trim() : '';
      const excerpt = findVerifiedExcerpt(
        typeof q.sourceExcerpt === 'string' ? q.sourceExcerpt : '',
        rawCourseText,
      );

      let options: string[] = [];
      let correctIndex = 0;
      const rawExpected = typeof q.expectedAnswer === 'string' ? q.expectedAnswer.trim() : '';
      const acceptedAnswers = Array.isArray(q.acceptedAnswers)
        ? q.acceptedAnswers
            .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
            .map((a) => a.trim())
            .slice(0, 6)
        : [];
      const keyIdeas = Array.isArray(q.keyIdeas)
        ? q.keyIdeas
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map((k) => k.trim())
            .slice(0, 6)
        : [];

      if (type === 'qcm') {
        options = Array.isArray(q.options)
          ? q.options
              .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
              .map((o) => o.trim())
              .slice(0, 4)
          : [];
        const rawIdx = typeof q.correctIndex === 'number' ? Math.round(q.correctIndex) : 0;
        correctIndex = Math.max(0, Math.min(options.length - 1, rawIdx));
      } else if (type === 'vrai_faux') {
        options = ['Vrai', 'Faux'];
        const rawIdx = typeof q.correctIndex === 'number' ? Math.round(q.correctIndex) : 0;
        correctIndex = rawIdx === 1 ? 1 : 0;
      }

      const expectedAnswer =
        type === 'qcm' || type === 'vrai_faux'
          ? rawExpected || options[correctIndex] || ''
          : rawExpected;

      return {
        type,
        notion,
        difficulty,
        question,
        options,
        correctIndex,
        expectedAnswer,
        acceptedAnswers,
        keyIdeas: type === 'explique' && keyIdeas.length === 0 && expectedAnswer ? [expectedAnswer] : keyIdeas,
        explanation,
        sourceExcerpt: excerpt.text,
        excerptVerified: excerpt.verified,
      };
    })
    .filter((q) => {
      if (!q.question) return false;
      if (q.type === 'qcm') return q.options.length === 4;
      if (q.type === 'vrai_faux') return q.options.length === 2;
      return Boolean(q.expectedAnswer || (q.keyIdeas && q.keyIdeas.length > 0));
    });
}

function normalizeFlashcardItems(rawFlashcards: unknown[], rawCourseText: string) {
  return rawFlashcards
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => {
      const excerpt = findVerifiedExcerpt(
        typeof c.sourceExcerpt === 'string' ? c.sourceExcerpt : '',
        rawCourseText,
      );
      return {
        notion: typeof c.notion === 'string' && c.notion.trim() ? c.notion.trim() : 'Notion clé',
        question: typeof c.question === 'string' ? c.question.trim() : '',
        answer: typeof c.answer === 'string' ? c.answer.trim() : '',
        example: typeof c.example === 'string' ? c.example.trim() : '',
        trap: typeof c.trap === 'string' ? c.trap.trim() : '',
        sourceExcerpt: excerpt.text,
        excerptVerified: excerpt.verified,
      };
    })
    .filter((c) => c.question && c.answer);
}

function normalizeMindMap(
  rawMindMap: Record<string, unknown>,
  rawCourseText: string,
  fallbackTitle: string,
) {
  const centralTopic =
    (typeof rawMindMap.centralTopic === 'string' && rawMindMap.centralTopic.trim()) ||
    fallbackTitle;
  const rawBranches = Array.isArray(rawMindMap.branches) ? rawMindMap.branches : [];
  const branches = rawBranches
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
    .map((b, bIdx) => {
      const excerpt = findVerifiedExcerpt(
        typeof b.sourceExcerpt === 'string' ? b.sourceExcerpt : '',
        rawCourseText,
      );
      const rawChildren = Array.isArray(b.children) ? b.children : [];
      const children = rawChildren
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c, cIdx) => {
          const childExcerpt =
            typeof c.sourceExcerpt === 'string' && c.sourceExcerpt.trim()
              ? findVerifiedExcerpt(c.sourceExcerpt, rawCourseText)
              : { text: '', verified: false };
          return {
            id: `node-${bIdx}-${cIdx}`,
            label: typeof c.label === 'string' ? c.label.trim() : '',
            detail: typeof c.detail === 'string' ? c.detail.trim() : '',
            example: typeof c.example === 'string' ? c.example.trim() : '',
            sourceExcerpt: childExcerpt.text,
            excerptVerified: childExcerpt.verified,
          };
        })
        .filter((c) => c.label);

      return {
        id: `branch-${bIdx}`,
        label: typeof b.label === 'string' ? b.label.trim() : `Notion ${bIdx + 1}`,
        colorIndex: bIdx % 7,
        definition: typeof b.definition === 'string' ? b.definition.trim() : '',
        example: typeof b.example === 'string' ? b.example.trim() : '',
        sourceExcerpt: excerpt.text,
        excerptVerified: excerpt.verified,
        children,
      };
    })
    .filter((b) => b.label);

  return {
    centralTopic,
    branches,
  };
}

function normalizeSlideKind(
  rawKind: unknown,
): 'titre' | 'plan' | 'idee' | 'exemple' | 'schema' | 'resume' | 'questions' {
  if (
    rawKind === 'titre' ||
    rawKind === 'plan' ||
    rawKind === 'idee' ||
    rawKind === 'exemple' ||
    rawKind === 'schema' ||
    rawKind === 'resume' ||
    rawKind === 'questions'
  ) {
    return rawKind;
  }
  return 'idee';
}

function normalizeDiagramType(
  rawType: unknown,
): 'etapes' | 'comparaison' | 'cycles' | 'bloc_central' {
  if (
    rawType === 'etapes' ||
    rawType === 'comparaison' ||
    rawType === 'cycles' ||
    rawType === 'bloc_central'
  ) {
    return rawType;
  }
  return 'etapes';
}

function normalizePresentation(
  rawPres: Record<string, unknown>,
  rawCourseText: string,
  fallbackTitle: string,
  subject: string,
  grade: string,
) {
  const deckTitle =
    (typeof rawPres.deckTitle === 'string' && rawPres.deckTitle.trim()) ||
    fallbackTitle;
  const rawSlides = Array.isArray(rawPres.slides) ? rawPres.slides : [];

  const slides = rawSlides
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .map((s, idx) => {
      const kind = normalizeSlideKind(s.kind);
      const rawSource = typeof s.sourceExcerpt === 'string' ? s.sourceExcerpt.trim() : '';
      const excerpt = rawSource
        ? findVerifiedExcerpt(rawSource, rawCourseText)
        : { text: '', verified: false };

      const bullets = Array.isArray(s.bullets)
        ? s.bullets
            .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b) => b.trim())
            .slice(0, 6)
        : [];

      const questions = Array.isArray(s.questions)
        ? s.questions
            .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
            .map((q) => ({
              question: typeof q.question === 'string' ? q.question.trim() : '',
              hint: typeof q.hint === 'string' && q.hint.trim() ? q.hint.trim() : undefined,
              answer: typeof q.answer === 'string' ? q.answer.trim() : '',
            }))
            .filter((q) => q.question && q.answer)
            .slice(0, 5)
        : [];

      let diagram:
        | {
            type: 'etapes' | 'comparaison' | 'cycles' | 'bloc_central';
            caption?: string;
            nodes: Array<{ label: string; detail?: string }>;
          }
        | undefined;

      if (s.diagram && typeof s.diagram === 'object') {
        const d = s.diagram as Record<string, unknown>;
        const nodes = Array.isArray(d.nodes)
          ? d.nodes
              .filter((n): n is Record<string, unknown> => !!n && typeof n === 'object')
              .map((n) => ({
                label: typeof n.label === 'string' ? n.label.trim() : '',
                detail:
                  typeof n.detail === 'string' && n.detail.trim()
                    ? n.detail.trim()
                    : undefined,
              }))
              .filter((n) => n.label)
              .slice(0, 6)
          : [];
        if (nodes.length >= 2) {
          diagram = {
            type: normalizeDiagramType(d.type),
            caption:
              typeof d.caption === 'string' && d.caption.trim()
                ? d.caption.trim()
                : undefined,
            nodes,
          };
        }
      }

      const kicker = typeof s.kicker === 'string' ? s.kicker.trim() : '';
      const title =
        (typeof s.title === 'string' && s.title.trim()) ||
        (kind === 'titre' ? deckTitle : `Diapositive ${idx + 1}`);
      const subtitle =
        typeof s.subtitle === 'string' && s.subtitle.trim() ? s.subtitle.trim() : undefined;
      const keyIdea =
        typeof s.keyIdea === 'string' && s.keyIdea.trim() ? s.keyIdea.trim() : undefined;
      const exampleText =
        typeof s.exampleText === 'string' && s.exampleText.trim()
          ? s.exampleText.trim()
          : undefined;

      return {
        id: `slide-${idx}`,
        kind,
        title,
        subtitle,
        kicker: kicker || undefined,
        keyIdea,
        bullets: bullets.length > 0 ? bullets : undefined,
        exampleText,
        diagram,
        questions: questions.length > 0 ? questions : undefined,
        sourceExcerpt: excerpt.text || undefined,
        excerptVerified: excerpt.text ? excerpt.verified : undefined,
      };
    })
    .filter((s) => s.title);

  return {
    deckTitle,
    subjectLabel: `${subject} · ${grade}`,
    slides,
  };
}

function isReadableLocalPdfText(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < MIN_LOCAL_PDF_NON_WS_CHARS) {
    return false;
  }
  // Reject PDFs whose embedded font map yields mostly replacement/control glyphs
  const weirdChars = (compact.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g) || []).length;
  return weirdChars / compact.length < 0.08;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

type DetectedFileKind = 'pdf' | 'image' | 'docx' | 'txt';

function detectAllowedFile(
  originalName: string,
  mimeType: string,
): { kind: DetectedFileKind; normalizedMime: string } | null {
  const ext = path.extname(originalName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase().trim();

  if (mime === 'application/pdf' || ext === '.pdf') {
    return { kind: 'pdf', normalizedMime: 'application/pdf' };
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg' || ext === '.jpg' || ext === '.jpeg') {
    return { kind: 'image', normalizedMime: 'image/jpeg' };
  }
  if (mime === 'image/png' || ext === '.png') {
    return { kind: 'image', normalizedMime: 'image/png' };
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    return {
      kind: 'docx',
      normalizedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (mime === 'text/plain' || ext === '.txt') {
    return { kind: 'txt', normalizedMime: 'text/plain' };
  }
  return null;
}

const generationHitsByIp = new Map<string, number[]>();
const feedbackHitsByIp = new Map<string, number[]>();
const microQuizHitsByIp = new Map<string, number[]>();

const usageStats = {
  startedAt: new Date().toISOString(),
  landingVisits: 0,
  successfulGenerations: 0,
};

function pruneTimestampMap(map: Map<string, number[]>, now: number): void {
  const cutoff = now - ROLLING_WINDOW_MS;
  for (const [ip, timestamps] of map.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) {
      map.delete(ip);
    } else if (fresh.length !== timestamps.length) {
      map.set(ip, fresh);
    }
  }
}

function getRecentHits(map: Map<string, number[]>, ip: string, now: number): number[] {
  const cutoff = now - ROLLING_WINDOW_MS;
  const existing = map.get(ip);
  if (!existing) return [];
  const fresh = existing.filter((ts) => ts > cutoff);
  if (fresh.length === 0) {
    map.delete(ip);
  } else if (fresh.length !== existing.length) {
    map.set(ip, fresh);
  }
  return fresh;
}

function recordHit(map: Map<string, number[]>, ip: string, now: number): void {
  const fresh = getRecentHits(map, ip, now);
  fresh.push(now);
  map.set(ip, fresh);
}

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function hasValidStatsToken(req: express.Request): boolean {
  const expected = (process.env.STATS_TOKEN || '').trim();
  if (!expected) return false;

  const headerToken = req.get('x-stats-token')?.trim() || '';
  const authHeader = req.get('authorization')?.trim() || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const provided = headerToken || bearerToken;
  if (!provided) return false;

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// Periodically clear expired rolling-window entries so memory stays bounded.
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  pruneTimestampMap(generationHitsByIp, now);
  pruneTimestampMap(feedbackHitsByIp, now);
  pruneTimestampMap(microQuizHitsByIp, now);
  pruneJobs(now);
}, 30 * 60 * 1000);
cleanupTimer.unref();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Shared rolling 24h per-IP limit for all Gemini generation routes (counted at launch when accepted).
app.use(GENERATION_ROUTE_PATHS, (req, res, next) => {
  if (req.method !== 'POST') {
    next();
    return;
  }
  const now = Date.now();
  const ip = getClientIp(req);
  const recent = getRecentHits(generationHitsByIp, ip, now);
  if (recent.length >= DAILY_GENERATION_LIMIT) {
    res.status(429).json({
      code: 'DAILY_LIMIT_REACHED',
      limit: DAILY_GENERATION_LIMIT,
      error: getDailyLimitMessage(),
    });
    return;
  }

  let counted = false;
  res.on('finish', () => {
    if (counted) return;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      counted = true;
      recordHit(generationHitsByIp, ip, Date.now());
      usageStats.successfulGenerations += 1;
    }
  });
  next();
});

// Privacy-friendly in-memory counter for home page visits (no cookies, no personal data).
app.post('/api/events/visit', (_req, res) => {
  usageStats.landingVisits += 1;
  res.status(204).end();
});

// Token-protected usage statistics endpoint (no public page).
app.get('/api/stats', (req, res) => {
  if (!hasValidStatsToken(req)) {
    res.status(401).json({ error: 'Accès non autorisé.' });
    return;
  }
  res.json({
    startedAt: usageStats.startedAt,
    landingVisits: usageStats.landingVisits,
    successfulGenerations: usageStats.successfulGenerations,
    dailyGenerationLimit: DAILY_GENERATION_LIMIT,
  });
});

// Lightweight student feedback endpoint logged to server console only (3/day/IP).
app.post('/api/feedback', (req, res) => {
  const now = Date.now();
  const ip = getClientIp(req);
  const recent = getRecentHits(feedbackHitsByIp, ip, now);
  if (recent.length >= DAILY_FEEDBACK_LIMIT) {
    res.status(429).json({
      error:
        'Tu as déjà envoyé 3 avis aujourd’hui. Merci pour ton aide, reviens demain si tu veux en ajouter un.',
    });
    return;
  }

  const body = req.body ?? {};
  const rating = Number(body.rating);
  const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Choisis une note entre 1 et 5.' });
    return;
  }

  if (rawMessage.length > 1000) {
    res.status(400).json({
      error: 'Ton message est un peu long (1 000 caractères maximum).',
    });
    return;
  }

  recordHit(feedbackHitsByIp, ip, now);
  console.log(
    JSON.stringify({
      event: 'feedback',
      date: new Date(now).toISOString(),
      rating,
      message: rawMessage,
    }),
  );

  res.status(201).json({ ok: true });
});

app.post('/api/extract-course', (req, res) => {
  upload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      if (
        uploadErr instanceof multer.MulterError &&
        uploadErr.code === 'LIMIT_FILE_SIZE'
      ) {
        res.status(413).json({
          error:
            'Ce fichier dépasse la taille maximale autorisée (10 Mo). Essaie avec un fichier plus léger ou une photo moins lourde.',
        });
        return;
      }
      res.status(400).json({
        error: 'Impossible de lire le fichier envoyé. Vérifie qu’il s’agit d’un PDF, JPG, PNG, Word (.docx) ou texte (.txt).',
      });
      return;
    }

    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({
        error: 'Aucun fichier sélectionné ou fichier vide.',
      });
      return;
    }

    const detected = detectAllowedFile(file.originalname, file.mimetype);
    if (!detected) {
      res.status(400).json({
        error:
          'Format non accepté. Importe un fichier PDF, une image (JPG ou PNG), un document Word (.docx) ou un fichier texte (.txt).',
      });
      return;
    }

    try {
      let extractedText = '';
      let source: 'txt' | 'docx' | 'pdf-text' | 'gemini-ocr' = 'txt';

      if (detected.kind === 'txt') {
        extractedText = file.buffer.toString('utf8');
        source = 'txt';
      } else if (detected.kind === 'docx') {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        extractedText = result.value || '';
        source = 'docx';
      } else if (detected.kind === 'pdf') {
        // First try fast local text extraction without calling Gemini
        try {
          const pdfResult = await extractText(new Uint8Array(file.buffer), {
            mergePages: true,
          });
          const rawPdfText = Array.isArray(pdfResult.text)
            ? pdfResult.text.join('\n\n')
            : String(pdfResult.text || '');
          if (isReadableLocalPdfText(rawPdfText)) {
            extractedText = rawPdfText;
            source = 'pdf-text';
          }
        } catch (pdfErr) {
          console.warn(
            '[api/extract-course] local PDF extraction failed, falling back to Gemini:',
            pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
          );
        }
      }

      // Fall back to Gemini OCR only for images or scanned PDFs without selectable text
      if ((detected.kind === 'image' || (detected.kind === 'pdf' && source !== 'pdf-text'))) {
        const ip = getClientIp(req);
        const recent = getRecentHits(generationHitsByIp, ip, Date.now());
        if (recent.length >= DAILY_GENERATION_LIMIT) {
          res.status(429).json({
            code: 'DAILY_LIMIT_REACHED',
            limit: DAILY_GENERATION_LIMIT,
            error: getDailyLimitMessage(),
          });
          return;
        }

        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'Le service de lecture de documents n’est pas encore configuré. Vérifie la clé Gemini dans Settings > Secrets.',
          });
          return;
        }

        const base64Data = file.buffer.toString('base64');
        const mediaBlock =
          detected.kind === 'pdf'
            ? {
                type: 'document' as const,
                mime_type: detected.normalizedMime,
                data: base64Data,
              }
            : {
                type: 'image' as const,
                mime_type: detected.normalizedMime,
                data: base64Data,
              };

        const extractionPrompt = [
          'Transcris intégralement et fidèlement tout le texte lisible de ce cours (imprimé ou manuscrit).',
          'Conserve les titres, sous-titres, listes, définitions, dates, chiffres et formules tels qu’ils apparaissent.',
          'N’ajoute aucune information extérieure, aucun résumé, aucune remarque et aucun commentaire.',
          'Si un mot manuscrit est incertain, fais au mieux sans inventer de paragraphe.',
          'Renvoie uniquement le texte brut du cours.',
        ].join('\n');

        const interaction = await callGeminiWithRetry(ai, {
          model: 'gemini-helium',
          input: [
            mediaBlock,
            {
              type: 'text',
              text: extractionPrompt,
            },
          ],
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
        });

        extractedText = (interaction as { output_text?: string }).output_text || '';
        source = 'gemini-ocr';
        recordHit(generationHitsByIp, ip, Date.now());
        usageStats.successfulGenerations += 1;
      }

      const cleaned = extractedText.replace(/\r\n/g, '\n').trim();
      if (!cleaned) {
        res.status(422).json({
          error:
            'Aucun texte lisible n’a été trouvé dans ce fichier. Essaie avec une photo plus nette ou un autre document.',
        });
        return;
      }

      const truncated = cleaned.length > MAX_COURSE_CHARS;
      const finalText = truncated ? cleaned.slice(0, MAX_COURSE_CHARS) : cleaned;

      res.json({
        text: finalText,
        fileName: path.basename(file.originalname || 'cours'),
        truncated,
        source,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur inconnue';
      const status =
        (err as { status?: number; code?: number; response?: { status?: number } })?.status ??
        (err as { status?: number; code?: number; response?: { status?: number } })?.code ??
        (err as { response?: { status?: number } })?.response?.status;

      console.error('[api/extract-course] error:', status, message);

      if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
        res.status(403).json({
          error: 'La clé API Gemini est invalide ou inaccessible. Vérifie-la dans Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || /RESOURCE_EXHAUSTED/i.test(message)) {
        res.status(429).json({
          error: 'Limite de requêtes atteinte pour le moment. Patiente quelques secondes puis réessaie.',
        });
        return;
      }

      res.status(500).json({
        error:
          'Impossible d’extraire le texte de ce fichier pour le moment. Réessaie ou colle ton texte directement.',
      });
    }
  });
});

async function runGenerationJob(
  job: ServerGenerationJob,
  ai: GoogleGenAI,
  payload: {
    rawCourseText: string;
    subject: string;
    grade: string;
    customTitle: string;
  },
): Promise<void> {
  const { rawCourseText, subject, grade, customTitle } = payload;

  try {
    job.status = 'running';
    job.steps.preparing = 'running';
    refreshJobProgress(job);

    let workingText = rawCourseText;

    // For very long courses, run a faithful condensation before the 4 parallel calls
    if (rawCourseText.length > CONDENSE_THRESHOLD_CHARS) {
      const condensePrompt = [
        'Condense ce très long cours en gardant TOUTES les informations essentielles pour réviser en profondeur.',
        'Conserve fidèlement : tous les titres, notions, définitions, dates, chiffres, formules, lois, auteurs, exemples et pièges mentionnés.',
        'N’ajoute aucune information extérieure. Supprime uniquement les redondances et digressions secondaires.',
        'Garde des phrases exactes copiées du texte quand elles portent une définition, une date ou une règle clé.',
        'Objectif : un texte riche et structuré d’environ 10 000 à 13 000 caractères.',
        '',
        'COURS COMPLET :',
        rawCourseText,
      ].join('\n');

      const condensed = await callGeminiWithRetry(ai, {
        model: 'gemini-helium',
        input: condensePrompt,
        store: false,
        generation_config: {
          thinking_level: 'medium',
        },
      });
      const condensedText = (condensed as { output_text?: string }).output_text?.trim() || '';
      if (condensedText.length >= 600) {
        workingText = condensedText;
      }
    }

    job.steps.preparing = 'done';
    job.steps.fiche = 'running';
    job.steps.presentation = 'running';
    job.steps.mindmap = 'running';
    job.steps.flashcards = 'running';
    job.steps.quiz = 'running';
    refreshJobProgress(job);

    const baseRules = [
      'Tu es un professeur de lycée bienveillant et rigoureux qui crée des supports de révision complets pour TekkiBac.',
      'RÈGLE ABSOLUE : utilise UNIQUEMENT les informations présentes dans le texte du cours fourni.',
      'Ne complète JAMAIS avec tes connaissances extérieures : n’invente aucune date, aucun auteur, aucune formule, aucun chiffre, aucune définition absente du texte.',
      'Pour CHAQUE élément contenant un champ sourceExcerpt, copie mot pour mot un court extrait exact du cours (entre 6 et 35 mots) qui prouve la réponse, sans le paraphraser.',
      'Utilise un français simple, naturel, irréprochable, sans fautes d’orthographe, avec un tutoiement clair et motivant.',
      'Qualité avant vitesse : ne raccourcis jamais tes explications, réponses ou exemples.',
    ].join('\n');

    const contextHeader = [
      `Matière : ${subject}`,
      `Classe : ${grade}`,
      customTitle ? `Titre souhaité : ${customTitle}` : 'Titre : propose un titre court et clair d’après le cours.',
      '',
      'TEXTE DU COURS (source unique et exclusive) :',
      '---',
      workingText,
      '---',
    ].join('\n');

    const fichePromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère la fiche de révision structurée et complète (titre, résumé, 3 à 6 parties riches, définitions détaillées, dates/repères/formules). Si le texte ne contient pas de dates/formules ou définitions explicites, renvoie un tableau vide.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FICHE_SCHEMA,
      },
    })
      .then((res) => {
        const parsed = parseJsonResponse(res);
        if (!parsed) throw new Error('EMPTY_FICHE');
        job.steps.fiche = 'done';
        refreshJobProgress(job);
        return parsed;
      })
      .catch((err) => {
        job.steps.fiche = 'error';
        refreshJobProgress(job);
        throw err;
      });

    const mindmapPromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère une carte mentale interactive détaillée : un thème central court (centralTopic), 4 à 7 grandes notions (branches) avec définition claire, exemple tiré du cours et extrait exact (sourceExcerpt), et pour chaque branche 2 à 5 sous-branches (children) avec mots-clés courts (label), détail clair (detail), exemple éventuel et extrait exact.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MINDMAP_SCHEMA,
      },
    })
      .then((res) => {
        const parsed = parseJsonResponse(res);
        if (!parsed) throw new Error('EMPTY_MINDMAP');
        job.steps.mindmap = 'done';
        refreshJobProgress(job);
        return parsed;
      })
      .catch((err) => {
        job.steps.mindmap = 'error';
        refreshJobProgress(job);
        throw err;
      });

    const flashcardsPromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère AU MOINS 20 flashcards détaillées quand le cours le permet (vise 20 à 24 cartes couvrant toutes les notions du cours). Regroupe-les avec des noms de "notion" cohérents (4 à 6 notions distinctes). Pour chaque carte : question précise au recto ; au verso réponse détaillée (answer), exemple concret tiré du cours (example), piège fréquent ou confusion à éviter (trap), et extrait exact mot pour mot (sourceExcerpt).`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FLASHCARDS_SCHEMA,
      },
    })
      .then((res) => {
        const parsed = parseJsonResponse(res);
        if (!parsed) throw new Error('EMPTY_FLASHCARDS');
        job.steps.flashcards = 'done';
        refreshJobProgress(job);
        return parsed;
      })
      .catch((err) => {
        job.steps.flashcards = 'error';
        refreshJobProgress(job);
        throw err;
      });

    const quizPromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère AU MOINS 20 questions d’entraînement variées quand le cours le permet (vise 20 à 24 questions couvrant tout le cours). Mélange obligatoirement les 5 formats : environ 6 "qcm" (4 options plausibles), 4 "vrai_faux" (options ["Vrai", "Faux"]), 4 "trous" (phrase du cours avec exactement "______" à compléter), 3 "ouverte" (réponse courte précise), et 3 "explique" ("Explique avec tes mots…" avec 2 à 4 keyIdeas). Répartis les difficultés (facile, moyen, difficile) et renseigne "notion" de façon cohérente.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: QUIZ_SCHEMA,
      },
    })
      .then((res) => {
        const parsed = parseJsonResponse(res);
        if (!parsed) throw new Error('EMPTY_QUIZ');
        job.steps.quiz = 'done';
        refreshJobProgress(job);
        return parsed;
      })
      .catch((err) => {
        job.steps.quiz = 'error';
        refreshJobProgress(job);
        throw err;
      });

    const presentationPromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère une présentation pédagogique claire diapositive par diapositive (entre 9 et 15 diapositives), pensée pour être lue confortablement sur téléphone :\n- 1 diapo "titre" (titre du chapitre + sous-titre clair),\n- 1 diapo "plan" (les grandes étapes du cours dans "bullets"),\n- des diapos "idee" avec UNE seule idée claire par diapo ("keyIdea" en gros + 2 à 4 "bullets" courts),\n- au moins 1 diapo "exemple" tirée du cours quand un exemple, cas ou repère concret est présent,\n- 1 à 2 diapos "schema" avec un schéma simplifié ("diagram": type "etapes", "comparaison", "cycles" ou "bloc_central", avec 2 à 6 "nodes" courts),\n- 1 diapo "resume" ("L’essentiel à retenir" en 3 à 5 points),\n- 1 diapo "questions" avec 3 à 4 questions courtes pour s’entraîner (question, hint, answer).\nPour chaque affirmation issue du cours, fournis un "sourceExcerpt" exact mot pour mot copié du texte (chaîne vide uniquement pour "titre" et "plan"). Phrases simples, jamais de murs de texte.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PRESENTATION_SCHEMA,
      },
    })
      .then((res) => {
        const parsed = parseJsonResponse(res);
        if (!parsed) throw new Error('EMPTY_PRESENTATION');
        job.steps.presentation = 'done';
        refreshJobProgress(job);
        return parsed;
      })
      .catch((err) => {
        job.steps.presentation = 'error';
        refreshJobProgress(job);
        throw err;
      });

    const [
      ficheOutcome,
      presentationOutcome,
      mindmapOutcome,
      flashcardsOutcome,
      quizOutcome,
    ] = await Promise.allSettled([
      fichePromise,
      presentationPromise,
      mindmapPromise,
      flashcardsPromise,
      quizPromise,
    ]);

    const firstFailure = [
      ficheOutcome,
      presentationOutcome,
      mindmapOutcome,
      flashcardsOutcome,
      quizOutcome,
    ].find((o): o is PromiseRejectedResult => o.status === 'rejected');
    if (firstFailure) {
      throw firstFailure.reason;
    }

    const ficheData = (ficheOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;
    const presentationData = (presentationOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;
    const mindmapData = (mindmapOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;
    const flashcardsData = (flashcardsOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;
    const quizData = (quizOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;

    const rawSections = Array.isArray(ficheData.sections) ? ficheData.sections : [];
    const sections = rawSections
      .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
      .map((s) => ({
        heading: typeof s.heading === 'string' ? s.heading.trim() : 'Point clé',
        keyPoints: Array.isArray(s.keyPoints)
          ? s.keyPoints
              .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
              .map((p) => p.trim())
          : [],
      }))
      .filter((s) => s.keyPoints.length > 0);

    const rawDefinitions = Array.isArray(ficheData.definitions) ? ficheData.definitions : [];
    const definitions = rawDefinitions
      .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object')
      .map((d) => {
        const excerpt = findVerifiedExcerpt(
          typeof d.sourceExcerpt === 'string' ? d.sourceExcerpt : '',
          rawCourseText,
        );
        return {
          term: typeof d.term === 'string' ? d.term.trim() : '',
          definition: typeof d.definition === 'string' ? d.definition.trim() : '',
          sourceExcerpt: excerpt.text,
          excerptVerified: excerpt.verified,
        };
      })
      .filter((d) => d.term && d.definition);

    const rawDates = Array.isArray(ficheData.datesAndFormulas) ? ficheData.datesAndFormulas : [];
    const datesAndFormulas = rawDates
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => {
        const excerpt = findVerifiedExcerpt(
          typeof item.sourceExcerpt === 'string' ? item.sourceExcerpt : '',
          rawCourseText,
        );
        const rawKind = typeof item.kind === 'string' ? item.kind : 'repere';
        const kind = rawKind === 'date' || rawKind === 'formule' ? rawKind : 'repere';
        return {
          label: typeof item.label === 'string' ? item.label.trim() : '',
          value: typeof item.value === 'string' ? item.value.trim() : '',
          kind,
          sourceExcerpt: excerpt.text,
          excerptVerified: excerpt.verified,
        };
      })
      .filter((item) => item.label && item.value);

    const flashcards = normalizeFlashcardItems(
      Array.isArray(flashcardsData.flashcards) ? flashcardsData.flashcards : [],
      rawCourseText,
    );
    const quiz = normalizeQuizItems(
      Array.isArray(quizData.quiz) ? quizData.quiz : [],
      rawCourseText,
    );

    if (flashcards.length === 0 || quiz.length === 0) {
      job.status = 'error';
      job.error =
        'Le cours fourni était trop court pour créer des flashcards et un quiz complets. Ajoute quelques phrases puis clique sur « Réessayer ».';
      job.stepLabel = 'Erreur de génération';
      job.updatedAt = Date.now();
      return;
    }

    const title =
      customTitle ||
      (typeof ficheData.title === 'string' && ficheData.title.trim()) ||
      `Fiche de ${subject}`;
    const summary = typeof ficheData.summary === 'string' ? ficheData.summary.trim() : '';
    const mindMap = normalizeMindMap(mindmapData, rawCourseText, title);
    const presentation = normalizePresentation(
      presentationData,
      rawCourseText,
      title,
      subject,
      grade,
    );

    job.result = {
      title,
      summary,
      sections,
      definitions,
      datesAndFormulas,
      mindMap,
      presentation,
      flashcards,
      quiz,
    };
    job.status = 'done';
    job.progress = 100;
    job.stepLabel = 'Ta fiche est prête';
    job.updatedAt = Date.now();
  } catch (err: unknown) {
    console.error('[api/generate job] error:', job.jobId, err instanceof Error ? err.message : String(err));
    job.status = 'error';
    job.error = getFriendlyGeminiErrorMessage(
      err,
      'Une erreur est survenue pendant la génération de ta fiche. Clique sur « Réessayer » sans resaisir ton cours.',
    );
    job.stepLabel = 'Erreur de génération';
    job.updatedAt = Date.now();
  }
}

app.post('/api/generate', (req, res) => {
  const body = req.body ?? {};
  const rawCourseText = typeof body.courseText === 'string' ? body.courseText.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const grade = typeof body.grade === 'string' ? body.grade.trim() : '';
  const customTitle = typeof body.customTitle === 'string' ? body.customTitle.trim() : '';

  if (rawCourseText.length < 80) {
    res.status(400).json({
      error: 'Colle un texte de cours un peu plus complet (au moins 80 caractères) pour générer une fiche utile.',
    });
    return;
  }

  if (rawCourseText.length > MAX_COURSE_CHARS) {
    res.status(400).json({
      error: 'Ton texte dépasse 40 000 caractères. Découpe ton chapitre en deux fiches pour de meilleurs résultats.',
    });
    return;
  }

  if (!ALLOWED_SUBJECTS.has(subject)) {
    res.status(400).json({ error: 'Choisis une matière valide dans la liste.' });
    return;
  }

  if (!ALLOWED_GRADES.has(grade)) {
    res.status(400).json({ error: 'Choisis une classe valide (Seconde, Première ou Terminale).' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Le service de génération n’est pas encore configuré. Vérifie la clé Gemini dans Settings > Secrets.',
    });
    return;
  }

  const now = Date.now();
  pruneJobs(now);
  const jobId = crypto.randomUUID();
  const job: ServerGenerationJob = {
    jobId,
    status: 'queued',
    progress: 5,
    stepLabel:
      rawCourseText.length > CONDENSE_THRESHOLD_CHARS
        ? 'Lecture et synthèse du cours…'
        : 'Création de ta fiche…',
    steps: {
      preparing: 'pending',
      fiche: 'pending',
      presentation: 'pending',
      mindmap: 'pending',
      flashcards: 'pending',
      quiz: 'pending',
    },
    createdAt: now,
    updatedAt: now,
  };
  generationJobs.set(jobId, job);

  // Launch asynchronously so the student can close or leave the page immediately.
  // Quota is counted when this 202 Accepted response finishes.
  void runGenerationJob(job, ai, { rawCourseText, subject, grade, customTitle });

  res.status(202).json({
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    stepLabel: job.stepLabel,
    steps: job.steps,
  });
});

// Polling endpoint for background generation jobs (excluded from daily quota).
app.get('/api/jobs/:jobId', (req, res) => {
  const jobId = (req.params.jobId || '').trim();
  const job = generationJobs.get(jobId);
  if (!job) {
    res.status(404).json({
      code: 'JOB_NOT_FOUND',
      error:
        'Cette génération a expiré ou a été interrompue. Tu peux cliquer sur « Réessayer » sans resaisir ton cours.',
    });
    return;
  }

  res.json({
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    stepLabel: job.stepLabel,
    steps: job.steps,
    result: job.status === 'done' ? job.result : undefined,
    error: job.status === 'error' ? job.error : undefined,
    updatedAt: job.updatedAt,
  });
});

// Generate a fresh batch of mixed questions on the same course (counts toward daily limit).
app.post('/api/quiz/more', async (req, res) => {
  const body = req.body ?? {};
  const rawCourseText = typeof body.courseText === 'string' ? body.courseText.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const grade = typeof body.grade === 'string' ? body.grade.trim() : '';
  const existingQuestions = Array.isArray(body.existingQuestions)
    ? body.existingQuestions
        .filter((q: unknown): q is string => typeof q === 'string' && q.trim().length > 0)
        .slice(0, 60)
    : [];

  if (rawCourseText.length < 80 || rawCourseText.length > MAX_COURSE_CHARS) {
    res.status(400).json({ error: 'Le texte du cours est invalide pour générer de nouvelles questions.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Le service de génération n’est pas encore configuré. Vérifie la clé Gemini dans Settings > Secrets.',
    });
    return;
  }

  try {
    const prompt = [
      `Matière : ${subject || 'Général'} · Classe : ${grade || 'Lycée'}`,
      'Génère une NOUVELLE série de 12 à 15 questions d’entraînement variées à partir UNIQUEMENT de ce cours.',
      'Mélange obligatoirement : "qcm", "vrai_faux", "trous" (avec "______"), "ouverte" et "explique" (avec keyIdeas).',
      'N’invente aucune information absente du texte. Inclus un sourceExcerpt exact mot pour mot pour chaque question.',
      existingQuestions.length > 0
        ? `ÉVITE de répéter ces questions déjà posées :\n- ${existingQuestions.slice(0, 35).join('\n- ')}`
        : '',
      '',
      'COURS SOURCE :',
      '---',
      rawCourseText.slice(0, 24000),
      '---',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Tu es un professeur de lycée rigoureux pour TekkiBac. Utilise uniquement le texte fourni. Qualité avant vitesse : rédige des questions variées, précises et pédagogiques avec des extraits exacts du cours.',
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: QUIZ_SCHEMA,
      },
    });

    const parsed = parseJsonResponse(interaction);
    const questions = normalizeQuizItems(
      parsed && Array.isArray(parsed.quiz) ? parsed.quiz : [],
      rawCourseText,
    );

    if (questions.length === 0) {
      res.status(502).json({
        error: 'Aucune nouvelle question exploitable n’a pu être générée. Réessaie dans un instant.',
      });
      return;
    }

    res.json({ questions });
  } catch (err: unknown) {
    console.error('[api/quiz/more] error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({
      error: getFriendlyGeminiErrorMessage(
        err,
        'Impossible de générer de nouvelles questions pour le moment. Réessaie dans quelques secondes.',
      ),
    });
  }
});

// Generate 1 harder or easier follow-up question on a specific notion (light safety limiter).
app.post('/api/quiz/adjust', async (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  if (getRecentHits(microQuizHitsByIp, ip, now).length >= DAILY_MICRO_QUIZ_LIMIT) {
    res.status(429).json({
      error: 'Tu as généré beaucoup de questions ciblées aujourd’hui. Reviens un peu plus tard.',
    });
    return;
  }

  const body = req.body ?? {};
  const rawCourseText = typeof body.courseText === 'string' ? body.courseText.trim() : '';
  const notion = typeof body.notion === 'string' ? body.notion.trim() : 'Notion clé';
  const targetDifficulty = body.targetDifficulty === 'facile' ? 'facile' : 'difficile';
  const currentQuestion = typeof body.currentQuestion === 'string' ? body.currentQuestion.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const grade = typeof body.grade === 'string' ? body.grade.trim() : '';

  if (rawCourseText.length < 80 || rawCourseText.length > MAX_COURSE_CHARS) {
    res.status(400).json({ error: 'Texte du cours invalide.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Le service de génération n’est pas encore configuré.',
    });
    return;
  }

  try {
    const prompt = [
      `Matière : ${subject || 'Général'} · Classe : ${grade || 'Lycée'}`,
      `Notion ciblée : ${notion}`,
      `Niveau demandé : ${targetDifficulty === 'difficile' ? 'PLUS DIFFICILE (demande une compréhension fine, un lien ou une application précise issue du cours)' : 'PLUS FACILE (question directe, accessible et rassurante issue du cours)'}`,
      currentQuestion ? `Évite de répéter cette question : « ${currentQuestion} »` : '',
      'Génère exactement UNE question basée uniquement sur le cours, avec un sourceExcerpt exact mot pour mot.',
      '',
      'COURS SOURCE :',
      '---',
      rawCourseText.slice(0, 20000),
      '---',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Tu es un professeur de lycée bienveillant pour TekkiBac. Utilise uniquement le texte fourni. Aucune connaissance extérieure.',
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SINGLE_QUESTION_SCHEMA,
      },
    });

    const parsed = parseJsonResponse(interaction);
    const items = normalizeQuizItems(
      parsed && parsed.question ? [parsed.question] : [],
      rawCourseText,
    );

    if (items.length === 0) {
      res.status(502).json({ error: 'Impossible de créer une question adaptée. Réessaie.' });
      return;
    }

    recordHit(microQuizHitsByIp, ip, now);
    res.json({ question: { ...items[0], notion, difficulty: targetDifficulty } });
  } catch (err: unknown) {
    console.error('[api/quiz/adjust] error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({
      error: getFriendlyGeminiErrorMessage(
        err,
        'Impossible d’ajuster la question pour le moment. Réessaie.',
      ),
    });
  }
});

// Generate 3 targeted questions for a mind-map node ("Me tester sur cette notion").
app.post('/api/quiz/notion', async (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  if (getRecentHits(microQuizHitsByIp, ip, now).length >= DAILY_MICRO_QUIZ_LIMIT) {
    res.status(429).json({
      error: 'Tu as lancé beaucoup de tests ciblés aujourd’hui. Reviens un peu plus tard.',
    });
    return;
  }

  const body = req.body ?? {};
  const rawCourseText = typeof body.courseText === 'string' ? body.courseText.trim() : '';
  const notion = typeof body.notion === 'string' ? body.notion.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const grade = typeof body.grade === 'string' ? body.grade.trim() : '';

  if (rawCourseText.length < 80 || rawCourseText.length > MAX_COURSE_CHARS || !notion) {
    res.status(400).json({ error: 'Paramètres invalides pour ce test ciblé.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Le service de génération n’est pas encore configuré.',
    });
    return;
  }

  try {
    const prompt = [
      `Matière : ${subject || 'Général'} · Classe : ${grade || 'Lycée'}`,
      `Notion précise à tester : « ${notion} »`,
      'Génère exactement 3 questions ciblées et variées (par exemple 1 QCM, 1 texte à trous ou vrai/faux, 1 question ouverte courte ou explique) UNIQUEMENT sur cette notion et uniquement à partir du cours fourni.',
      'Inclus un sourceExcerpt exact mot pour mot pour chaque question.',
      '',
      'COURS SOURCE :',
      '---',
      rawCourseText.slice(0, 20000),
      '---',
    ].join('\n');

    const interaction = await callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Tu es un professeur de lycée rigoureux pour TekkiBac. Utilise uniquement le texte fourni. Aucune information extérieure.',
      store: false,
      generation_config: { thinking_level: 'medium' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: QUIZ_SCHEMA,
      },
    });

    const parsed = parseJsonResponse(interaction);
    const items = normalizeQuizItems(
      parsed && Array.isArray(parsed.quiz) ? parsed.quiz : [],
      rawCourseText,
    )
      .slice(0, 3)
      .map((item) => ({ ...item, notion }));

    if (items.length === 0) {
      res.status(502).json({ error: 'Impossible de créer les 3 questions pour cette notion.' });
      return;
    }

    recordHit(microQuizHitsByIp, ip, now);
    res.json({ questions: items });
  } catch (err: unknown) {
    console.error('[api/quiz/notion] error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({
      error: getFriendlyGeminiErrorMessage(
        err,
        'Impossible de créer ce test ciblé pour le moment. Réessaie.',
      ),
    });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TekkiBac server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
