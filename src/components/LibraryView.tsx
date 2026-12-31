import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  getAverageNotionMastery,
  getSortedNotionMasteryEntries,
} from '../lib/mastery';
import { formatShortDateFR, isCardDue } from '../lib/sm2';
import {
  SUBJECTS,
  type PendingGenerationJob,
  type StudySheet,
  type StudyTab,
  type Subject,
} from '../types';

interface LibraryViewProps {
  sheets: StudySheet[];
  pendingJobs: PendingGenerationJob[];
  readySheetIds: string[];
  onOpenSheet: (sheetId: string, tab?: StudyTab) => void;
  onCreateNew: (subject?: Subject) => void;
  onDeleteSheet: (sheetId: string) => void;
  onRetryJob: (jobId: string) => Promise<void>;
  onDismissJob: (jobId: string) => void;
  onDismissReadyNotice: (sheetId: string) => void;
}

export function LibraryView({
  sheets,
  pendingJobs,
  readySheetIds,
  onOpenSheet,
  onCreateNew,
  onDeleteSheet,
  onRetryJob,
  onDismissJob,
  onDismissReadyNotice,
}: LibraryViewProps) {
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const presentSubjects = useMemo(() => {
    const set = new Set<Subject>();
    for (const s of sheets) set.add(s.subject);
    return SUBJECTS.filter((sub) => set.has(sub));
  }, [sheets]);

  const readySheets = useMemo(() => {
    if (readySheetIds.length === 0) return [];
    const readySet = new Set(readySheetIds);
    return sheets.filter((s) => readySet.has(s.id));
  }, [sheets, readySheetIds]);

  const filteredSheets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...sheets]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .filter((s) => {
        if (selectedSubject !== 'all' && s.subject !== selectedSubject) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.subject.toLowerCase().includes(q) ||
          s.grade.toLowerCase().includes(q)
        );
      });
  }, [sheets, selectedSubject, searchQuery]);

  const readyIdSet = useMemo(() => new Set(readySheetIds), [readySheetIds]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 lg:py-14 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111827] tracking-tight">
            Mes fiches de révision
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#4B5563]">
            {sheets.length > 0
              ? `Tu as ${sheets.length} fiche${sheets.length > 1 ? 's' : ''} sauvegardée${sheets.length > 1 ? 's' : ''} dans ton navigateur.`
              : 'Toutes tes fiches générées apparaîtront ici automatiquement.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onCreateNew(selectedSubject !== 'all' ? selectedSubject : undefined)
          }
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nouvelle fiche
        </button>
      </div>

      {/* Ready notices for sheets finished in the background */}
      {readySheets.length > 0 && (
        <div className="mb-6 space-y-3">
          {readySheets.map((sheet) => (
            <div
              key={`ready-${sheet.id}`}
              role="status"
              aria-live="polite"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#047857]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Ta fiche est prête</p>
                  <p className="text-sm text-[#065F46]/90 truncate">
                    {sheet.title} · {sheet.subject} ({sheet.grade})
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenSheet(sheet.id, 'fiche')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#047857] hover:bg-[#065F46] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Ouvrir ma fiche
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Fermer ce message"
                  onClick={() => onDismissReadyNotice(sheet.id)}
                  className="p-1.5 text-[#047857] hover:text-[#065F46] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Active & failed background generation jobs */}
      {pendingJobs.length > 0 && (
        <div className="mb-6 space-y-3">
          {pendingJobs.map((job) => {
            const isFailed = job.status === 'error';

            if (isFailed) {
              return (
                <div
                  key={job.jobId}
                  role="alert"
                  className="p-4 sm:p-5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{job.title}</p>
                        <p className="text-xs text-[#991B1B]/80">
                          {job.subject} · {job.grade}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Retirer cette tâche"
                      onClick={() => onDismissJob(job.jobId)}
                      className="p-1 text-[#991B1B]/70 hover:text-[#991B1B] cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm leading-relaxed">
                    {job.error ||
                      'Une erreur est survenue pendant la génération. Clique sur « Réessayer » sans resaisir ton cours.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {!job.isLimitReached && (
                      <button
                        type="button"
                        onClick={() => void onRetryJob(job.jobId)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Réessayer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDismissJob(job.jobId)}
                      className="px-3.5 py-2 text-xs font-medium text-[#374151] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
                    >
                      Retirer
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={job.jobId}
                role="status"
                aria-live="polite"
                className="p-4 sm:p-5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E3A8A] truncate">
                        {job.title}
                      </p>
                      <p className="text-xs text-[#1D4ED8]/80">
                        {job.subject} · {job.grade} · {job.stepLabel}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                    {job.progress} %
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#DBEAFE] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1D4ED8] transition-all duration-500 ease-out"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {sheets.length === 0 ? (
        pendingJobs.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
            <h2 className="font-display text-xl font-semibold text-[#111827]">
              Aucune fiche pour l’instant
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#4B5563] max-w-md mx-auto">
              Colle ton premier cours pour générer automatiquement ta fiche structurée, tes flashcards et ton quiz.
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
        ) : null
      ) : (
        <div className="space-y-6">
          {/* Search & subject filter controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un chapitre…"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            {presentSubjects.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedSubject('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    selectedSubject === 'all'
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  Toutes
                </button>
                {presentSubjects.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSelectedSubject(sub)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selectedSubject === sub
                        ? 'bg-white text-[#111827] shadow-sm'
                        : 'text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sheet list */}
          {filteredSheets.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-8 text-center text-sm text-[#6B7280]">
              Aucune fiche ne correspond à ta recherche.
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#E5E7EB] overflow-hidden">
              {filteredSheets.map((sheet) => {
                const totalCards = sheet.flashcards.length;
                const mastered = sheet.flashcards.filter((c) => c.status === 'mastered').length;
                const due = sheet.flashcards.filter((c) => isCardDue(c)).length;
                const masteryPct =
                  totalCards > 0 ? Math.round((mastered / totalCards) * 100) : 0;
                const lastQuiz = sheet.quizHistory[0];
                const isNewlyReady = readyIdSet.has(sheet.id);
                const notionEntries = getSortedNotionMasteryEntries(
                  sheet.notionMastery,
                );
                const avgNotionMastery = getAverageNotionMastery(
                  sheet.notionMastery,
                );

                return (
                  <div
                    key={sheet.id}
                    className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-[#F9FAFB] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-[#6B7280] flex flex-wrap items-center gap-2 tabular-nums">
                        <span className="font-medium text-[#1D4ED8]">{sheet.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sheet.grade}</span>
                        <span aria-hidden="true">·</span>
                        <span>Mise à jour le {formatShortDateFR(sheet.updatedAt)}</span>
                        {isNewlyReady && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#047857] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Ta fiche est prête
                            </span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'fiche')}
                        className="mt-1.5 text-left font-display text-lg sm:text-xl font-semibold text-[#111827] hover:text-[#1D4ED8] transition-colors block truncate w-full cursor-pointer"
                      >
                        {sheet.title}
                      </button>

                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4B5563] tabular-nums">
                        <span>
                          Cartes maîtrisées :{' '}
                          <strong className="text-[#111827]">
                            {mastered}/{totalCards} ({masteryPct} %)
                          </strong>
                        </span>
                        {due > 0 && (
                          <span className="text-[#B45309] font-medium">
                            {due} à revoir aujourd’hui
                          </span>
                        )}
                        {lastQuiz && (
                          <span>
                            Dernier quiz :{' '}
                            <strong className="text-[#111827]">
                              {lastQuiz.mode === 'examen' && lastQuiz.scoreOutOf20 !== undefined
                                ? `${String(lastQuiz.scoreOutOf20).replace('.', ',')}/20`
                                : `${lastQuiz.score}/${lastQuiz.total}`}
                            </strong>
                          </span>
                        )}
                        {avgNotionMastery !== null && (
                          <span>
                            Maîtrise notions :{' '}
                            <strong
                              className={
                                avgNotionMastery >= 75
                                  ? 'text-[#047857]'
                                  : avgNotionMastery >= 45
                                    ? 'text-[#B45309]'
                                    : 'text-[#B91C1C]'
                              }
                            >
                              {avgNotionMastery} %
                            </strong>
                          </span>
                        )}
                      </div>

                      {/* Subtle progress hairline */}
                      <div className="mt-2.5 max-w-xs h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#047857] transition-all duration-300"
                          style={{ width: `${masteryPct}%` }}
                        />
                      </div>

                      {/* Compact per-notion mastery bars */}
                      {notionEntries.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2 max-w-2xl">
                          {notionEntries.slice(0, 3).map(([notion, stats]) => (
                            <div key={notion} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                <span className="text-[#4B5563] truncate">{notion}</span>
                                <span className="font-semibold text-[#111827] shrink-0">
                                  {stats.score} %
                                </span>
                              </div>
                              <div className="h-1 w-full bg-[#E5E7EB] rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    stats.score >= 75
                                      ? 'bg-[#047857]'
                                      : stats.score >= 45
                                        ? 'bg-[#B45309]'
                                        : 'bg-[#B91C1C]'
                                  }`}
                                  style={{ width: `${stats.score}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'fiche')}
                        className="px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Fiche
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'presentation')}
                        className="px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Diapos
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'mindmap')}
                        className="px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Carte
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'flashcards')}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Flashcards{due > 0 ? ` (${due})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSheet(sheet.id, 'quiz')}
                        className="px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Quiz
                      </button>

                      {pendingDeleteId !== sheet.id ? (
                        <button
                          type="button"
                          aria-label={`Supprimer ${sheet.title}`}
                          onClick={() => setPendingDeleteId(sheet.id)}
                          className="p-2 text-[#9CA3AF] hover:text-[#B91C1C] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 pl-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSheet(sheet.id);
                              setPendingDeleteId(null);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-md cursor-pointer"
                          >
                            Supprimer
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="px-2 py-1.5 text-xs text-[#4B5563] hover:text-[#111827] cursor-pointer"
                          >
                            Non
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
