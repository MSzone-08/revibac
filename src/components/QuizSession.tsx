import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  RotateCcw,
  Shuffle,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  evaluateExplainAnswer,
  evaluateShortAnswer,
  getDifficultyLabel,
  getQuestionTypeLabel,
  getSortedNotionMasteryEntries,
  shuffleArray,
} from '../lib/mastery';
import type {
  GeneratedQuizQuestionPayload,
  GradeLevel,
  NotionMastery,
  QuizAttempt,
  QuizQuestion,
  Subject,
} from '../types';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface QuizSessionProps {
  sheetId: string;
  courseText: string;
  subject: Subject;
  grade: GradeLevel;
  questions: QuizQuestion[];
  history: QuizAttempt[];
  notionMastery?: Record<string, NotionMastery>;
  targetedNotionSession?: { notion: string; questions: QuizQuestion[] } | null;
  onExitTargetedNotion?: () => void;
  onQuizComplete: (attempt: QuizAttempt) => void;
  onRecordNotionResult: (notion: string | undefined, isCorrect: boolean) => void;
  onAppendQuizQuestions: (newQuestions: QuizQuestion[]) => void;
  onJumpToSource: (excerpt: string) => void;
}

type QuizMode = 'entrainement' | 'examen';

interface RecordedAnswer {
  optionIndex?: number;
  text?: string;
  isCorrect: boolean;
  selfGraded?: boolean;
  coveredIdeas?: string[];
  missedIdeas?: string[];
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const EXAM_DURATIONS = [10, 20, 30];

function makeQuizId(sheetId: string, prefix: string): string {
  return `${sheetId}-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function hydrateQuestion(
  sheetId: string,
  payload: GeneratedQuizQuestionPayload,
  prefix: string,
): QuizQuestion {
  return {
    id: makeQuizId(sheetId, prefix),
    type: payload.type ?? 'qcm',
    notion: payload.notion,
    difficulty: payload.difficulty ?? 'moyen',
    question: payload.question,
    options: payload.options,
    correctIndex: payload.correctIndex,
    expectedAnswer: payload.expectedAnswer,
    acceptedAnswers: payload.acceptedAnswers,
    keyIdeas: payload.keyIdeas,
    explanation: payload.explanation,
    sourceExcerpt: payload.sourceExcerpt,
    excerptVerified: payload.excerptVerified,
  };
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderTrousQuestion(question: string) {
  const parts = question.split(/_{3,}/);
  if (parts.length < 2) return question;
  return (
    <>
      {parts.map((part, idx) => (
        <span key={idx}>
          {part}
          {idx < parts.length - 1 && (
            <span
              className="inline-block align-baseline mx-1 px-4 py-0.5 min-w-[96px] border-b-2 border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] font-mono text-base text-center rounded-t"
              aria-label="trou à compléter"
            >
              …
            </span>
          )}
        </span>
      ))}
    </>
  );
}

function getExpectedAnswerDisplay(q: QuizQuestion): string {
  const type = q.type ?? 'qcm';
  if (type === 'qcm' || type === 'vrai_faux') {
    return q.options[q.correctIndex] ?? '';
  }
  return q.expectedAnswer ?? '';
}

function NotionMasteryBars({
  entries,
  title = 'Maîtrise par notion',
}: {
  entries: Array<[string, NotionMastery]>;
  title?: string;
}) {
  if (entries.length === 0) return null;
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm sm:text-base font-semibold text-[#111827]">{title}</h3>
        <span className="text-xs text-[#6B7280] tabular-nums">0 à 100 %</span>
      </div>
      <div className="space-y-3">
        {entries.map(([notion, stats]) => {
          const barColor =
            stats.score >= 75
              ? 'bg-[#047857]'
              : stats.score >= 45
                ? 'bg-[#B45309]'
                : 'bg-[#B91C1C]';
          const textColor =
            stats.score >= 75
              ? 'text-[#047857]'
              : stats.score >= 45
                ? 'text-[#B45309]'
                : 'text-[#B91C1C]';
          return (
            <div key={notion} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
                <span className="font-medium text-[#111827] truncate">{notion}</span>
                <span className={`font-semibold tabular-nums shrink-0 ${textColor}`}>
                  {stats.score} %{' '}
                  <span className="text-[#6B7280] font-normal">
                    ({stats.correct}/{stats.total})
                  </span>
                </span>
              </div>
              <div className="h-2 w-full bg-[#F1F3F6] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${barColor}`}
                  style={{ width: `${stats.score}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function QuizSession({
  sheetId,
  courseText,
  subject,
  grade,
  questions,
  history,
  notionMastery,
  targetedNotionSession,
  onExitTargetedNotion,
  onQuizComplete,
  onRecordNotionResult,
  onAppendQuizQuestions,
  onJumpToSource,
}: QuizSessionProps) {
  const [mode, setMode] = useState<QuizMode>('entrainement');

  // Active training deck (can be shuffled or have adaptive follow-ups inserted)
  const [deck, setDeck] = useState<QuizQuestion[]>(() =>
    targetedNotionSession ? targetedNotionSession.questions : questions,
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState<RecordedAnswer | null>(null);
  const [awaitingExplainGrade, setAwaitingExplainGrade] = useState<{
    text: string;
    coveredIdeas: string[];
    missedIdeas: string[];
    suggestedCorrect: boolean;
  } | null>(null);
  const [textInput, setTextInput] = useState('');
  const [recordedById, setRecordedById] = useState<Record<string, RecordedAnswer>>({});
  const [finished, setFinished] = useState(false);

  // "Encore des questions" & adaptive difficulty loading states
  const [isGeneratingMore, setIsGeneratingMore] = useState(false);
  const [moreNotice, setMoreNotice] = useState<{
    kind: 'success' | 'limit' | 'error';
    message: string;
  } | null>(null);
  const [isAdjusting, setIsAdjusting] = useState<'facile' | 'difficile' | null>(null);
  const [adjustNotice, setAdjustNotice] = useState<string | null>(null);

  // Exam mode state
  const [examDurationMin, setExamDurationMin] = useState<number>(20);
  const [examQuestionCount, setExamQuestionCount] = useState<number>(() =>
    Math.min(20, Math.max(5, questions.length)),
  );
  const [examStarted, setExamStarted] = useState(false);
  const [examDeck, setExamDeck] = useState<QuizQuestion[]>([]);
  const [examDraftAnswers, setExamDraftAnswers] = useState<
    Record<string, { optionIndex?: number; text?: string }>
  >({});
  const [examGraded, setExamGraded] = useState<Record<string, RecordedAnswer>>({});
  const [examSecondsLeft, setExamSecondsLeft] = useState(0);
  const [examFinished, setExamFinished] = useState(false);
  const [examIndex, setExamIndex] = useState(0);

  const quizTopRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);
  const prevTargetedRef = useRef(targetedNotionSession);

  // Sync deck when targetedNotionSession changes (launched from Mind Map)
  useEffect(() => {
    if (targetedNotionSession && targetedNotionSession !== prevTargetedRef.current) {
      setMode('entrainement');
      setDeck(targetedNotionSession.questions);
      setCurrentIndex(0);
      setCurrentAnswer(null);
      setAwaitingExplainGrade(null);
      setTextInput('');
      setRecordedById({});
      setFinished(false);
      setMoreNotice(null);
      setAdjustNotice(null);
    } else if (!targetedNotionSession && prevTargetedRef.current) {
      setDeck(questions);
      setCurrentIndex(0);
      setCurrentAnswer(null);
      setAwaitingExplainGrade(null);
      setTextInput('');
      setRecordedById({});
      setFinished(false);
    }
    prevTargetedRef.current = targetedNotionSession;
  }, [targetedNotionSession, questions]);

  // Keep examQuestionCount bounded when new questions are appended
  useEffect(() => {
    if (!examStarted && questions.length > 0 && examQuestionCount > questions.length) {
      setExamQuestionCount(questions.length);
    }
  }, [questions.length, examStarted, examQuestionCount]);

  // Scroll smoothly to top on question transitions
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [currentIndex, finished, examIndex, examFinished, mode]);

  // Countdown timer for Examen blanc
  useEffect(() => {
    if (mode !== 'examen' || !examStarted || examFinished) return;
    if (examSecondsLeft <= 0) {
      finishExam();
      return;
    }
    const timer = window.setInterval(() => {
      setExamSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, examStarted, examFinished, examSecondsLeft === 0]);

  const masteryEntries = useMemo(
    () => getSortedNotionMasteryEntries(notionMastery),
    [notionMastery],
  );

  const currentQuestion = deck[currentIndex];
  const currentType = currentQuestion?.type ?? 'qcm';
  const hasAnswered = currentAnswer !== null;

  const liveScore = useMemo(
    () =>
      deck.reduce((acc, q) => (recordedById[q.id]?.isCorrect ? acc + 1 : acc), 0),
    [deck, recordedById],
  );

  const commitAnswer = (question: QuizQuestion, answer: RecordedAnswer) => {
    setCurrentAnswer(answer);
    setAwaitingExplainGrade(null);
    setRecordedById((prev) => ({ ...prev, [question.id]: answer }));
    onRecordNotionResult(question.notion, answer.isCorrect);
  };

  const handleSelectOption = (optionIndex: number) => {
    if (!currentQuestion || hasAnswered) return;
    commitAnswer(currentQuestion, {
      optionIndex,
      isCorrect: optionIndex === currentQuestion.correctIndex,
    });
  };

  const handleSubmitShortAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || hasAnswered) return;
    const cleaned = textInput.trim();
    if (!cleaned) return;

    if (currentType === 'explique') {
      const evaluation = evaluateExplainAnswer(
        cleaned,
        currentQuestion.expectedAnswer,
        currentQuestion.keyIdeas,
      );
      setAwaitingExplainGrade({
        text: cleaned,
        coveredIdeas: evaluation.coveredIdeas,
        missedIdeas: evaluation.missedIdeas,
        suggestedCorrect: evaluation.suggestedCorrect,
      });
      return;
    }

    const ok = evaluateShortAnswer(
      cleaned,
      currentQuestion.expectedAnswer,
      currentQuestion.acceptedAnswers,
    );
    commitAnswer(currentQuestion, { text: cleaned, isCorrect: ok });
  };

  const handleExplainSelfGrade = (isCorrect: boolean) => {
    if (!currentQuestion || !awaitingExplainGrade) return;
    commitAnswer(currentQuestion, {
      text: awaitingExplainGrade.text,
      isCorrect,
      selfGraded: true,
      coveredIdeas: awaitingExplainGrade.coveredIdeas,
      missedIdeas: awaitingExplainGrade.missedIdeas,
    });
  };

  const handleNext = () => {
    if (!hasAnswered) return;
    setAdjustNotice(null);
    if (currentIndex + 1 < deck.length) {
      setCurrentIndex((prev) => prev + 1);
      setCurrentAnswer(null);
      setAwaitingExplainGrade(null);
      setTextInput('');
    } else {
      const finalScore = deck.reduce(
        (acc, q) => (recordedById[q.id]?.isCorrect ? acc + 1 : acc),
        0,
      );
      onQuizComplete({
        date: new Date().toISOString(),
        score: finalScore,
        total: deck.length,
        mode: targetedNotionSession ? 'notion' : 'entrainement',
        notion: targetedNotionSession?.notion,
      });
      setFinished(true);
    }
  };

  const handleRestartTraining = (shouldShuffle = false) => {
    const base = targetedNotionSession ? targetedNotionSession.questions : questions;
    setDeck(shouldShuffle ? shuffleArray(base) : base);
    setCurrentIndex(0);
    setCurrentAnswer(null);
    setAwaitingExplainGrade(null);
    setTextInput('');
    setRecordedById({});
    setFinished(false);
    setAdjustNotice(null);
  };

  const handleGenerateMore = async () => {
    if (isGeneratingMore) return;
    setMoreNotice(null);
    setIsGeneratingMore(true);

    try {
      const response = await fetch('/api/quiz/more', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText,
          subject,
          grade,
          existingQuestions: questions.map((q) => q.question),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data || !Array.isArray(data.questions)) {
        const isLimit = response.status === 429 && data?.code === 'DAILY_LIMIT_REACHED';
        setMoreNotice({
          kind: isLimit ? 'limit' : 'error',
          message:
            data?.error ??
            'Impossible d’ajouter de nouvelles questions pour le moment. Réessaie plus tard.',
        });
        return;
      }

      const hydrated = (data.questions as GeneratedQuizQuestionPayload[]).map((q) =>
        hydrateQuestion(sheetId, q, 'more'),
      );
      onAppendQuizQuestions(hydrated);

      if (!targetedNotionSession) {
        setDeck((prev) => [...prev, ...hydrated]);
      }
      setMoreNotice({
        kind: 'success',
        message: `${hydrated.length} nouvelle${hydrated.length > 1 ? 's' : ''} question${hydrated.length > 1 ? 's' : ''} ajoutée${hydrated.length > 1 ? 's' : ''} à ce cours !`,
      });
    } catch {
      setMoreNotice({
        kind: 'error',
        message: 'Connexion interrompue pendant la génération. Réessaie dans quelques instants.',
      });
    } finally {
      setIsGeneratingMore(false);
    }
  };

  const handleAdjustDifficulty = async (targetDifficulty: 'facile' | 'difficile') => {
    if (!currentQuestion || isAdjusting) return;
    setAdjustNotice(null);
    setIsAdjusting(targetDifficulty);

    try {
      const response = await fetch('/api/quiz/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText,
          subject,
          grade,
          notion: currentQuestion.notion || subject,
          targetDifficulty,
          currentQuestion: currentQuestion.question,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data || !data.question) {
        setAdjustNotice(
          data?.error ?? 'Impossible de créer une question adaptée pour le moment.',
        );
        return;
      }

      const newQ = hydrateQuestion(
        sheetId,
        data.question as GeneratedQuizQuestionPayload,
        targetDifficulty === 'difficile' ? 'hard' : 'easy',
      );
      onAppendQuizQuestions([newQ]);

      // Insert right after current question and move directly to it!
      setDeck((prev) => {
        const next = [...prev];
        next.splice(currentIndex + 1, 0, newQ);
        return next;
      });
      setCurrentIndex((prev) => prev + 1);
      setCurrentAnswer(null);
      setAwaitingExplainGrade(null);
      setTextInput('');
      setAdjustNotice(null);
    } catch {
      setAdjustNotice('Connexion interrompue. Réessaie dans un instant.');
    } finally {
      setIsAdjusting(null);
    }
  };

  // --- Examen blanc helpers ---
  const startExam = () => {
    const count = Math.min(questions.length, Math.max(1, examQuestionCount));
    const chosen = shuffleArray(questions).slice(0, count);
    setExamDeck(chosen);
    setExamDraftAnswers({});
    setExamGraded({});
    setExamIndex(0);
    setExamSecondsLeft(examDurationMin * 60);
    setExamFinished(false);
    setExamStarted(true);
  };

  const finishExam = () => {
    const graded: Record<string, RecordedAnswer> = {};
    let totalPoints = 0;

    for (const q of examDeck) {
      const draft = examDraftAnswers[q.id];
      const qType = q.type ?? 'qcm';
      let result: RecordedAnswer;

      if (qType === 'qcm' || qType === 'vrai_faux') {
        const ok = draft?.optionIndex !== undefined && draft.optionIndex === q.correctIndex;
        result = { optionIndex: draft?.optionIndex, isCorrect: ok };
      } else if (qType === 'explique') {
        const ev = evaluateExplainAnswer(draft?.text ?? '', q.expectedAnswer, q.keyIdeas);
        result = {
          text: draft?.text ?? '',
          isCorrect: ev.suggestedCorrect,
          coveredIdeas: ev.coveredIdeas,
          missedIdeas: ev.missedIdeas,
        };
      } else {
        const ok = evaluateShortAnswer(draft?.text ?? '', q.expectedAnswer, q.acceptedAnswers);
        result = { text: draft?.text ?? '', isCorrect: ok };
      }

      graded[q.id] = result;
      if (result.isCorrect) totalPoints += 1;
      onRecordNotionResult(q.notion, result.isCorrect);
    }

    const scoreOutOf20 =
      examDeck.length > 0 ? Math.round((totalPoints / examDeck.length) * 200) / 10 : 0;

    setExamGraded(graded);
    setExamFinished(true);
    onQuizComplete({
      date: new Date().toISOString(),
      score: totalPoints,
      total: examDeck.length,
      mode: 'examen',
      scoreOutOf20,
      durationSeconds: Math.max(0, examDurationMin * 60 - examSecondsLeft),
    });
  };

  if (questions.length === 0 && !targetedNotionSession) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center space-y-4">
        <p className="text-[#6B7280]">Aucune question disponible pour cette fiche.</p>
        <button
          type="button"
          onClick={() => void handleGenerateMore()}
          disabled={isGeneratingMore}
          className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
        >
          {isGeneratingMore ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Plus className="w-4 h-4" />
          )}
          Encore des questions
        </button>
      </div>
    );
  }

  return (
    <div ref={quizTopRef} className="max-w-3xl mx-auto space-y-6 scroll-mt-24">
      {/* Targeted notion header when launched from Mind Map */}
      {targetedNotionSession && (
        <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              Test ciblé depuis la carte mentale
            </p>
            <p className="text-sm sm:text-base font-semibold text-[#1E3A8A] truncate">
              {targetedNotionSession.notion} ({targetedNotionSession.questions.length} questions)
            </p>
          </div>
          {onExitTargetedNotion && (
            <button
              type="button"
              onClick={onExitTargetedNotion}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E3A8A] bg-white border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Revenir au quiz complet
            </button>
          )}
        </div>
      )}

      {/* Mode switcher + "Encore des questions" action */}
      {!targetedNotionSession && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => {
                setMode('entrainement');
                setExamStarted(false);
                setExamFinished(false);
              }}
              className={`min-h-[40px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'entrainement'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              Entraînement ({questions.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('examen');
                setExamStarted(false);
                setExamFinished(false);
              }}
              className={`min-h-[40px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'examen'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              Examen blanc
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'entrainement' && !finished && (
              <button
                type="button"
                onClick={() => handleRestartTraining(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                Mélanger
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGenerateMore()}
              disabled={isGeneratingMore}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isGeneratingMore ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Génération…
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Encore des questions
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Notice for "Encore des questions" */}
      {moreNotice && (
        <div
          role={moreNotice.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-sm ${
            moreNotice.kind === 'success'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : moreNotice.kind === 'limit'
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {moreNotice.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : moreNotice.kind === 'limit' ? (
            <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{moreNotice.message}</span>
        </div>
      )}

      {/* ================= EXAMEN BLANC MODE ================= */}
      {mode === 'examen' && !examStarted && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-6 animate-fade-in">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#111827]">
              Mode Examen blanc
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B5563] leading-relaxed">
              Conditions d’examen : chronomètre visible, aucune correction avant la fin, note sur 20 et bilan complet des notions à retravailler.
            </p>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-[#111827]">
              Durée de l’épreuve
            </legend>
            <div className="grid grid-cols-3 gap-2.5">
              {EXAM_DURATIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setExamDurationMin(mins)}
                  className={`min-h-[48px] px-4 py-3 text-sm font-semibold rounded-xl border transition-colors cursor-pointer tabular-nums ${
                    examDurationMin === mins
                      ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                      : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#9CA3AF]'
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-[#111827]">
              Nombre de questions
            </legend>
            <div className="flex flex-wrap gap-2.5">
              {[10, 15, 20, questions.length]
                .filter((n, idx, arr) => n > 0 && n <= questions.length && arr.indexOf(n) === idx)
                .sort((a, b) => a - b)
                .map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setExamQuestionCount(count)}
                    className={`min-h-[48px] px-4 py-2.5 text-sm font-semibold rounded-xl border transition-colors cursor-pointer tabular-nums ${
                      examQuestionCount === count
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                        : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#9CA3AF]'
                    }`}
                  >
                    {count === questions.length ? `Toutes (${count})` : `${count} questions`}
                  </button>
                ))}
            </div>
          </fieldset>

          <button
            type="button"
            onClick={startExam}
            className="w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer"
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
            Démarrer l’examen blanc
          </button>
        </div>
      )}

      {mode === 'examen' && examStarted && !examFinished && (() => {
        const eq = examDeck[examIndex];
        const eqType = eq.type ?? 'qcm';
        const draft = examDraftAnswers[eq.id] ?? {};
        const answeredCount = examDeck.filter((item) => {
          const d = examDraftAnswers[item.id];
          return d && (d.optionIndex !== undefined || (d.text && d.text.trim().length > 0));
        }).length;
        const isLowTime = examSecondsLeft <= 60;

        return (
          <div className="space-y-5 animate-fade-in">
            {/* Timer & progress bar */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-[#4B5563] tabular-nums">
                Question <strong className="text-[#111827]">{examIndex + 1}</strong> / {examDeck.length}
                <span className="mx-2 text-[#D1D5DB]">·</span>
                <span>{answeredCount} répondue{answeredCount > 1 ? 's' : ''}</span>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 font-mono text-base font-semibold tabular-nums ${
                  isLowTime ? 'text-[#B91C1C]' : 'text-[#111827]'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {formatTimer(examSecondsLeft)}
              </div>
            </div>

            {/* Quick question jump strip */}
            <div className="flex flex-wrap gap-1.5">
              {examDeck.map((item, idx) => {
                const d = examDraftAnswers[item.id];
                const filled =
                  !!d && (d.optionIndex !== undefined || (d.text && d.text.trim().length > 0));
                const active = idx === examIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setExamIndex(idx)}
                    className={`w-9 h-9 text-xs font-semibold rounded-lg border transition-colors tabular-nums cursor-pointer ${
                      active
                        ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                        : filled
                          ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                          : 'border-[#E5E7EB] bg-white text-[#4B5563]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Active exam question (no feedback shown) */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280]">
                <span className="font-semibold text-[#1D4ED8]">
                  {getQuestionTypeLabel(eq)}
                </span>
                {eq.notion && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{eq.notion}</span>
                  </>
                )}
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] leading-snug">
                {eqType === 'trous' ? renderTrousQuestion(eq.question) : eq.question}
              </h3>

              {(eqType === 'qcm' || eqType === 'vrai_faux') ? (
                <div className={eqType === 'vrai_faux' ? 'grid grid-cols-2 gap-3' : 'space-y-3'}>
                  {eq.options.map((option, optIdx) => {
                    const selected = draft.optionIndex === optIdx;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() =>
                          setExamDraftAnswers((prev) => ({
                            ...prev,
                            [eq.id]: { optionIndex: optIdx },
                          }))
                        }
                        className={`min-h-[52px] w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#9CA3AF] text-[#111827]'
                        }`}
                      >
                        {eqType === 'qcm' && (
                          <span className="font-mono text-xs font-medium mt-0.5 shrink-0 w-5">
                            {OPTION_LETTERS[optIdx]}.
                          </span>
                        )}
                        <span className="text-sm sm:text-base leading-snug flex-1">
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <label htmlFor={`exam-input-${eq.id}`} className="sr-only">
                    Ta réponse
                  </label>
                  {eqType === 'explique' ? (
                    <textarea
                      id={`exam-input-${eq.id}`}
                      rows={4}
                      value={draft.text ?? ''}
                      onChange={(e) =>
                        setExamDraftAnswers((prev) => ({
                          ...prev,
                          [eq.id]: { text: e.target.value },
                        }))
                      }
                      placeholder="Rédige ton explication avec tes mots…"
                      className="w-full p-4 text-base text-[#111827] bg-[#F9FAFB] border border-[#D1D5DB] rounded-xl focus:bg-white focus:border-[#1D4ED8] focus:outline-none resize-y"
                    />
                  ) : (
                    <input
                      id={`exam-input-${eq.id}`}
                      type="text"
                      value={draft.text ?? ''}
                      onChange={(e) =>
                        setExamDraftAnswers((prev) => ({
                          ...prev,
                          [eq.id]: { text: e.target.value },
                        }))
                      }
                      placeholder={
                        eqType === 'trous'
                          ? 'Écris le mot ou l’expression manquante…'
                          : 'Écris ta réponse courte…'
                      }
                      className="w-full min-h-[50px] px-4 py-3 text-base text-[#111827] bg-[#F9FAFB] border border-[#D1D5DB] rounded-xl focus:bg-white focus:border-[#1D4ED8] focus:outline-none"
                    />
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-[#F1F3F6] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={examIndex === 0}
                  onClick={() => setExamIndex((prev) => Math.max(0, prev - 1))}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-lg cursor-pointer disabled:opacity-40"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Précédente
                </button>

                <div className="flex items-center gap-2.5">
                  {examIndex + 1 < examDeck.length && (
                    <button
                      type="button"
                      onClick={() => setExamIndex((prev) => prev + 1)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg cursor-pointer"
                    >
                      Suivante
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={finishExam}
                    className="min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
                  >
                    Terminer et corriger
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {mode === 'examen' && examFinished && (() => {
        const score = examDeck.reduce(
          (acc, q) => (examGraded[q.id]?.isCorrect ? acc + 1 : acc),
          0,
        );
        const note20 =
          examDeck.length > 0 ? Math.round((score / examDeck.length) * 200) / 10 : 0;
        const weakNotionsMap = new Map<string, { missed: number; total: number }>();
        for (const q of examDeck) {
          const n = q.notion || 'Notion clé';
          const curr = weakNotionsMap.get(n) ?? { missed: 0, total: 0 };
          curr.total += 1;
          if (!examGraded[q.id]?.isCorrect) curr.missed += 1;
          weakNotionsMap.set(n, curr);
        }
        const weakNotions = [...weakNotionsMap.entries()].filter(([, v]) => v.missed > 0);

        return (
          <div className="space-y-6 animate-fade-in">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-sm text-[#6B7280]">Résultat de l’examen blanc</p>
                <p className="mt-1 font-display text-4xl sm:text-5xl font-bold text-[#111827] tabular-nums">
                  {String(note20).replace('.', ',')} / 20
                </p>
                <p className="mt-2 text-sm text-[#4B5563] tabular-nums">
                  {score} réponse{score > 1 ? 's' : ''} juste{score > 1 ? 's' : ''} sur {examDeck.length}
                  {' · '}
                  Ce résultat sert uniquement à t’entraîner sur ton cours.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExamStarted(false);
                  setExamFinished(false);
                }}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Nouvel examen blanc
              </button>
            </div>

            {weakNotions.length > 0 && (
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-5 sm:p-6 space-y-2.5">
                <h3 className="text-sm sm:text-base font-semibold text-[#92400E]">
                  Notions à retravailler
                </h3>
                <ul className="space-y-1.5 text-sm text-[#92400E]">
                  {weakNotions.map(([notion, stats]) => (
                    <li key={notion} className="tabular-nums">
                      • <strong>{notion}</strong> — {stats.missed} erreur{stats.missed > 1 ? 's' : ''} sur {stats.total} question{stats.total > 1 ? 's' : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <NotionMasteryBars entries={masteryEntries} />

            <div className="space-y-4">
              <h3 className="text-base font-semibold text-[#111827]">
                Correction détaillée question par question
              </h3>
              {examDeck.map((q, idx) => {
                const res = examGraded[q.id];
                const ok = !!res?.isCorrect;
                const qType = q.type ?? 'qcm';
                const studentText =
                  qType === 'qcm' || qType === 'vrai_faux'
                    ? res?.optionIndex !== undefined
                      ? q.options[res.optionIndex]
                      : 'Sans réponse'
                    : res?.text?.trim() || 'Sans réponse';

                return (
                  <div
                    key={q.id}
                    className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#6B7280]">
                          {getQuestionTypeLabel(q)}
                          {q.notion ? ` · ${q.notion}` : ''}
                        </p>
                        <p className="mt-1 text-sm sm:text-base font-semibold text-[#111827]">
                          {idx + 1}. {q.question}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                          ok ? 'text-[#047857]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {ok ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            Juste
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4" />
                            À revoir
                          </>
                        )}
                      </span>
                    </div>
                    {!ok && (
                      <p className="text-sm text-[#B91C1C]">
                        Ta réponse : {studentText}
                      </p>
                    )}
                    <p className="text-sm text-[#047857] font-medium">
                      Réponse attendue : {getExpectedAnswerDisplay(q)}
                    </p>
                    {q.explanation && (
                      <p className="text-sm text-[#4B5563] leading-relaxed">
                        {q.explanation}
                      </p>
                    )}
                    <SourceExcerptBlock
                      excerpt={q.sourceExcerpt}
                      verified={q.excerptVerified}
                      onJumpToSource={onJumpToSource}
                      compact
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ================= ENTRAÎNEMENT MODE ================= */}
      {mode === 'entrainement' && finished && (() => {
        const pct = deck.length > 0 ? Math.round((liveScore / deck.length) * 100) : 0;
        const message =
          pct >= 80
            ? 'Très solide ! Tu maîtrises l’essentiel de cette série.'
            : pct >= 50
              ? 'Bon rythme ! Revois les notions ci-dessous pour consolider.'
              : 'Continue comme ça : relis les extraits exacts puis relance une série.';

        return (
          <div className="space-y-6 animate-fade-in">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-sm text-[#6B7280]">
                  {targetedNotionSession
                    ? `Résultat · ${targetedNotionSession.notion}`
                    : 'Résultat de l’entraînement'}
                </p>
                <p className="mt-1 font-display text-4xl font-bold text-[#111827] tabular-nums">
                  {liveScore} / {deck.length}{' '}
                  <span className="text-lg font-medium text-[#6B7280]">
                    ({pct} %)
                  </span>
                </p>
                <p className="mt-2 text-sm sm:text-base text-[#4B5563]">{message}</p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRestartTraining(true)}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Refaire mélangé
                </button>
              </div>
            </div>

            <NotionMasteryBars entries={masteryEntries} />

            <div className="space-y-4">
              <h3 className="text-base font-semibold text-[#111827]">
                Correction détaillée
              </h3>
              {deck.map((q, idx) => {
                const res = recordedById[q.id];
                const ok = !!res?.isCorrect;
                const qType = q.type ?? 'qcm';
                const studentText =
                  qType === 'qcm' || qType === 'vrai_faux'
                    ? res?.optionIndex !== undefined
                      ? q.options[res.optionIndex]
                      : '—'
                    : res?.text ?? '—';

                return (
                  <div
                    key={q.id}
                    className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#6B7280]">
                          {getQuestionTypeLabel(q)}
                          {q.notion ? ` · ${q.notion}` : ''}
                        </p>
                        <p className="mt-1 text-sm sm:text-base font-semibold text-[#111827]">
                          {idx + 1}. {q.question}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                          ok ? 'text-[#047857]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {ok ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            Juste
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4" />
                            Erreur
                          </>
                        )}
                      </span>
                    </div>
                    {!ok && (
                      <p className="text-sm text-[#B91C1C]">
                        Ta réponse : {studentText}
                      </p>
                    )}
                    <p className="text-sm text-[#047857] font-medium">
                      Bonne réponse : {getExpectedAnswerDisplay(q)}
                    </p>
                    {q.explanation && (
                      <p className="text-sm text-[#4B5563] leading-relaxed">
                        {q.explanation}
                      </p>
                    )}
                    <SourceExcerptBlock
                      excerpt={q.sourceExcerpt}
                      verified={q.excerptVerified}
                      onJumpToSource={onJumpToSource}
                      compact
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {mode === 'entrainement' && !finished && currentQuestion && (
        <div className="space-y-5">
          {/* Progress header with live score */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6B7280] tabular-nums">
            <span>
              Question {currentIndex + 1} sur {deck.length}
            </span>
            <div className="flex items-center gap-4">
              {history.length > 0 && !targetedNotionSession && (
                <span>
                  Meilleur score :{' '}
                  {Math.max(...history.map((h) => Math.round((h.score / h.total) * 100)))} %
                </span>
              )}
              <span className="font-semibold text-[#111827]">
                Score : {liveScore}/{deck.length}
              </span>
            </div>
          </div>

          <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all duration-300"
              style={{
                width: `${Math.round(((currentIndex + (hasAnswered ? 1 : 0)) / deck.length) * 100)}%`,
              }}
            />
          </div>

          {/* Question Card */}
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-8 animate-fade-in">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] mb-3">
              <span className="font-semibold text-[#1D4ED8]">
                {getQuestionTypeLabel(currentQuestion)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{getDifficultyLabel(currentQuestion.difficulty)}</span>
              {currentQuestion.notion && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{currentQuestion.notion}</span>
                </>
              )}
            </div>

            <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] leading-snug">
              {currentType === 'trous'
                ? renderTrousQuestion(currentQuestion.question)
                : currentQuestion.question}
            </h3>

            {/* Input area by question type */}
            {(currentType === 'qcm' || currentType === 'vrai_faux') && (
              <div
                className={`mt-6 ${
                  currentType === 'vrai_faux' ? 'grid grid-cols-2 gap-3' : 'space-y-3'
                }`}
              >
                {currentQuestion.options.map((option, optionIdx) => {
                  const isSelected = currentAnswer?.optionIndex === optionIdx;
                  const isOptionCorrect = optionIdx === currentQuestion.correctIndex;

                  let classes =
                    'border-[#E5E7EB] bg-white hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/40 text-[#111827] cursor-pointer';
                  if (hasAnswered) {
                    if (isOptionCorrect) {
                      classes =
                        'border-[#047857] bg-[#ECFDF5] text-[#065F46] cursor-default';
                    } else if (isSelected && !isOptionCorrect) {
                      classes =
                        'border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B] cursor-default';
                    } else {
                      classes =
                        'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] cursor-default';
                    }
                  }

                  return (
                    <button
                      key={optionIdx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectOption(optionIdx)}
                      className={`min-h-[54px] w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 ${classes}`}
                    >
                      {currentType === 'qcm' && (
                        <span className="font-mono text-xs font-medium mt-0.5 shrink-0 w-5">
                          {OPTION_LETTERS[optionIdx]}.
                        </span>
                      )}
                      <span className="text-sm sm:text-base leading-snug flex-1">
                        {option}
                      </span>
                      {hasAnswered && isOptionCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      {hasAnswered && isSelected && !isOptionCorrect && (
                        <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {(currentType === 'trous' || currentType === 'ouverte' || currentType === 'explique') && (
              <form onSubmit={handleSubmitShortAnswer} className="mt-6 space-y-3">
                {currentType === 'explique' ? (
                  <textarea
                    rows={4}
                    disabled={hasAnswered || !!awaitingExplainGrade}
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Explique avec tes mots les idées essentielles du cours…"
                    className="w-full p-4 text-base text-[#111827] bg-[#F9FAFB] border border-[#D1D5DB] rounded-xl focus:bg-white focus:border-[#1D4ED8] focus:outline-none resize-y disabled:opacity-70"
                  />
                ) : (
                  <input
                    type="text"
                    disabled={hasAnswered}
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={
                      currentType === 'trous'
                        ? 'Écris le mot ou groupe de mots manquant…'
                        : 'Écris ta réponse courte…'
                    }
                    className="w-full min-h-[52px] px-4 py-3 text-base text-[#111827] bg-[#F9FAFB] border border-[#D1D5DB] rounded-xl focus:bg-white focus:border-[#1D4ED8] focus:outline-none disabled:opacity-70"
                  />
                )}

                {!hasAnswered && !awaitingExplainGrade && (
                  <button
                    type="submit"
                    disabled={textInput.trim().length === 0}
                    className="w-full sm:w-auto min-h-[48px] px-6 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {currentType === 'explique' ? 'Comparer avec le cours' : 'Valider ma réponse'}
                  </button>
                )}
              </form>
            )}

            {/* Self-check step for "Explique avec tes mots" */}
            {awaitingExplainGrade && !hasAnswered && (
              <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-4 animate-fade-in">
                <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
                  <p className="text-xs font-semibold text-[#6B7280]">
                    Réponse modèle du cours
                  </p>
                  <p className="text-sm sm:text-base text-[#111827] leading-relaxed">
                    {currentQuestion.expectedAnswer}
                  </p>
                </div>

                {(awaitingExplainGrade.coveredIdeas.length > 0 ||
                  awaitingExplainGrade.missedIdeas.length > 0) && (
                  <div className="space-y-2 text-sm">
                    {awaitingExplainGrade.coveredIdeas.map((idea, idx) => (
                      <p key={`ok-${idx}`} className="flex items-start gap-2 text-[#065F46]">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#047857]" />
                        <span>{idea}</span>
                      </p>
                    ))}
                    {awaitingExplainGrade.missedIdeas.map((idea, idx) => (
                      <p key={`miss-${idx}`} className="flex items-start gap-2 text-[#92400E]">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                        <span>Idée à compléter : {idea}</span>
                      </p>
                    ))}
                  </div>
                )}

                <p className="text-sm font-medium text-[#111827]">
                  Est-ce que tu avais compris l’essentiel ?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleExplainSelfGrade(true)}
                    className="min-h-[48px] px-4 py-3 text-sm font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] rounded-xl cursor-pointer"
                  >
                    Oui, j’avais l’essentiel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExplainSelfGrade(false)}
                    className="min-h-[48px] px-4 py-3 text-sm font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] rounded-xl cursor-pointer"
                  >
                    Non, à retravailler
                  </button>
                </div>
              </div>
            )}

            {/* Immediate Correction + Explanation + Source + Adaptive Difficulty */}
            {hasAnswered && (
              <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-4 animate-fade-in">
                <div className="flex items-center gap-2">
                  {currentAnswer.isCorrect ? (
                    <p className="text-sm font-semibold text-[#047857] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Bravo, c’est juste !
                    </p>
                  ) : (
                    <p className="text-sm font-semibold text-[#B91C1C] inline-flex items-center gap-1.5">
                      <XCircle className="w-4 h-4" />
                      Réponse attendue : {getExpectedAnswerDisplay(currentQuestion)}
                    </p>
                  )}
                </div>

                {currentQuestion.explanation && (
                  <p className="text-sm sm:text-base text-[#374151] leading-relaxed">
                    {currentQuestion.explanation}
                  </p>
                )}

                <SourceExcerptBlock
                  excerpt={currentQuestion.sourceExcerpt}
                  verified={currentQuestion.excerptVerified}
                  onJumpToSource={onJumpToSource}
                />

                {adjustNotice && (
                  <p className="text-xs text-[#B91C1C]">{adjustNotice}</p>
                )}

                {/* Adaptive follow-up buttons + Next */}
                <div className="pt-2 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!!isAdjusting}
                      onClick={() => void handleAdjustDifficulty('difficile')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] bg-[#F9FAFB] border border-[#D1D5DB] hover:border-[#1D4ED8] hover:text-[#1D4ED8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isAdjusting === 'difficile' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <TrendingUp className="w-3.5 h-3.5" />
                      )}
                      Une question plus dure sur cette notion
                    </button>
                    <button
                      type="button"
                      disabled={!!isAdjusting}
                      onClick={() => void handleAdjustDifficulty('facile')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] bg-[#F9FAFB] border border-[#D1D5DB] hover:border-[#047857] hover:text-[#047857] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isAdjusting === 'facile' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      Une question plus facile
                    </button>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNext}
                      className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {currentIndex + 1 < deck.length
                        ? 'Question suivante'
                        : 'Voir mon score'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
