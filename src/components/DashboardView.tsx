import { useMemo } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { formatShortDateFR, isCardDifficult, isCardDue } from '../lib/sm2';
import { daysUntilDate } from '../lib/storage';
import {
  SUBJECTS,
  type AppView,
  type PlanConfig,
  type StudySheet,
  type StudyTab,
  type Subject,
} from '../types';

interface DashboardViewProps {
  sheets: StudySheet[];
  planConfig: PlanConfig | null;
  onNavigate: (view: AppView) => void;
  onOpenSheet: (sheetId: string, tab?: StudyTab) => void;
  onCreateNew: (subject?: Subject) => void;
}

export function DashboardView({
  sheets,
  planConfig,
  onNavigate,
  onOpenSheet,
  onCreateNew,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    let totalCards = 0;
    let masteredCards = 0;
    let dueCards = 0;
    let difficultCards = 0;

    for (const sheet of sheets) {
      for (const card of sheet.flashcards) {
        totalCards += 1;
        if (card.status === 'mastered') masteredCards += 1;
        if (isCardDue(card)) dueCards += 1;
        if (isCardDifficult(card)) difficultCards += 1;
      }
    }

    const masteryPct =
      totalCards > 0 ? Math.round((masteredCards / totalCards) * 100) : 0;

    return { totalCards, masteredCards, dueCards, difficultCards, masteryPct };
  }, [sheets]);

  const subjectProgress = useMemo(() => {
    return SUBJECTS.map((subject) => {
      const subjectSheets = sheets.filter((s) => s.subject === subject);
      let total = 0;
      let mastered = 0;
      let difficult = 0;
      for (const s of subjectSheets) {
        for (const c of s.flashcards) {
          total += 1;
          if (c.status === 'mastered') mastered += 1;
          if (isCardDifficult(c)) difficult += 1;
        }
      }
      return {
        subject,
        sheetCount: subjectSheets.length,
        total,
        mastered,
        difficult,
        pct: total > 0 ? Math.round((mastered / total) * 100) : 0,
      };
    }).filter((item) => item.sheetCount > 0);
  }, [sheets]);

  const prioritySheets = useMemo(() => {
    return [...sheets]
      .map((s) => ({
        sheet: s,
        dueCount: s.flashcards.filter((c) => isCardDue(c)).length,
        difficultCount: s.flashcards.filter((c) => isCardDifficult(c)).length,
      }))
      .filter((item) => item.dueCount > 0 || item.difficultCount > 0)
      .sort((a, b) => b.difficultCount - a.difficultCount || b.dueCount - a.dueCount)
      .slice(0, 4);
  }, [sheets]);

  const daysLeft = planConfig ? daysUntilDate(planConfig.examDate) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 lg:py-14 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111827] tracking-tight">
            Tableau de bord
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#4B5563]">
            Suis ton avancée vers le baccalauréat, matière par matière.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onCreateNew()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nouvelle fiche
        </button>
      </div>

      {/* 4 Key Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden tabular-nums">
        <div className="p-5 sm:p-6 border-b lg:border-b-0 border-r border-[#E5E7EB]">
          <p className="text-xs text-[#6B7280]">Fiches créées</p>
          <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#111827]">
            {sheets.length}
          </p>
        </div>

        <div className="p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-[#E5E7EB]">
          <p className="text-xs text-[#6B7280]">Cartes maîtrisées</p>
          <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#047857]">
            {stats.masteredCards}
            <span className="text-base font-medium text-[#6B7280]">
              {' '}/ {stats.totalCards}
            </span>
          </p>
        </div>

        <div className="p-5 sm:p-6 border-r border-[#E5E7EB]">
          <p className="text-xs text-[#6B7280]">À revoir aujourd’hui</p>
          <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#B45309]">
            {stats.dueCards}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#6B7280]">Avant l’examen</p>
          {daysLeft !== null && daysLeft >= 0 ? (
            <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#1D4ED8]">
              {daysLeft === 0 ? 'Jour J' : `J-${daysLeft}`}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
            >
              Fixer une date
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {sheets.length === 0 ? (
        <div className="mt-8 bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <h2 className="font-display text-xl font-semibold text-[#111827]">
            Prêt à lancer ta première révision ?
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[#4B5563] max-w-md mx-auto">
            Colle un premier cours : ta progression par matière et tes cartes à revoir s’afficheront ici automatiquement.
          </p>
          <button
            type="button"
            onClick={() => onCreateNew()}
            className="mt-6 inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
          >
            Créer ma première fiche
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Progress by subject */}
          <section className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2 className="font-display text-xl font-semibold text-[#111827]">
                Progression par matière
              </h2>
              <span className="text-xs text-[#6B7280] tabular-nums">
                Global : {stats.masteryPct} %
              </span>
            </div>

            <div className="space-y-5">
              {subjectProgress.map((item) => (
                <div key={item.subject}>
                  <div className="flex items-baseline justify-between gap-3 mb-1.5">
                    <span className="text-sm font-semibold text-[#111827]">
                      {item.subject}
                    </span>
                    <span className="text-xs text-[#6B7280] tabular-nums">
                      {item.mastered} / {item.total}{' '}
                      {item.total > 1 ? 'maîtrisées' : 'maîtrisée'} ({item.pct} %)
                      {item.difficult > 0 && (
                        <span className="text-[#B45309] ml-2">
                          · {item.difficult} difficile{item.difficult > 1 ? 's' : ''}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-[#F1F3F6] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#047857] rounded-full transition-all duration-300"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Priority cards to review today */}
          <section className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-6">
            <h2 className="font-display text-xl font-semibold text-[#111827] mb-5">
              À revoir en priorité
            </h2>
            {prioritySheets.length === 0 ? (
              <p className="text-sm text-[#4B5563] leading-relaxed">
                Bravo, tu es parfaitement à jour sur toutes tes flashcards ! Profites-en pour faire un quiz ou ajouter un nouveau chapitre.
              </p>
            ) : (
              <div className="divide-y divide-[#F1F3F6]">
                {prioritySheets.map(({ sheet, dueCount, difficultCount }) => (
                  <div
                    key={sheet.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">
                        {sheet.title}
                      </p>
                      <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                        {sheet.subject} · {dueCount} à revoir
                        {difficultCount > 0 ? ` (${difficultCount} difficile${difficultCount > 1 ? 's' : ''})` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSheet(sheet.id, 'flashcards')}
                      className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Réviser
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Quiz history if available */}
            <div className="mt-6 pt-5 border-t border-[#F1F3F6]">
              <h3 className="text-sm font-semibold text-[#111827] mb-3">
                Derniers quiz
              </h3>
              {sheets.some((s) => s.quizHistory.length > 0) ? (
                <div className="space-y-2 text-xs tabular-nums">
                  {sheets
                    .filter((s) => s.quizHistory.length > 0)
                    .sort(
                      (a, b) =>
                        new Date(b.quizHistory[0].date).getTime() -
                        new Date(a.quizHistory[0].date).getTime(),
                    )
                    .slice(0, 3)
                    .map((s) => {
                      const q = s.quizHistory[0];
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onOpenSheet(s.id, 'quiz')}
                          className="w-full flex items-center justify-between gap-2 text-left py-1 hover:text-[#1D4ED8] transition-colors cursor-pointer"
                        >
                          <span className="truncate text-[#374151]">{s.title}</span>
                          <span className="font-mono font-medium text-[#111827] shrink-0">
                            {q.score}/{q.total} · {formatShortDateFR(q.date)}
                          </span>
                        </button>
                      );
                    })}
                </div>
              ) : (
                <p className="text-xs text-[#6B7280]">
                  Aucun quiz terminé pour l’instant.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
