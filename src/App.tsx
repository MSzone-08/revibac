import { useCallback, useEffect, useRef, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { Footer } from './components/Footer';
import { GeneratorView } from './components/GeneratorView';
import { LandingView } from './components/LandingView';
import { LibraryView } from './components/LibraryView';
import { Navbar } from './components/Navbar';
import { PlannerView } from './components/PlannerView';
import { StudyView } from './components/StudyView';
import { createInitialFlashcard } from './lib/sm2';
import {
  clearDraft,
  loadPendingJobs,
  loadPlanConfig,
  loadReadySheetIds,
  loadSheets,
  savePendingJobs,
  savePlanConfig,
  saveReadySheetIds,
  saveSheets,
} from './lib/storage';
import type {
  AppView,
  GeneratedStudyPackResponse,
  GradeLevel,
  PendingGenerationJob,
  PlanConfig,
  StudySheet,
  StudyTab,
  Subject,
} from './types';

export interface LaunchJobPayload {
  courseText: string;
  subject: Subject;
  grade: GradeLevel;
  customTitle?: string;
}

export interface LaunchJobResult {
  ok: boolean;
  job?: PendingGenerationJob;
  error?: string;
  isLimitReached?: boolean;
}

function buildSheetFromJob(
  job: PendingGenerationJob,
  pack: GeneratedStudyPackResponse,
): StudySheet {
  const sheetId = `sheet-${job.jobId}`;
  const nowIso = new Date().toISOString();

  return {
    id: sheetId,
    title: pack.title || job.customTitle || job.title || `Fiche de ${job.subject}`,
    subject: job.subject,
    grade: job.grade,
    courseText: job.courseText,
    summary: pack.summary || '',
    sections: pack.sections || [],
    definitions: pack.definitions || [],
    datesAndFormulas: pack.datesAndFormulas || [],
    mindMap: pack.mindMap,
    presentation: pack.presentation,
    notionMastery: {},
    flashcards: (pack.flashcards || []).map((card, idx) =>
      createInitialFlashcard(
        `${sheetId}-card-${idx}`,
        card.question,
        card.answer,
        card.sourceExcerpt,
        card.excerptVerified,
        {
          notion: card.notion,
          example: card.example,
          trap: card.trap,
          favorite: false,
        },
      ),
    ),
    quiz: (pack.quiz || []).map((q, idx) => ({
      id: `${sheetId}-q-${idx}`,
      type: q.type ?? 'qcm',
      notion: q.notion,
      difficulty: q.difficulty ?? 'moyen',
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      expectedAnswer: q.expectedAnswer,
      acceptedAnswers: q.acceptedAnswers,
      keyIdeas: q.keyIdeas,
      explanation: q.explanation,
      sourceExcerpt: q.sourceExcerpt,
      excerptVerified: q.excerptVerified,
    })),
    quizHistory: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export default function App() {
  const [sheets, setSheets] = useState<StudySheet[]>(() => loadSheets());
  const [planConfig, setPlanConfig] = useState<PlanConfig | null>(() =>
    loadPlanConfig(),
  );
  const [pendingJobs, setPendingJobs] = useState<PendingGenerationJob[]>(() =>
    loadPendingJobs(),
  );
  const [readySheetIds, setReadySheetIds] = useState<string[]>(() =>
    loadReadySheetIds(),
  );
  const [currentView, setCurrentView] = useState<AppView>('landing');
  const [generatorSubject, setGeneratorSubject] = useState<Subject | undefined>(
    undefined,
  );
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [activeStudyTab, setActiveStudyTab] = useState<StudyTab>('fiche');
  const [waitingJobId, setWaitingJobId] = useState<string | null>(null);

  const currentViewRef = useRef<AppView>(currentView);
  const waitingJobIdRef = useRef<string | null>(waitingJobId);
  const pendingJobsRef = useRef<PendingGenerationJob[]>(pendingJobs);
  const pollingInFlightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    currentViewRef.current = currentView;
  }, [currentView]);

  useEffect(() => {
    waitingJobIdRef.current = waitingJobId;
  }, [waitingJobId]);

  useEffect(() => {
    pendingJobsRef.current = pendingJobs;
  }, [pendingJobs]);

  useEffect(() => {
    saveSheets(sheets);
  }, [sheets]);

  useEffect(() => {
    savePlanConfig(planConfig);
  }, [planConfig]);

  useEffect(() => {
    savePendingJobs(pendingJobs);
  }, [pendingJobs]);

  useEffect(() => {
    saveReadySheetIds(readySheetIds);
  }, [readySheetIds]);

  const navigate = useCallback((view: AppView) => {
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Poll all active background generation jobs so results arrive seamlessly,
  // even after leaving the page or reopening the browser tab.
  const hasActiveJobs = pendingJobs.some(
    (job) => job.status === 'queued' || job.status === 'running',
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    let cancelled = false;

    const pollOnce = async () => {
      const active = pendingJobsRef.current.filter(
        (job) => job.status === 'queued' || job.status === 'running',
      );

      for (const job of active) {
        if (cancelled) return;
        if (pollingInFlightRef.current.has(job.jobId)) continue;
        pollingInFlightRef.current.add(job.jobId);

        try {
          const response = await fetch(`/api/jobs/${encodeURIComponent(job.jobId)}`);
          const data = await response.json().catch(() => null);
          if (cancelled) return;

          if (response.status === 404) {
            setPendingJobs((prev) =>
              prev.map((item) =>
                item.jobId === job.jobId
                  ? {
                      ...item,
                      status: 'error',
                      stepLabel: 'Génération interrompue',
                      error:
                        data?.error ??
                        'Cette génération a expiré ou a été interrompue. Tu peux cliquer sur « Réessayer » sans resaisir ton cours.',
                      isLimitReached: false,
                    }
                  : item,
              ),
            );
            continue;
          }

          if (!response.ok || !data) {
            continue;
          }

          if (data.status === 'done' && data.result) {
            const createdSheet = buildSheetFromJob(
              job,
              data.result as GeneratedStudyPackResponse,
            );

            setSheets((prev) =>
              prev.some((s) => s.id === createdSheet.id)
                ? prev
                : [createdSheet, ...prev],
            );
            setPendingJobs((prev) => prev.filter((item) => item.jobId !== job.jobId));

            if (
              currentViewRef.current === 'generator' &&
              waitingJobIdRef.current === job.jobId
            ) {
              setWaitingJobId(null);
              setActiveSheetId(createdSheet.id);
              setActiveStudyTab('fiche');
              navigate('study');
            } else {
              setReadySheetIds((prev) =>
                prev.includes(createdSheet.id) ? prev : [createdSheet.id, ...prev],
              );
            }
            continue;
          }

          if (data.status === 'error') {
            setPendingJobs((prev) =>
              prev.map((item) =>
                item.jobId === job.jobId
                  ? {
                      ...item,
                      status: 'error',
                      progress:
                        typeof data.progress === 'number' ? data.progress : item.progress,
                      stepLabel: data.stepLabel || 'Erreur de génération',
                      steps: data.steps || item.steps,
                      error:
                        data.error ||
                        'Une erreur est survenue pendant la génération. Clique sur « Réessayer » sans resaisir ton cours.',
                      isLimitReached: false,
                    }
                  : item,
              ),
            );
            continue;
          }

          // Still queued or running: update live step progress
          setPendingJobs((prev) =>
            prev.map((item) =>
              item.jobId === job.jobId
                ? {
                    ...item,
                    status: data.status === 'queued' ? 'queued' : 'running',
                    progress:
                      typeof data.progress === 'number' ? data.progress : item.progress,
                    stepLabel: data.stepLabel || item.stepLabel,
                    steps: data.steps || item.steps,
                  }
                : item,
            ),
          );
        } catch {
          // Transient offline/network hiccup: retry silently on next poll tick
        } finally {
          pollingInFlightRef.current.delete(job.jobId);
        }
      }
    };

    void pollOnce();
    const timer = window.setInterval(() => {
      void pollOnce();
    }, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasActiveJobs, navigate]);

  const handleStartWithSubject = (subject?: Subject) => {
    setGeneratorSubject(subject);
    setWaitingJobId(null);
    navigate('generator');
  };

  const handleLaunchJob = async (
    payload: LaunchJobPayload,
  ): Promise<LaunchJobResult> => {
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText: payload.courseText.trim(),
          subject: payload.subject,
          grade: payload.grade,
          customTitle: payload.customTitle?.trim() || undefined,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.jobId !== 'string') {
        const isLimit = response.status === 429 && data?.code === 'DAILY_LIMIT_REACHED';
        return {
          ok: false,
          isLimitReached: isLimit,
          error:
            data?.error ??
            'La génération n’a pas pu démarrer. Réessaie dans quelques instants.',
        };
      }

      const job: PendingGenerationJob = {
        jobId: data.jobId,
        title: payload.customTitle?.trim() || `Fiche de ${payload.subject}`,
        subject: payload.subject,
        grade: payload.grade,
        courseText: payload.courseText.trim(),
        customTitle: payload.customTitle?.trim() || undefined,
        createdAt: new Date().toISOString(),
        status: data.status === 'queued' ? 'queued' : 'running',
        progress: typeof data.progress === 'number' ? data.progress : 5,
        stepLabel: data.stepLabel || 'Création de ta fiche…',
        steps: data.steps || {
          preparing: 'pending',
          fiche: 'pending',
          presentation: 'pending',
          mindmap: 'pending',
          flashcards: 'pending',
          quiz: 'pending',
        },
      };

      clearDraft();
      setPendingJobs((prev) => [job, ...prev]);
      setWaitingJobId(job.jobId);
      return { ok: true, job };
    } catch {
      return {
        ok: false,
        isLimitReached: false,
        error:
          'Connexion interrompue avant le lancement. Ton cours est bien sauvegardé en brouillon : vérifie ta connexion puis clique sur « Réessayer ».',
      };
    }
  };

  const handleRetryJob = async (jobId: string): Promise<void> => {
    const target = pendingJobsRef.current.find((j) => j.jobId === jobId);
    if (!target) return;

    setPendingJobs((prev) =>
      prev.map((item) =>
        item.jobId === jobId
          ? {
              ...item,
              status: 'queued',
              progress: 5,
              stepLabel: 'Nouvelle tentative…',
              error: undefined,
              isLimitReached: false,
              steps: {
                preparing: 'pending',
                fiche: 'pending',
                presentation: 'pending',
                mindmap: 'pending',
                flashcards: 'pending',
                quiz: 'pending',
              },
            }
          : item,
      ),
    );

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText: target.courseText,
          subject: target.subject,
          grade: target.grade,
          customTitle: target.customTitle || undefined,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.jobId !== 'string') {
        const isLimit = response.status === 429 && data?.code === 'DAILY_LIMIT_REACHED';
        setPendingJobs((prev) =>
          prev.map((item) =>
            item.jobId === jobId
              ? {
                  ...item,
                  status: 'error',
                  stepLabel: 'Erreur de génération',
                  error:
                    data?.error ??
                    'Impossible de relancer la génération pour le moment. Réessaie dans quelques instants.',
                  isLimitReached: isLimit,
                }
              : item,
          ),
        );
        return;
      }

      const replacement: PendingGenerationJob = {
        ...target,
        jobId: data.jobId,
        createdAt: new Date().toISOString(),
        status: data.status === 'queued' ? 'queued' : 'running',
        progress: typeof data.progress === 'number' ? data.progress : 5,
        stepLabel: data.stepLabel || 'Création de ta fiche…',
        steps: data.steps || {
          preparing: 'pending',
          fiche: 'pending',
          presentation: 'pending',
          mindmap: 'pending',
          flashcards: 'pending',
          quiz: 'pending',
        },
        error: undefined,
        isLimitReached: false,
      };

      setPendingJobs((prev) =>
        prev.map((item) => (item.jobId === jobId ? replacement : item)),
      );
      if (waitingJobIdRef.current === jobId) {
        setWaitingJobId(replacement.jobId);
      }
    } catch {
      setPendingJobs((prev) =>
        prev.map((item) =>
          item.jobId === jobId
            ? {
                ...item,
                status: 'error',
                stepLabel: 'Connexion interrompue',
                error:
                  'Connexion interrompue pendant la nouvelle tentative. Vérifie ta connexion puis clique sur « Réessayer ».',
                isLimitReached: false,
              }
            : item,
        ),
      );
    }
  };

  const handleDismissJob = (jobId: string) => {
    setPendingJobs((prev) => prev.filter((item) => item.jobId !== jobId));
    if (waitingJobId === jobId) {
      setWaitingJobId(null);
    }
  };

  const handleDismissReadyNotice = (sheetId: string) => {
    setReadySheetIds((prev) => prev.filter((id) => id !== sheetId));
  };

  const handleOpenSheet = (sheetId: string, tab: StudyTab = 'fiche') => {
    setReadySheetIds((prev) => prev.filter((id) => id !== sheetId));
    setActiveSheetId(sheetId);
    setActiveStudyTab(tab);
    navigate('study');
  };

  const handleUpdateSheet = (updated: StudySheet) => {
    setSheets((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s)),
    );
  };

  const handleDeleteSheet = (sheetId: string) => {
    setSheets((prev) => prev.filter((s) => s.id !== sheetId));
    setReadySheetIds((prev) => prev.filter((id) => id !== sheetId));
    if (activeSheetId === sheetId) {
      setActiveSheetId(null);
      navigate('library');
    }
  };

  const activeSheet = activeSheetId
    ? sheets.find((s) => s.id === activeSheetId) ?? null
    : null;

  const activeGeneratorJob = waitingJobId
    ? pendingJobs.find((j) => j.jobId === waitingJobId) ?? null
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#111827]">
      <Navbar
        currentView={currentView}
        onNavigate={navigate}
        hasSheets={
          sheets.length > 0 || pendingJobs.length > 0 || readySheetIds.length > 0
        }
      />

      <main className="flex-1">
        {currentView === 'landing' && (
          <LandingView
            onStartWithSubject={handleStartWithSubject}
            onNavigate={navigate}
            sheetCount={sheets.length}
          />
        )}

        {currentView === 'generator' && (
          <GeneratorView
            initialSubject={generatorSubject}
            activeJob={activeGeneratorJob}
            onLaunchJob={handleLaunchJob}
            onRetryJob={handleRetryJob}
            onDismissJob={handleDismissJob}
            onGoToLibrary={() => navigate('library')}
          />
        )}

        {currentView === 'library' && (
          <LibraryView
            sheets={sheets}
            pendingJobs={pendingJobs}
            readySheetIds={readySheetIds}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
            onDeleteSheet={handleDeleteSheet}
            onRetryJob={handleRetryJob}
            onDismissJob={handleDismissJob}
            onDismissReadyNotice={handleDismissReadyNotice}
          />
        )}

        {currentView === 'study' && activeSheet && (
          <StudyView
            key={`${activeSheet.id}-${activeStudyTab}`}
            sheet={activeSheet}
            initialTab={activeStudyTab}
            onBack={() => navigate('library')}
            onUpdateSheet={handleUpdateSheet}
            onDeleteSheet={handleDeleteSheet}
          />
        )}

        {currentView === 'study' && !activeSheet && (
          <LibraryView
            sheets={sheets}
            pendingJobs={pendingJobs}
            readySheetIds={readySheetIds}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
            onDeleteSheet={handleDeleteSheet}
            onRetryJob={handleRetryJob}
            onDismissJob={handleDismissJob}
            onDismissReadyNotice={handleDismissReadyNotice}
          />
        )}

        {currentView === 'planner' && (
          <PlannerView
            sheets={sheets}
            planConfig={planConfig}
            onSavePlanConfig={setPlanConfig}
            onOpenSheet={handleOpenSheet}
            onCreateForSubject={handleStartWithSubject}
          />
        )}

        {currentView === 'dashboard' && (
          <DashboardView
            sheets={sheets}
            planConfig={planConfig}
            onNavigate={navigate}
            onOpenSheet={handleOpenSheet}
            onCreateNew={handleStartWithSubject}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
