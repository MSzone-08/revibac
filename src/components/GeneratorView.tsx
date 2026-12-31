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
import type { LaunchJobPayload, LaunchJobResult } from '../App';
import { COURSE_SAMPLES } from '../data/samples';
import { compressImageIfNeeded } from '../lib/imageCompress';
import { clearDraft, loadDraft, saveDraft } from '../lib/storage';
import {
  GRADE_LEVELS,
  SUBJECTS,
  type GenerationJobStepStatus,
  type GradeLevel,
  type PendingGenerationJob,
  type Subject,
} from '../types';

interface GeneratorViewProps {
  initialSubject?: Subject;
  activeJob: PendingGenerationJob | null;
  onLaunchJob: (payload: LaunchJobPayload) => Promise<LaunchJobResult>;
  onRetryJob: (jobId: string) => Promise<void>;
  onDismissJob: (jobId: string) => void;
  onGoToLibrary: () => void;
}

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

function StepStatusIcon({ status }: { status: GenerationJobStepStatus }) {
  if (status === 'done') {
    return <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" aria-hidden="true" />;
  }
  if (status === 'running') {
    return <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" aria-hidden="true" />;
  }
  if (status === 'error') {
    return <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0" aria-hidden="true" />;
  }
  return (
    <span
      className="w-4 h-4 rounded-full border-2 border-[#CBD5E1] shrink-0 inline-block"
      aria-hidden="true"
    />
  );
}

