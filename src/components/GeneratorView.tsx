import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { COURSE_SAMPLES } from '../data/samples';
import { createInitialFlashcard } from '../lib/sm2';
import {
  GRADE_LEVELS,
  SUBJECTS,
  type GeneratedStudyPackResponse,
  type GradeLevel,
  type StudySheet,
  type Subject,
} from '../types';

interface GeneratorViewProps {
  initialSubject?: Subject;
  onSheetCreated: (sheet: StudySheet) => void;
}

const LOADING_MESSAGES = [
  'Lecture attentive de ton cours…',
  'Structuration de la fiche de révision…',
  'Extraction des définitions et repères clés…',
  'Création des flashcards et des extraits vérifiés…',
  'Préparation du quiz avec correction immédiate…',
];

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.docx', '.txt'];
const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

function isAcceptedFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasValidMime = ACCEPTED_MIME_TYPES.has((file.type || '').toLowerCase());
  return hasValidExt || hasValidMime;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function GeneratorView({
  initialSubject,
  onSheetCreated,
}: GeneratorViewProps) {
  const [subject, setSubject] = useState<Subject>(
    initialSubject ?? 'Histoire-Géographie',
  );
  const [grade, setGrade] = useState<GradeLevel>('Terminale');
  const [customTitle, setCustomTitle] = useState('');
  const [courseText, setCourseText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isLimitReached, setIsLimitReached] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialSubject) {
      setSubject(initialSubject);
    }
  }, [initialSubject]);

  useEffect(() => {
    if (!isLoading) {
      setLoadingStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingStep((prev) =>
        prev < LOADING_MESSAGES.length - 1 ? prev + 1 : prev,
      );
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  const trimmedLength = courseText.trim().length;
  const wordCount = courseText.trim()
    ? courseText.trim().split(/\s+/).length
    : 0;

  const applySample = (sampleId: string) => {
    const sample = COURSE_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;
    setSubject(sample.subject);
    setGrade(sample.grade);
    setCustomTitle(sample.title);
    setCourseText(sample.text);
    setImportNotice(null);
    setError(null);
    setIsLimitReached(false);
  };

  const handleFileImport = async (file: File) => {
    setError(null);
    setImportNotice(null);
    setIsLimitReached(false);

    if (!isAcceptedFile(file)) {
      setError(
        'Format non accepté. Importe un fichier PDF, une image (JPG ou PNG), un document Word (.docx) ou un fichier texte (.txt).',
      );
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        'Ce fichier dépasse la taille maximale autorisée (10 Mo). Essaie avec un fichier plus léger ou une photo moins lourde.',
      );
      return;
    }

    if (file.size === 0) {
      setError('Ce fichier semble vide. Choisis un autre document.');
      return;
    }

    setIsExtracting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/extract-course', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.text !== 'string') {
        if (response.status === 429 && data?.code === 'DAILY_LIMIT_REACHED') {
          setIsLimitReached(true);
          setError(
            data.error ??
              'Tu as atteint ta limite gratuite du jour (5 générations). Reviens demain, ou passe en illimité bientôt.',
          );
        } else {
          setError(
            data?.error ??
              'Impossible d’extraire le texte de ce fichier. Réessaie ou colle ton texte directement.',
          );
        }
        return;
      }

      const extracted = data.text.trim();
      setCourseText((prev) => {
        const existing = prev.trim();
        if (!existing) return extracted;
        const combined = `${existing}\n\n${extracted}`;
        return combined.slice(0, 40000);
      });

      const safeName =
        typeof data.fileName === 'string' && data.fileName ? data.fileName : file.name;
      setImportNotice(
        data.truncated
          ? `Texte extrait de « ${safeName} » (limité aux 40 000 premiers caractères). Relis-le et modifie-le si besoin avant de générer ta fiche.`
          : `Texte extrait de « ${safeName} ». Tu peux le relire et le modifier avant de générer ta fiche.`,
      );
    } catch {
      setError(
        'Connexion interrompue pendant l’import du fichier. Vérifie ta connexion puis réessaie.',
      );
    } finally {
      setIsExtracting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isLoading || isExtracting) return;
    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      void handleFileImport(droppedFile);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isLoading && !isExtracting && !isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsLimitReached(false);

    if (trimmedLength < 80) {
      setError(
        'Colle un peu plus de texte (au moins 80 caractères) pour que je puisse créer une vraie fiche, des flashcards et un quiz.',
      );
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText: courseText.trim(),
          subject,
          grade,
          customTitle: customTitle.trim() || undefined,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        if (response.status === 429 && data?.code === 'DAILY_LIMIT_REACHED') {
          setIsLimitReached(true);
          setError(
            data.error ??
              'Tu as atteint ta limite gratuite du jour (5 générations). Reviens demain, ou passe en illimité bientôt.',
          );
        } else {
          setError(
            data?.error ??
              'La génération n’a pas pu aboutir. Réessaie dans quelques instants.',
          );
        }
        return;
      }

      const pack = data as GeneratedStudyPackResponse;
      const nowIso = new Date().toISOString();
      const sheetId = makeId('sheet');

      const sheet: StudySheet = {
        id: sheetId,
        title: pack.title || customTitle.trim() || `Fiche de ${subject}`,
        subject,
        grade,
        courseText: courseText.trim(),
        summary: pack.summary || '',
        sections: pack.sections || [],
        definitions: pack.definitions || [],
        datesAndFormulas: pack.datesAndFormulas || [],
        flashcards: (pack.flashcards || []).map((card, idx) =>
          createInitialFlashcard(
            `${sheetId}-card-${idx}`,
            card.question,
            card.answer,
            card.sourceExcerpt,
            card.excerptVerified,
          ),
        ),
        quiz: (pack.quiz || []).map((q, idx) => ({
          id: `${sheetId}-q-${idx}`,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          sourceExcerpt: q.sourceExcerpt,
          excerptVerified: q.excerptVerified,
        })),
        quizHistory: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      onSheetCreated(sheet);
    } catch {
      setError(
        'Connexion interrompue pendant la génération. Vérifie ta connexion puis réessaie.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 lg:py-14 animate-fade-in">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111827] tracking-tight text-balance">
          Transforme ton cours en kit de révision
        </h1>
        <p className="mt-3 text-base text-[#4B5563] leading-relaxed">
          Colle uniquement le texte de ton cours. On génère ta fiche structurée, tes flashcards et ton quiz corrigé à partir de ces informations seulement.
        </p>
      </div>

      {/* Quick sample loaders */}
      <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-[#6B7280] mr-1">Tester avec un cours exemple :</span>
        {COURSE_SAMPLES.map((sample) => (
          <button
            key={sample.id}
            type="button"
            disabled={isLoading}
            onClick={() => applySample(sample.id)}
            className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {sample.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6 bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-8 space-y-7"
      >
        {/* Subject selector */}
        <fieldset disabled={isLoading}>
          <legend className="text-sm font-semibold text-[#111827] mb-3">
            1. Choisis ta matière
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SUBJECTS.map((item) => {
              const selected = subject === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSubject(item)}
                  className={`px-3 py-2.5 text-sm font-medium rounded-lg border text-left transition-colors truncate cursor-pointer ${
                    selected
                      ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                      : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#9CA3AF]'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Grade & Optional Title */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <fieldset disabled={isLoading}>
            <legend className="text-sm font-semibold text-[#111827] mb-2.5">
              2. Ta classe
            </legend>
            <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg">
              {GRADE_LEVELS.map((level) => {
                const selected = grade === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setGrade(level)}
                    className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selected
                        ? 'bg-white text-[#111827] shadow-sm'
                        : 'text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="sheet-title"
              className="block text-sm font-semibold text-[#111827] mb-2.5"
            >
              Titre du chapitre <span className="font-normal text-[#6B7280]">(optionnel)</span>
            </label>
            <input
              id="sheet-title"
              type="text"
              disabled={isLoading}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Ex. La Guerre froide (1947-1953)"
              maxLength={120}
              className="w-full px-3.5 py-2.5 text-sm text-[#111827] bg-white border border-[#D1D5DB] rounded-lg placeholder:text-[#9CA3AF] focus:border-[#1D4ED8] focus:outline-none transition-colors disabled:opacity-60"
            />
          </div>
        </div>

        {/* Course Text Area + File Import */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <label
              htmlFor="course-text"
              className="text-sm font-semibold text-[#111827]"
            >
              3. Colle le texte de ton cours ou importe un fichier
            </label>

            <div className="flex items-center gap-3 text-xs text-[#6B7280] tabular-nums">
              <span>{wordCount} mot{wordCount > 1 ? 's' : ''}</span>
              <span aria-hidden="true">·</span>
              <span>{trimmedLength.toLocaleString('fr-FR')} / 40 000 car.</span>
              {courseText.length > 0 && !isLoading && !isExtracting && (
                <button
                  type="button"
                  onClick={() => {
                    setCourseText('');
                    setCustomTitle('');
                    setImportNotice(null);
                    setError(null);
                    setIsLimitReached(false);
                  }}
                  className="inline-flex items-center gap-1 text-[#4B5563] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Effacer
                </button>
              )}
            </div>
          </div>

          {/* Prominent import button (large & full-width on mobile) */}
          <div className="mb-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.docx,.txt,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="sr-only"
              disabled={isLoading || isExtracting}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleFileImport(file);
                }
              }}
            />
            <button
              type="button"
              disabled={isLoading || isExtracting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  Extraction du texte en cours…
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Importer mon cours (PDF, photo, Word)
                </>
              )}
            </button>
            <span className="text-xs text-[#6B7280] leading-snug">
              Glisse-dépose aussi ton fichier dans la zone ci-dessous · PDF, JPG, PNG, .docx ou .txt · 10 Mo max
            </span>
          </div>

          {importNotice && (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-sm"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{importNotice}</span>
            </div>
          )}

          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`relative rounded-xl transition-colors ${
              isDragging ? 'ring-2 ring-[#1D4ED8] bg-[#EFF6FF]/60' : ''
            }`}
          >
            <textarea
              id="course-text"
              rows={11}
              disabled={isLoading || isExtracting}
              value={courseText}
              onChange={(e) => {
                setCourseText(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Colle ici ton cours, un paragraphe de manuel, ou dépose un fichier (PDF, photo de cours, Word, .txt)…"
              className={`w-full p-4 text-sm sm:text-base leading-relaxed text-[#111827] bg-[#F9FAFB] border rounded-xl placeholder:text-[#9CA3AF] focus:bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors resize-y disabled:opacity-60 ${
                isDragging ? 'border-[#1D4ED8] border-dashed' : 'border-[#D1D5DB]'
              }`}
            />
            {isDragging && (
              <div className="pointer-events-none absolute inset-0 rounded-xl bg-[#EFF6FF]/85 border-2 border-dashed border-[#1D4ED8] flex items-center justify-center">
                <p className="text-sm font-semibold text-[#1D4ED8] inline-flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  Dépose ton fichier ici pour extraire le texte
                </p>
              </div>
            )}
          </div>
          <p className="mt-2 text-xs text-[#6B7280]">
            Minimum 80 caractères. Tu peux toujours corriger ou compléter le texte importé avant de générer ta fiche.
          </p>
        </div>

        {/* Error / Daily limit banner */}
        {error && (
          <div
            role={isLimitReached ? 'status' : 'alert'}
            className={
              isLimitReached
                ? 'flex items-start gap-3 p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]'
                : 'flex items-start gap-3 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }
          >
            {isLimitReached ? (
              <Clock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="text-sm leading-relaxed">{error}</div>
          </div>
        )}

        {/* Loading state */}
        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center gap-3"
          >
            <Loader2 className="w-5 h-5 text-[#1D4ED8] animate-spin shrink-0" />
            <div>
              <p className="text-sm font-medium text-[#1E3A8A]">
                {LOADING_MESSAGES[loadingStep]}
              </p>
              <p className="text-xs text-[#1D4ED8]/80 mt-0.5">
                Chaque question est vérifiée par rapport à ton texte.
              </p>
            </div>
          </div>
        )}

        {/* Submit bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-[#F1F3F6]">
          <div className="flex items-center gap-2 text-xs text-[#6B7280]">
            <FileText className="w-4 h-4 shrink-0" />
            <span>Fiche structurée · Flashcards · Quiz corrigé</span>
          </div>

          <button
            type="submit"
            disabled={isLoading || isExtracting || trimmedLength < 10}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm sm:text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Génération en cours…
              </>
            ) : (
              <>
                Générer ma fiche
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
