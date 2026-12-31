import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  buildFallbackMindMap,
  buildFallbackPresentation,
  updateNotionMastery,
} from '../lib/mastery';
import { formatShortDateFR } from '../lib/sm2';
import type {
  Flashcard,
  GeneratedQuizQuestionPayload,
  QuizAttempt,
  QuizQuestion,
  StudySheet,
  StudyTab,
} from '../types';
import { FlashcardsSession } from './FlashcardsSession';
import { MindMapView } from './MindMapView';
import { PresentationViewer } from './PresentationViewer';
import { QuizSession } from './QuizSession';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface StudyViewProps {
  sheet: StudySheet;
  initialTab?: StudyTab;
  onBack: () => void;
  onUpdateSheet: (updated: StudySheet) => void;
  onDeleteSheet: (sheetId: string) => void;
}

const KIND_LABELS: Record<'date' | 'formule' | 'repere', string> = {
  date: 'Date',
  formule: 'Formule',
  repere: 'Repère',
};

function renderHighlightedSource(text: string, excerpt: string | null) {
  if (!excerpt || excerpt.trim().length < 4) {
    return text;
  }
  const needle = excerpt.trim();
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const idx = lowerText.indexOf(lowerNeedle);
  if (idx === -1) {
    return text;
  }
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);
  return (
    <>
      {before}
      <mark className="bg-[#DBEAFE] text-[#1E3A8A] rounded px-1 py-0.5 font-medium">
        {match}
      </mark>
      {after}
    </>
  );
}

