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

const FLASHCARDS_SCHEMA = {
  type: 'object',
  properties: {
    flashcards: {
      type: 'array',
      description: '6 à 10 flashcards question/réponse fondées uniquement sur le texte.',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'Question claire et précise pour mémoriser.' },
          answer: { type: 'string', description: 'Réponse concise et exacte issue du texte.' },
          sourceExcerpt: {
            type: 'string',
            description: 'Extrait exact mot pour mot copié du cours qui donne la réponse.',
          },
        },
        required: ['question', 'answer', 'sourceExcerpt'],
      },
    },
  },
  required: ['flashcards'],
};

const QUIZ_SCHEMA = {
  type: 'object',
  properties: {
    quiz: {
      type: 'array',
      description: '5 à 8 questions à choix multiples (4 options) basées exclusivement sur le cours.',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exactement 4 propositions plausibles. Une seule est exacte selon le cours.',
          },
          correctIndex: {
            type: 'integer',
            description: 'Index entre 0 et 3 de la bonne réponse.',
          },
          explanation: {
            type: 'string',
            description: 'Explication pédagogique courte et claire justifiant la bonne réponse avec le cours.',
          },
          sourceExcerpt: {
            type: 'string',
            description: 'Extrait exact mot pour mot copié du cours qui donne la réponse.',
          },
        },
        required: ['question', 'options', 'correctIndex', 'explanation', 'sourceExcerpt'],
      },
    },
  },
  required: ['quiz'],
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

const GENERATION_ROUTE_PATHS = [
  '/api/generate',
  '/api/analyze-course',
  '/api/generate-quiz',
  '/api/explain',
  '/api/tutor-chat',
];

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_COURSE_CHARS = 40000;
const CONDENSE_THRESHOLD_CHARS = 12000;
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
  if (steps.flashcards === 'running') return 'Flashcards…';
  if (steps.quiz === 'running') return 'Quiz…';
  return 'Finalisation…';
}

function computeJobProgress(steps: ServerGenerationJob['steps']): number {
  let score = 0;
  if (steps.preparing === 'done') score += 15;
  else if (steps.preparing === 'running') score += 8;
  if (steps.fiche === 'done') score += 30;
  else if (steps.fiche === 'running') score += 10;
  if (steps.flashcards === 'done') score += 25;
  else if (steps.flashcards === 'running') score += 8;
  if (steps.quiz === 'done') score += 30;
  else if (steps.quiz === 'running') score += 10;
  return Math.min(99, score);
}