export function GeneratorView({
  initialSubject,
  activeJob,
  onLaunchJob,
  onRetryJob,
  onDismissJob,
  onGoToLibrary,
}: GeneratorViewProps) {
  const initialDraftRef = useRef(loadDraft());
  const [subject, setSubject] = useState<Subject>(
    initialDraftRef.current?.courseText.trim()
      ? initialDraftRef.current.subject
      : initialSubject ?? initialDraftRef.current?.subject ?? 'Histoire-Géographie',
  );
  const [grade, setGrade] = useState<GradeLevel>(
    initialDraftRef.current?.grade ?? 'Terminale',
  );
  const [customTitle, setCustomTitle] = useState(
    initialDraftRef.current?.customTitle ?? '',
  );
  const [courseText, setCourseText] = useState(
    initialDraftRef.current?.courseText ?? '',
  );
  const [isLaunching, setIsLaunching] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractStepLabel, setExtractStepLabel] = useState('Lecture de ton fichier…');
  const [isDragging, setIsDragging] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLimitReached, setIsLimitReached] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isJobRunning =
    !!activeJob && (activeJob.status === 'queued' || activeJob.status === 'running');
  const isJobFailed = !!activeJob && activeJob.status === 'error';
  const isBusy = isLaunching || isJobRunning;

  useEffect(() => {
    if (initialSubject && !courseText.trim()) {
      setSubject(initialSubject);
    }
    // Only react to explicit subject changes when the textarea is empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubject]);

  // Save draft in browser storage so nothing is lost if the student leaves or refreshes.
  useEffect(() => {
    if (isJobRunning) return;
    if (!courseText.trim() && !customTitle.trim()) {
      return;
    }
    const timer = window.setTimeout(() => {
      saveDraft({
        courseText,
        subject,
        grade,
        customTitle,
        updatedAt: new Date().toISOString(),
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [courseText, subject, grade, customTitle, isJobRunning]);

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
    if (activeJob) {
      onDismissJob(activeJob.jobId);
    }
  };

  const handleFileImport = async (rawFile: File) => {
    setError(null);
    setImportNotice(null);
    setIsLimitReached(false);

    if (!isAcceptedFile(rawFile)) {
      setError(
        'Format non accepté. Importe un fichier PDF, une image (JPG ou PNG), un document Word (.docx) ou un fichier texte (.txt).',
      );
      return;
    }

    if (rawFile.size > MAX_UPLOAD_BYTES) {
      setError(
        'Ce fichier dépasse la taille maximale autorisée (10 Mo). Essaie avec un fichier plus léger ou une photo moins lourde.',
      );
      return;
    }

    if (rawFile.size === 0) {
      setError('Ce fichier semble vide. Choisis un autre document.');
      return;
    }

    setIsExtracting(true);
    setExtractProgress(15);
    setExtractStepLabel('Lecture de ton fichier…');

    try {
      let fileToUpload = rawFile;
      let wasCompressed = false;

      if (
        rawFile.type.startsWith('image/') ||
        /\.(jpg|jpeg|png)$/i.test(rawFile.name)
      ) {
        setExtractProgress(28);
        setExtractStepLabel('Optimisation de la photo…');
        const result = await compressImageIfNeeded(rawFile);
        fileToUpload = result.file;
        wasCompressed = result.compressed;
      }

      setExtractProgress(55);
      setExtractStepLabel('Lecture de ton fichier…');

      const formData = new FormData();
      formData.append('file', fileToUpload);

      const response = await fetch('/api/extract-course', {
        method: 'POST',
        body: formData,
      });

      setExtractProgress(90);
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

      setExtractProgress(100);
      const extracted = data.text.trim();
      setCourseText((prev) => {
        const existing = prev.trim();
        if (!existing) return extracted;
        const combined = `${existing}\n\n${extracted}`;
        return combined.slice(0, 40000);
      });

      const safeName =
        typeof data.fileName === 'string' && data.fileName ? data.fileName : rawFile.name;
      const sourceDetail =
        data.source === 'pdf-text'
          ? ' (lecture directe rapide)'
          : wasCompressed
            ? ' (photo optimisée avant lecture)'
            : '';

      setImportNotice(
        data.truncated
          ? `Texte extrait de « ${safeName} »${sourceDetail}, limité aux 40 000 premiers caractères. Relis-le et modifie-le si besoin avant de générer ta fiche.`
          : `Texte extrait de « ${safeName} »${sourceDetail}. Tu peux le relire et le modifier avant de générer ta fiche.`,
      );
    } catch {
      setError(
        'Connexion interrompue pendant l’import du fichier. Vérifie ta connexion puis réessaie.',
      );
    } finally {
      setIsExtracting(false);
      setExtractProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isBusy || isExtracting) return;
    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      void handleFileImport(droppedFile);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isBusy && !isExtracting && !isDragging) {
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

    // Save draft immediately so the course is never lost even if the tab closes mid-launch.
    saveDraft({
      courseText,
      subject,
      grade,
      customTitle,
      updatedAt: new Date().toISOString(),
    });

    if (activeJob) {
      onDismissJob(activeJob.jobId);
    }

    setIsLaunching(true);
    try {
      const result = await onLaunchJob({
        courseText: courseText.trim(),
        subject,
        grade,
        customTitle: customTitle.trim() || undefined,
      });

      if (!result.ok) {
        setIsLimitReached(!!result.isLimitReached);
        setError(
          result.error ??
            'La génération n’a pas pu démarrer. Réessaie dans quelques instants.',
        );
      }
    } finally {
      setIsLaunching(false);
    }
  };

  const handleEditFailedJob = () => {
    if (!activeJob) return;
    setSubject(activeJob.subject);
    setGrade(activeJob.grade);
    setCustomTitle(activeJob.customTitle ?? '');
    setCourseText(activeJob.courseText);
    saveDraft({
      courseText: activeJob.courseText,
      subject: activeJob.subject,
      grade: activeJob.grade,
      customTitle: activeJob.customTitle ?? '',
      updatedAt: new Date().toISOString(),
    });
    onDismissJob(activeJob.jobId);
  };

  const displayedError = isJobFailed ? activeJob.error : error;
  const displayedIsLimit = isJobFailed ? !!activeJob.isLimitReached : isLimitReached;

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
            disabled={isBusy}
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
        <fieldset disabled={isBusy}>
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
          <fieldset disabled={isBusy}>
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
              disabled={isBusy}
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
              {courseText.length > 0 && !isBusy && !isExtracting && (
                <button
                  type="button"
                  onClick={() => {
                    setCourseText('');
                    setCustomTitle('');
                    setImportNotice(null);
                    setError(null);
                    setIsLimitReached(false);
                    clearDraft();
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
              disabled={isBusy || isExtracting}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleFileImport(file);
                }
              }}
            />
            <button
              type="button"
              disabled={isBusy || isExtracting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-xl transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  {extractStepLabel}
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

          {/* Import progress bar */}
          {isExtracting && (
            <div
              role="status"
              aria-live="polite"
              className="mb-3 p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-[#1E3A8A] inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  {extractStepLabel}
                </span>
                <span className="text-xs font-medium text-[#1D4ED8] tabular-nums">
                  {extractProgress} %
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#DBEAFE] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1D4ED8] transition-all duration-300"
                  style={{ width: `${extractProgress}%` }}
                />
              </div>
            </div>
          )}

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
              disabled={isBusy || isExtracting}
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
            Minimum 80 caractères. Ton cours est sauvegardé automatiquement en brouillon tant que la fiche n’est pas lancée.
          </p>
        </div>

        {/* Error / Daily limit banner with retry button when a background job fails */}
        {displayedError && (
          <div
            role={displayedIsLimit ? 'status' : 'alert'}
            className={
              displayedIsLimit
                ? 'flex items-start gap-3 p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]'
                : 'flex items-start gap-3 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }
          >
            {displayedIsLimit ? (
              <Clock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="flex-1 min-w-0 space-y-3">
              <p className="text-sm leading-relaxed">{displayedError}</p>
              {isJobFailed && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {!displayedIsLimit && (
                    <button
                      type="button"
                      onClick={() => void onRetryJob(activeJob.jobId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Réessayer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleEditFailedJob}
                    className="px-3.5 py-2 text-xs font-medium text-[#374151] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
                  >
                    Modifier mon texte
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live multi-step background generation panel */}
        {isBusy && (
          <div
            role="status"
            aria-live="polite"
            className="p-5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="w-5 h-5 text-[#1D4ED8] animate-spin shrink-0" />
                <p className="text-sm font-semibold text-[#1E3A8A] truncate">
                  {activeJob ? activeJob.stepLabel : 'Lancement de la génération…'}
                </p>
              </div>
              <span className="text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                {activeJob ? activeJob.progress : 5} %
              </span>
            </div>

            <div className="h-2 w-full bg-[#DBEAFE] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] transition-all duration-500 ease-out"
                style={{ width: `${activeJob ? activeJob.progress : 5}%` }}
              />
            </div>

            {activeJob && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 text-xs">
                <div className="flex items-center gap-2 text-[#1E3A8A]">
                  <StepStatusIcon status={activeJob.steps.fiche} />
                  <span>Création de ta fiche…</span>
                </div>
                <div className="flex items-center gap-2 text-[#1E3A8A]">
                  <StepStatusIcon status={activeJob.steps.presentation ?? 'pending'} />
                  <span>Présentation…</span>
                </div>
                <div className="flex items-center gap-2 text-[#1E3A8A]">
                  <StepStatusIcon status={activeJob.steps.mindmap ?? 'pending'} />
                  <span>Carte mentale…</span>
                </div>
                <div className="flex items-center gap-2 text-[#1E3A8A]">
                  <StepStatusIcon status={activeJob.steps.flashcards} />
                  <span>Flashcards…</span>
                </div>
                <div className="flex items-center gap-2 text-[#1E3A8A]">
                  <StepStatusIcon status={activeJob.steps.quiz} />
                  <span>Quiz…</span>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#BFDBFE]/70 text-xs text-[#1E40AF]">
              <span>
                Tu peux quitter cette page ou fermer l’onglet : ta fiche continue en arrière-plan et t’attendra dans « Mes fiches ».
              </span>
              <button
                type="button"
                onClick={onGoToLibrary}
                className="font-semibold underline underline-offset-2 hover:text-[#1E3A8A] whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                Aller voir Mes fiches
              </button>
            </div>
          </div>
        )}

        {/* Submit bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-[#F1F3F6]">
          <div className="flex items-center gap-2 text-xs text-[#6B7280]">
            <FileText className="w-4 h-4 shrink-0" />
            <span>Fiche · Présentation · Carte mentale · Flashcards · Quiz</span>
          </div>

          <button
            type="submit"
            disabled={isBusy || isExtracting || trimmedLength < 10}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm sm:text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isBusy ? (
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