export function StudyView({
  sheet,
  initialTab = 'fiche',
  onBack,
  onUpdateSheet,
  onDeleteSheet,
}: StudyViewProps) {
  const [activeTab, setActiveTab] = useState<StudyTab>(initialTab);
  const [highlightedExcerpt, setHighlightedExcerpt] = useState<string | null>(null);
  const [showExcerptsInFiche, setShowExcerptsInFiche] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [targetedNotionSession, setTargetedNotionSession] = useState<{
    notion: string;
    questions: QuizQuestion[];
  } | null>(null);
  const [isTestingNotion, setIsTestingNotion] = useState(false);
  const [notionTestError, setNotionTestError] = useState<string | null>(null);

  const masteredCount = useMemo(
    () => sheet.flashcards.filter((c) => c.status === 'mastered').length,
    [sheet.flashcards],
  );

  const mindMap = useMemo(() => buildFallbackMindMap(sheet), [sheet]);
  const presentation = useMemo(() => buildFallbackPresentation(sheet), [sheet]);

  const handleRateCard = (updatedCard: Flashcard) => {
    const nextCards = sheet.flashcards.map((c) =>
      c.id === updatedCard.id ? updatedCard : c,
    );
    onUpdateSheet({
      ...sheet,
      flashcards: nextCards,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleFavorite = (cardId: string) => {
    const nextCards = sheet.flashcards.map((c) =>
      c.id === cardId ? { ...c, favorite: !c.favorite } : c,
    );
    onUpdateSheet({
      ...sheet,
      flashcards: nextCards,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleQuizComplete = (attempt: QuizAttempt) => {
    onUpdateSheet({
      ...sheet,
      quizHistory: [attempt, ...sheet.quizHistory].slice(0, 25),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRecordNotionResult = (
    notion: string | undefined,
    isCorrect: boolean,
  ) => {
    const nextMastery = updateNotionMastery(sheet.notionMastery, notion, isCorrect);
    onUpdateSheet({
      ...sheet,
      notionMastery: nextMastery,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAppendQuizQuestions = (newQuestions: QuizQuestion[]) => {
    if (newQuestions.length === 0) return;
    onUpdateSheet({
      ...sheet,
      quiz: [...sheet.quiz, ...newQuestions],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleTestNotion = async (notion: string) => {
    setNotionTestError(null);
    setIsTestingNotion(true);
    try {
      const response = await fetch('/api/quiz/notion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseText: sheet.courseText,
          subject: sheet.subject,
          grade: sheet.grade,
          notion,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || !Array.isArray(data.questions) || data.questions.length === 0) {
        setNotionTestError(
          data?.error ?? 'Impossible de préparer les 3 questions pour cette notion.',
        );
        return;
      }

      const targeted: QuizQuestion[] = (
        data.questions as GeneratedQuizQuestionPayload[]
      ).map((q, idx) => ({
        id: `${sheet.id}-notion-${Date.now()}-${idx}`,
        type: q.type ?? 'qcm',
        notion: q.notion || notion,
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
      }));

      setTargetedNotionSession({ notion, questions: targeted });
      setActiveTab('quiz');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setNotionTestError(
        'Connexion interrompue. Vérifie ta connexion puis réessaie.',
      );
    } finally {
      setIsTestingNotion(false);
    }
  };

  const handleJumpToSource = (excerpt: string) => {
    setHighlightedExcerpt(excerpt);
    setActiveTab('source');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const tabs: Array<{ id: StudyTab; label: string }> = [
    { id: 'fiche', label: 'Fiche' },
    { id: 'presentation', label: 'Présentation' },
    { id: 'mindmap', label: 'Carte mentale' },
    { id: 'flashcards', label: `Flashcards (${sheet.flashcards.length})` },
    { id: 'quiz', label: `Quiz (${sheet.quiz.length})` },
    { id: 'source', label: 'Cours source' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 lg:py-12 animate-fade-in">
      {/* Top breadcrumb & actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4B5563] hover:text-[#111827] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour à mes fiches
        </button>

        <div className="flex items-center gap-2">
          {activeTab === 'fiche' && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] hover:border-[#9CA3AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer
            </button>
          )}
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] bg-white border border-[#E5E7EB] hover:border-[#FECACA] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Supprimer
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onDeleteSheet(sheet.id)}
                className="px-3 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-2 text-xs font-medium text-[#4B5563] bg-white border border-[#E5E7EB] rounded-lg transition-colors cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sheet Header */}
      <div className="mb-6">
        <div className="text-xs sm:text-sm text-[#6B7280] flex flex-wrap items-center gap-2">
          <span className="font-medium text-[#1D4ED8]">{sheet.subject}</span>
          <span aria-hidden="true">·</span>
          <span>{sheet.grade}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {masteredCount} / {sheet.flashcards.length}{' '}
            {sheet.flashcards.length > 1 ? 'cartes maîtrisées' : 'carte maîtrisée'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Créée le {formatShortDateFR(sheet.createdAt)}</span>
        </div>
        <h1 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-[#111827] tracking-tight text-balance">
          {sheet.title}
        </h1>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#E5E7EB] mb-8 overflow-x-auto no-print">
        <div className="flex items-center gap-6 min-w-max">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id !== 'quiz' && targetedNotionSession) {
                    setTargetedNotionSession(null);
                  }
                }}
                className={`relative pb-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#1D4ED8]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#1D4ED8]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'fiche' && (
        <article className="print-sheet bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-10 space-y-10 animate-fade-in">
          {sheet.summary && (
            <div className="pb-6 border-b border-[#F1F3F6] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <p className="text-base sm:text-lg text-[#1F2937] leading-relaxed max-w-3xl">
                {sheet.summary}
              </p>
              <button
                type="button"
                onClick={() => setShowExcerptsInFiche((prev) => !prev)}
                className="no-print text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showExcerptsInFiche
                  ? 'Masquer les extraits du cours'
                  : 'Afficher les extraits du cours'}
              </button>
            </div>
          )}

          {sheet.sections.length > 0 && (
            <section className="space-y-7">
              {sheet.sections.map((section, idx) => (
                <div key={idx}>
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111827]">
                    {String(idx + 1).padStart(2, '0')}. {section.heading}
                  </h2>
                  <ul className="mt-3 space-y-2.5">
                    {section.keyPoints.map((point, pIdx) => (
                      <li
                        key={pIdx}
                        className="flex items-start gap-3 text-sm sm:text-base text-[#374151] leading-relaxed"
                      >
                        <span
                          className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#1D4ED8] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {sheet.definitions.length > 0 && (
            <section className="pt-8 border-t border-[#E5E7EB]">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111827] mb-4">
                Définitions essentielles
              </h2>
              <dl className="divide-y divide-[#F1F3F6]">
                {sheet.definitions.map((item, idx) => (
                  <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                      <dt className="font-semibold text-[#111827] shrink-0">
                        {item.term}
                      </dt>
                      <dd className="text-sm sm:text-base text-[#374151] leading-relaxed">
                        {item.definition}
                      </dd>
                    </div>
                    {showExcerptsInFiche && (
                      <SourceExcerptBlock
                        excerpt={item.sourceExcerpt}
                        verified={item.excerptVerified}
                        onJumpToSource={handleJumpToSource}
                        compact
                      />
                    )}
                  </div>
                ))}
              </dl>
            </section>
          )}

          {sheet.datesAndFormulas.length > 0 && (
            <section className="pt-8 border-t border-[#E5E7EB]">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111827] mb-4">
                Dates, repères et formules clés
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-xs font-medium text-[#6B7280]">
                      <th className="py-2.5 pr-4">Type</th>
                      <th className="py-2.5 pr-4">Notion / Événement</th>
                      <th className="py-2.5">Repère exact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F6] text-sm">
                    {sheet.datesAndFormulas.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-3 pr-4 text-[#6B7280] whitespace-nowrap align-top">
                          {KIND_LABELS[item.kind]}
                        </td>
                        <td className="py-3 pr-4 text-[#111827] font-medium align-top">
                          {item.label}
                          {showExcerptsInFiche && item.sourceExcerpt && (
                            <div className="mt-2 font-normal">
                              <SourceExcerptBlock
                                excerpt={item.sourceExcerpt}
                                verified={item.excerptVerified}
                                onJumpToSource={handleJumpToSource}
                                compact
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3 font-mono text-sm text-[#1D4ED8] font-medium tabular-nums align-top">
                          {item.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="no-print pt-6 border-t border-[#E5E7EB] flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('flashcards')}
              className="min-h-[46px] px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
            >
              Réviser les flashcards
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('quiz')}
              className="min-h-[46px] px-5 py-2.5 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
            >
              Lancer le quiz
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presentation')}
              className="min-h-[46px] px-5 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-lg transition-colors cursor-pointer"
            >
              Voir la présentation
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mindmap')}
              className="min-h-[46px] px-5 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] hover:bg-[#DBEAFE] rounded-lg transition-colors cursor-pointer"
            >
              Explorer la carte mentale
            </button>
          </div>
        </article>
      )}

      {activeTab === 'presentation' && (
        <PresentationViewer
          presentation={presentation}
          onJumpToSource={handleJumpToSource}
          onOpenTab={(tab) => {
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {activeTab === 'mindmap' && (
        <MindMapView
          mindMap={mindMap}
          isTestingNotion={isTestingNotion}
          notionTestError={notionTestError}
          onTestNotion={(notion) => void handleTestNotion(notion)}
          onJumpToSource={handleJumpToSource}
        />
      )}

      {activeTab === 'flashcards' && (
        <FlashcardsSession
          cards={sheet.flashcards}
          onRateCard={handleRateCard}
          onToggleFavorite={handleToggleFavorite}
          onJumpToSource={handleJumpToSource}
        />
      )}

      {activeTab === 'quiz' && (
        <QuizSession
          sheetId={sheet.id}
          courseText={sheet.courseText}
          subject={sheet.subject}
          grade={sheet.grade}
          questions={sheet.quiz}
          history={sheet.quizHistory}
          notionMastery={sheet.notionMastery}
          targetedNotionSession={targetedNotionSession}
          onExitTargetedNotion={() => setTargetedNotionSession(null)}
          onQuizComplete={handleQuizComplete}
          onRecordNotionResult={handleRecordNotionResult}
          onAppendQuizQuestions={handleAppendQuizQuestions}
          onJumpToSource={handleJumpToSource}
        />
      )}

      {activeTab === 'source' && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#F1F3F6]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Texte original de ton cours
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Toutes les diapositives, questions, flashcards et notions de la carte mentale viennent exclusivement de ce texte.
              </p>
            </div>
            {highlightedExcerpt && (
              <button
                type="button"
                onClick={() => setHighlightedExcerpt(null)}
                className="text-xs font-medium text-[#4B5563] hover:text-[#111827] underline underline-offset-4 cursor-pointer"
              >
                Retirer le surlignage
              </button>
            )}
          </div>
          <div className="text-sm sm:text-base text-[#374151] leading-[1.85] whitespace-pre-wrap max-w-3xl">
            {renderHighlightedSource(sheet.courseText, highlightedExcerpt)}
          </div>
        </div>
      )}
    </div>
  );
}
