import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { QuizAttempt, QuizQuestion } from '../types';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface QuizSessionProps {
  questions: QuizQuestion[];
  history: QuizAttempt[];
  onQuizComplete: (attempt: QuizAttempt) => void;
  onJumpToSource: (excerpt: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function QuizSession({
  questions,
  history,
  onQuizComplete,
  onJumpToSource,
}: QuizSessionProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const quizTopRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    quizTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [currentIndex, finished]);

  const currentQuestion = questions[currentIndex];
  const hasAnswered = selectedIndex !== null;
  const isCorrect =
    hasAnswered && currentQuestion && selectedIndex === currentQuestion.correctIndex;
  const liveScore =
    answers.reduce(
      (acc, ans, idx) => (ans === questions[idx].correctIndex ? acc + 1 : acc),
      0,
    ) + (isCorrect ? 1 : 0);

  const handleSelectOption = (optionIndex: number) => {
    if (hasAnswered) return;
    setSelectedIndex(optionIndex);
  };

  const handleNext = () => {
    if (selectedIndex === null) return;
    const nextAnswers = [...answers, selectedIndex];
    setAnswers(nextAnswers);

    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedIndex(null);
    } else {
      const score = nextAnswers.reduce(
        (acc, ans, idx) => (ans === questions[idx].correctIndex ? acc + 1 : acc),
        0,
      );
      onQuizComplete({
        date: new Date().toISOString(),
        score,
        total: questions.length,
      });
      setFinished(true);
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setSelectedIndex(null);
    setAnswers([]);
    setFinished(false);
  };

  if (questions.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center text-[#6B7280]">
        Aucune question de quiz disponible pour cette fiche.
      </div>
    );
  }

  if (finished) {
    const score = answers.reduce(
      (acc, ans, idx) => (ans === questions[idx].correctIndex ? acc + 1 : acc),
      0,
    );
    const pct = Math.round((score / questions.length) * 100);
    const message =
      pct >= 80
        ? 'Excellent travail, tu maîtrises bien ce chapitre !'
        : pct >= 50
        ? 'Bon début ! Revois les points manqués juste en dessous.'
        : 'Pas de souci, c’est en s’entraînant que ça rentre. Relis les extraits et réessaie.';

    return (
      <div
        ref={quizTopRef}
        className="max-w-3xl mx-auto space-y-6 animate-fade-in scroll-mt-24"
      >
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <p className="text-sm text-[#6B7280]">Résultat du quiz</p>
            <p className="mt-1 font-display text-4xl font-bold text-[#111827] tabular-nums">
              {score} / {questions.length}{' '}
              <span className="text-lg font-medium text-[#6B7280]">
                ({pct} %)
              </span>
            </p>
            <p className="mt-2 text-sm sm:text-base text-[#4B5563]">{message}</p>
          </div>

          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Refaire le quiz
          </button>
        </div>

        {/* Detailed review of every question */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-[#111827]">
            Correction détaillée
          </h3>
          {questions.map((q, idx) => {
            const userAns = answers[idx];
            const ok = userAns === q.correctIndex;
            return (
              <div
                key={q.id}
                className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm sm:text-base font-semibold text-[#111827]">
                    {idx + 1}. {q.question}
                  </p>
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
                    Ta réponse : {q.options[userAns]}
                  </p>
                )}
                <p className="text-sm text-[#047857] font-medium">
                  Bonne réponse : {q.options[q.correctIndex]}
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
  }

  return (
    <div ref={quizTopRef} className="max-w-3xl mx-auto space-y-6 scroll-mt-24">
      {/* Progress Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6B7280] tabular-nums">
        <span>
          Question {currentIndex + 1} sur {questions.length}
        </span>
        <div className="flex items-center gap-4">
          {history.length > 0 && (
            <span>
              Meilleur score :{' '}
              {Math.max(...history.map((h) => Math.round((h.score / h.total) * 100)))} %
            </span>
          )}
          <span className="font-semibold text-[#111827]">
            Score : {liveScore}/{questions.length}
          </span>
        </div>
      </div>

      <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
        <div
          className="h-full bg-[#1D4ED8] transition-all duration-300"
          style={{
            width: `${Math.round(((currentIndex + (hasAnswered ? 1 : 0)) / questions.length) * 100)}%`,
          }}
        />
      </div>

      {/* Question Card */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 animate-fade-in">
        <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] leading-snug">
          {currentQuestion.question}
        </h3>

        <div className="mt-6 space-y-3">
          {currentQuestion.options.map((option, optionIdx) => {
            const isSelected = selectedIndex === optionIdx;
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
                className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${classes}`}
              >
                <span className="font-mono text-xs font-medium mt-0.5 shrink-0 w-5">
                  {OPTION_LETTERS[optionIdx]}.
                </span>
                <span className="text-sm sm:text-base leading-snug flex-1">
                  {option}
                </span>
                {hasAnswered && isOptionCorrect && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    Exact
                  </span>
                )}
                {hasAnswered && isSelected && !isOptionCorrect && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] shrink-0">
                    <XCircle className="w-4 h-4" />
                    Incorrect
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Immediate Correction + Explanation + Verbatim Course Excerpt */}
        {hasAnswered && (
          <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-4 animate-fade-in">
            <div className="flex items-center gap-2">
              {isCorrect ? (
                <p className="text-sm font-semibold text-[#047857] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Bravo, c’est la bonne réponse !
                </p>
              ) : (
                <p className="text-sm font-semibold text-[#B91C1C] inline-flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" />
                  Ce n’est pas celle-là. Regarde l’explication ci-dessous.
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

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {currentIndex + 1 < questions.length
                  ? 'Question suivante'
                  : 'Voir mon score'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