function refreshJobProgress(job: ServerGenerationJob): void {
  job.progress = computeJobProgress(job.steps);
  job.stepLabel = computeJobStepLabel(job.steps);
  job.updatedAt = Date.now();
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
  pruneJobs(now);
}, 30 * 60 * 1000);
cleanupTimer.unref();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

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

    // For very long courses, run a quick faithful condensation before the 3 parallel calls
    if (rawCourseText.length > CONDENSE_THRESHOLD_CHARS) {
      const condensePrompt = [
        'Condense ce très long cours en gardant TOUTES les informations essentielles pour réviser.',
        'Conserve fidèlement : tous les titres, définitions, dates, chiffres, formules, lois, auteurs et phrases clés exactes.',
        'N’ajoute aucune information extérieure. Supprime uniquement les redondances et exemples longs secondaires.',
        'Garde des phrases exactes copiées du texte quand elles portent une définition, une date ou une règle clé.',
        'Objectif : un texte structuré d’environ 6 000 à 9 000 caractères.',
        '',
        'COURS COMPLET :',
        rawCourseText,
      ].join('\n');

      const condensed = await callGeminiWithRetry(ai, {
        model: 'gemini-helium',
        input: condensePrompt,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
      });
      const condensedText = (condensed as { output_text?: string }).output_text?.trim() || '';
      if (condensedText.length >= 400) {
        workingText = condensedText;
      }
    }

    job.steps.preparing = 'done';
    job.steps.fiche = 'running';
    job.steps.flashcards = 'running';
    job.steps.quiz = 'running';
    refreshJobProgress(job);

    const baseRules = [
      'Tu es un professeur de lycée bienveillant et rigoureux qui crée des supports de révision pour TekkiBac.',
      'RÈGLE ABSOLUE : utilise UNIQUEMENT les informations présentes dans le texte du cours fourni.',
      'Ne complète JAMAIS avec tes connaissances extérieures : n’invente aucune date, aucun auteur, aucune formule, aucun chiffre, aucune définition absente du texte.',
      'Pour CHAQUE élément contenant un champ sourceExcerpt, copie mot pour mot un court extrait exact du cours (entre 6 et 35 mots) qui prouve la réponse, sans le paraphraser.',
      'Utilise un français naturel, irréprochable, sans fautes d’orthographe, avec un tutoiement clair et motivant.',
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
      input: `${contextHeader}\n\nGénère la fiche de révision structurée (titre, résumé, 3 à 5 parties, définitions, dates/formules). Si le texte ne contient pas de dates/formules ou définitions explicites, renvoie un tableau vide.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'low' },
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

    const flashcardsPromise = callGeminiWithRetry(ai, {
      model: 'gemini-helium',
      input: `${contextHeader}\n\nGénère entre 6 et 10 flashcards question/réponse fondées uniquement sur ce cours, chacune avec son extrait exact (sourceExcerpt).`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'low' },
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
      input: `${contextHeader}\n\nGénère entre 5 et 8 questions QCM (exactement 4 options plausibles, une seule correcte, correctIndex de 0 à 3, explication courte et sourceExcerpt exact) basées uniquement sur ce cours.`,
      system_instruction: baseRules,
      store: false,
      generation_config: { thinking_level: 'low' },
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

    const [ficheOutcome, flashcardsOutcome, quizOutcome] = await Promise.allSettled([
      fichePromise,
      flashcardsPromise,
      quizPromise,
    ]);

    const firstFailure = [ficheOutcome, flashcardsOutcome, quizOutcome].find(
      (o): o is PromiseRejectedResult => o.status === 'rejected',
    );
    if (firstFailure) {
      throw firstFailure.reason;
    }

    const ficheData = (ficheOutcome as PromiseFulfilledResult<Record<string, unknown>>).value;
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

    const rawFlashcards = Array.isArray(flashcardsData.flashcards) ? flashcardsData.flashcards : [];
    const flashcards = rawFlashcards
      .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
      .map((c) => {
        const excerpt = findVerifiedExcerpt(
          typeof c.sourceExcerpt === 'string' ? c.sourceExcerpt : '',
          rawCourseText,
        );
        return {
          question: typeof c.question === 'string' ? c.question.trim() : '',
          answer: typeof c.answer === 'string' ? c.answer.trim() : '',
          sourceExcerpt: excerpt.text,
          excerptVerified: excerpt.verified,
        };
      })
      .filter((c) => c.question && c.answer);

    const rawQuiz = Array.isArray(quizData.quiz) ? quizData.quiz : [];
    const quiz = rawQuiz
      .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
      .map((q) => {
        const options = Array.isArray(q.options)
          ? q.options
              .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
              .map((o) => o.trim())
              .slice(0, 4)
          : [];
        const rawIdx = typeof q.correctIndex === 'number' ? Math.round(q.correctIndex) : 0;
        const correctIndex = Math.max(0, Math.min(options.length - 1, rawIdx));
        const excerpt = findVerifiedExcerpt(
          typeof q.sourceExcerpt === 'string' ? q.sourceExcerpt : '',
          rawCourseText,
        );
        return {
          question: typeof q.question === 'string' ? q.question.trim() : '',
          options,
          correctIndex,
          explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
          sourceExcerpt: excerpt.text,
          excerptVerified: excerpt.verified,
        };
      })
      .filter((q) => q.question && q.options.length === 4);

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

    job.result = {
      title,
      summary,
      sections,
      definitions,
      datesAndFormulas,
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
